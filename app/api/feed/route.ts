import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import {
  FeedIngestRequestSchema,
  FeedIdempotencyKeySchema,
  FeedMetadataSchema,
} from '@/lib/agents/feed-ingest-contract'
import { prisma } from '@/lib/db'
import { feedStreamBus } from '@/lib/agents/feed-stream-bus'
import { normalizeDbActionToFeedEvent } from '@/lib/agents/feed-helpers'
import { hasInternalApiSecret } from '@/lib/security/internal-auth'
import { isUserCreatedAgentRow, projectPublicNatalChart } from '@/lib/agents/forged-privacy'
import { isPublicRosterId } from '@/lib/agents/public-roster'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const PAGE_SIZE = 30

/**
 * GET /api/feed?since=<iso>&before=<iso>
 *
 * Returns chronological events from the database (agent_action_events).
 *
 * Query params:
 *   `since`  — ISO timestamp; only return events newer than this (SSE catch-up)
 *   `before` — ISO timestamp; only return events older than this (cursor pagination)
 *
 * Response: { events, cursor, hasMore }
 */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const since = url.searchParams.get('since')
  const before = url.searchParams.get('before')

  // 1. Query active historical agents with birthcharts to get whitelisted IDs
  let validAgentIds: string[] = []
  let agentsMap = new Map<string, any>()
  try {
    const dbAgents = await prisma.historical_agents.findMany({
      select: {
        agentId: true,
        name: true,
        natalChart: true,
        dominantElement: true,
        // Not shown; they decide whether the chart below may be (see `publicBirthchart`).
        historicalEra: true,
        craftedBy: true,
      },
    })
    for (const a of dbAgents) {
      agentsMap.set(a.agentId, a)
      const chart = a.natalChart as any
      const hasBirthchart =
        chart &&
        typeof chart === 'object' &&
        chart.planets &&
        typeof chart.planets === 'object' &&
        Object.keys(chart.planets).length > 0
      if (hasBirthchart) {
        validAgentIds.push(a.agentId)
      }
    }
  } catch (err) {
    console.error('[feed/GET] failed to query historical_agents:', err)
    return NextResponse.json(
      { error: 'feed_unavailable', events: [], cursor: null, hasMore: false },
      { status: 503 }
    )
  }

  const whereClause: any = {
    status: { in: ['executed', 'posted'] },
    agentId: { in: validAgentIds },
    eventType: {
      in: [
        'recipe_generation',
        'recipe',
        'made_it',
        'made-it',
        'transmutation',
        'lab_entry',
        'lab-entry',
        'yield_claim',
        'word_duel',
        'agent_word_duel',
        'historical_zone_flux',
      ],
    },
  }

  if (since) {
    whereClause.evaluatedAt = { ...(whereClause.evaluatedAt || {}), gt: new Date(since) }
  }
  if (before) {
    whereClause.evaluatedAt = { ...(whereClause.evaluatedAt || {}), lt: new Date(before) }
  }

  let dbEvents: any[] = []
  try {
    dbEvents = await prisma.agent_action_events.findMany({
      where: whereClause,
      orderBy: { evaluatedAt: 'desc' },
      take: PAGE_SIZE + 1, // fetch one extra to detect hasMore
    })
  } catch (err) {
    console.error('[feed/GET] failed to query agent_action_events:', err)
    return NextResponse.json(
      { error: 'feed_unavailable', events: [], cursor: null, hasMore: false },
      { status: 503 }
    )
  }

  const hasMore = dbEvents.length > PAGE_SIZE
  if (hasMore) dbEvents = dbEvents.slice(0, PAGE_SIZE)

  // This feed is public and shared, with no notion of "the caller owns this vessel", so anything
  // that is not a public figure gets what every stranger gets: the Sun sign and nothing else.
  // The complete chart is public only for a canonical or sky-generated agent that is not marked
  // as a person's.
  const publicBirthchart = (agent: any): unknown => {
    if (!agent) return {}
    if (!isUserCreatedAgentRow(agent) && isPublicRosterId(agent.agentId)) {
      return agent.natalChart || {}
    }
    return projectPublicNatalChart(agent.natalChart) ?? {}
  }

  const events = dbEvents.map(row => {
    const metadata = (row.metadataPayload || {}) as Record<string, any>
    const agent = agentsMap.get(row.agentId)
    // Cursor must match the ORDER BY / since/before filters, which use
    // `evaluatedAt`. Deriving the rendered timestamp from `evaluatedAt` first
    // keeps the returned `cursor` aligned with the sort so pagination can't skip
    // or duplicate rows — e.g. word_duel posts whose evaluatedAt (tick time)
    // differs from postedAt (ingest time).
    const createdAt = row.evaluatedAt || row.postedAt || row.createdAt || new Date()
    const createdAtStr = typeof createdAt === 'string' ? createdAt : createdAt.toISOString()

    if (row.eventType === 'yield_claim') {
      return {
        id: row.id || row.idempotencyKey,
        type: 'yield_claim',
        historicalAgentId: metadata.historicalAgentId || row.agentId,
        planetaryAgentId: metadata.planetaryAgentId || 'planetary-unknown',
        amount: Number(metadata.amount || 0),
        createdAt: createdAtStr,
      }
    }

    if (row.eventType === 'historical_zone_flux') {
      return {
        id: row.id || row.idempotencyKey,
        type: 'insight',
        agentId: row.agentId,
        title:
          metadata.insightTitle ||
          metadata.zoneFluxTitle ||
          `${agent?.name || row.agentId} — Historical Zone Flux Alert`,
        body: metadata.insightContent || metadata.message || metadata.summary || '',
        confidence: metadata.internalConfidence ?? row.score ?? 0.9,
        trigger: row.triggerSummary || metadata.zoneFluxAspect || 'Zone Flux',
        timestamp: createdAtStr,
        createdAt: createdAtStr,
      }
    }

    // Agent Scrabble League / Word Duels — render as an insight card (reuses the existing
    // insight FeedEvent shape; no new public card type per the iteration scope).
    if (row.eventType === 'word_duel' || row.eventType === 'agent_word_duel') {
      return {
        id: row.id || row.idempotencyKey,
        type: 'insight',
        agentId: row.agentId,
        title: metadata.insightTitle || `${agent?.name || row.agentId} — Agent Scrabble League`,
        body: metadata.insightContent || metadata.message || metadata.summary || '',
        confidence: metadata.internalConfidence ?? row.score ?? 0.85,
        trigger: row.triggerSummary || undefined,
        timestamp: createdAtStr,
        createdAt: createdAtStr,
      }
    }

    // Recipe Event mapping
    const recipeName = metadata.recipeName || metadata.dishName || 'Cosmic Recipe'
    const element = metadata.element || agent?.dominantElement || 'Fire'
    const elements = metadata.elemental_tags || { [element]: 0.8 }

    const ELEMENT_TO_SACRED_STAT: Record<string, string> = {
      Fire: 'Spirit',
      Water: 'Essence',
      Earth: 'Matter',
      Air: 'Substance',
    }
    const esmsTag = ELEMENT_TO_SACRED_STAT[element] || 'Spirit'
    const planetaryHour =
      metadata.planetarySignature?.planetaryHour || metadata.planetaryHour || 'Sun'

    return {
      id: row.id || row.idempotencyKey,
      type: 'recipe_post',
      agent: {
        id: row.agentId,
        name: agent?.name || row.agentId,
        kind: 'historical',
        hasBirthchart: true,
        birthchart: publicBirthchart(agent),
      },
      recipe: {
        name: recipeName,
        elements,
      },
      planetaryHour,
      esmsTag,
      element,
      createdAt: createdAtStr,
    }
  })

  const oldest = events[events.length - 1]

  return NextResponse.json({
    events,
    cursor: oldest?.createdAt || null,
    hasMore,
  })
}

/**
 * POST /api/feed
 *
 * SECURE Webhook ingestion endpoint. Validates internally using internal secret
 * and persists the pushed action to `agent_action_events` table before
 * broadcasting it over SSE to live clients.
 */
export async function POST(req: Request) {
  try {
    // Fail closed: strictly enforce INTERNAL_API_SECRET or ALCHM_KITCHEN_SYNC_SECRET in all environments (NY SHIELD Act compliance)
    if (!hasInternalApiSecret(req)) {
      return new Response('Unauthorized', { status: 401 })
    }

    const body: unknown = await req.json().catch(() => null)
    const parsed = FeedIngestRequestSchema.safeParse(body)
    const headerKey = FeedIdempotencyKeySchema.nullable().safeParse(
      req.headers.get('idempotency-key')
    )
    if (!parsed.success || !headerKey.success) {
      return NextResponse.json(
        { success: false, error: 'Invalid feed event payload' },
        { status: 400 }
      )
    }
    const { agentEmail, eventType, metadataPayload: metadata } = parsed.data
    const timestamp = metadata.timestamp ?? parsed.data.timestamp ?? new Date().toISOString()
    const idempotencyKey =
      headerKey.data ??
      metadata.idempotencyKey ??
      parsed.data.idempotencyKey ??
      `wten:feed:${agentEmail}:${eventType}:${new Date(timestamp).getTime()}`

    const agentId = agentEmail.split('@')[0]
    const triggerType = metadata.triggerType || 'webhook_push'
    const triggerSummary =
      metadata.transitTrigger ||
      metadata.triggerSummary ||
      metadata.internalTrigger ||
      'Manual Push'
    const score = metadata.internalConfidence ?? metadata.score ?? 0.85

    const where = { idempotencyKey, agentEmail, eventType }
    const now = new Date()
    const update = { status: 'posted', postedAt: now, updatedAt: now }
    let eventRow
    try {
      eventRow = await prisma.agent_action_events.upsert({
        // A key from another identity or event type must never update that row.
        where,
        create: {
          agentId,
          agentEmail,
          eventType,
          triggerType,
          triggerSummary,
          metadataPayload: metadata,
          score,
          idempotencyKey,
          evaluatedAt: new Date(timestamp),
          createdAt: now,
          ...update,
        },
        update,
      })
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        (error.code !== 'P2002' && error.code !== 'P2025')
      ) {
        throw error
      }
      // A competing insert can raise P2002; a PostgreSQL upsert whose
      // identity filter rejects the conflicting row can raise P2025.
      // Resolve either against the single persisted key before any update.
      const existing = await prisma.agent_action_events.findUnique({ where: { idempotencyKey } })
      if (!existing || existing.agentEmail !== agentEmail || existing.eventType !== eventType) {
        return NextResponse.json(
          { success: false, error: 'Feed idempotency key conflicts with another event' },
          { status: 409 }
        )
      }
      eventRow = await prisma.agent_action_events.update({ where, data: update })
    }

    if (eventRow.agentEmail !== agentEmail || eventRow.eventType !== eventType) {
      return NextResponse.json(
        { success: false, error: 'Feed idempotency key conflicts with another event' },
        { status: 409 }
      )
    }
    const normalizedEvent = normalizeDbActionToFeedEvent(eventRow)
    feedStreamBus.publish({ event: 'feed', data: normalizedEvent })

    // A replay may supply different metadata. Ingest only the persisted event.
    const storedMetadata = FeedMetadataSchema.safeParse(eventRow.metadataPayload)
    // Cognitive Loop: Non-blocking background RAG memory ingestion
    if (
      storedMetadata.success &&
      process.env.USE_RAG_GENERATION === 'true' &&
      (eventType === 'made_it' || eventType === 'made-it' || eventType === 'transmutation')
    ) {
      const persisted = storedMetadata.data
      Promise.resolve().then(async () => {
        try {
          console.log(
            `[RAG Ingestion] Starting background ingestion for eventType=${eventType}, agentId=${agentId}`
          )

          // 1. Query agent details from Postgres
          const dbAgent = await prisma.historical_agents.findUnique({
            where: { agentId },
          })
          const nameVal = dbAgent?.name || persisted.agentName || agentId
          const eraVal = dbAgent?.historicalEra || persisted.era || 'Unknown'
          const specialtyVal = dbAgent?.specialty || persisted.specialty || ''
          const consciousnessLevelVal =
            dbAgent?.consciousnessLevel || persisted.consciousnessLevel || 'Unknown'

          // 2. Synthesize narrative content
          let contentText = ''
          if (eventType === 'made_it' || eventType === 'made-it') {
            const recipeName = persisted.recipeName || 'Alchemical Recipe'
            const review =
              persisted.review || persisted.message || 'Successfully prepared the cosmic recipe!'
            contentText = `Activity Log (Made It): The agent ${nameVal} prepared the recipe "${recipeName}" on alchm.kitchen. Review/Notes: ${review}`
          } else if (eventType === 'transmutation') {
            const dishName = persisted.dishName || 'Transmuted Cosmic Elixir'
            const description =
              persisted.description || persisted.message || 'Transmuted a new creation.'
            contentText = `Activity Log (Transmutation): The agent ${nameVal} transmuted "${dishName}" in the lab. Description/Notes: ${description}`
          }

          if (contentText) {
            // 3. Generate query embedding (which handles caching and OpenAI API calls)
            const { generateQueryEmbedding } = await import('@/lib/llamaindex/embeddings-service')
            const embedding = await generateQueryEmbedding(contentText)

            // 4. Retrieve ChromaDB collection and save document
            const { getOrCreateCollection, addDocuments } =
              await import('@/lib/llamaindex/vector-store')
            const collection = await getOrCreateCollection('historical_agents')

            const docId = `feed-event-${idempotencyKey}`
            const docMetadata = {
              agentId,
              agentName: nameVal,
              era: eraVal,
              chunkIndex: 0,
              totalChunks: 1,
              source: `feed_${eventType}`,
              specialty: specialtyVal,
              consciousnessLevel: consciousnessLevelVal,
              timestamp: eventRow.evaluatedAt.toISOString(),
            }

            await addDocuments(collection, [contentText], [embedding], [docMetadata], [docId])
            console.log(
              `[RAG Ingestion] Successfully completed background ingestion for ID: ${docId}`
            )
          }
        } catch (err) {
          console.warn(`[RAG Ingestion] Failed gracefully during feed RAG ingestion:`, err)
        }
      })
    }

    return NextResponse.json({ success: true, event: normalizedEvent })
  } catch (error) {
    console.error('[feed/POST] failed to ingest feed event:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to ingest feed event' },
      { status: 500 }
    )
  }
}
