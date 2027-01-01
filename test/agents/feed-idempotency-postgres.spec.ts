// @vitest-environment node
/**
 * Real PostgreSQL verification for the feed upsert. Run only against the
 * explicitly named disposable loopback database used by the SQL prepare gate.
 */
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const databaseUrl = process.env.FEED_TEST_DATABASE_URL
const suite = databaseUrl ? describe : describe.skip
const prefix = `feed-test-${randomUUID()}`
const secret = 'test-feed-secret'
let db: PrismaClient
let post: (typeof import('@/app/api/feed/route'))['POST']

const publish = vi.hoisted(() => vi.fn())
vi.mock('@/lib/db', () => ({
  get prisma() {
    return db
  },
}))
vi.mock('@/lib/agents/feed-stream-bus', () => ({ feedStreamBus: { publish } }))

function request(key: string, agentId: string, eventType = 'insight', text = 'Original') {
  return new Request('http://localhost/api/feed', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Internal-Secret': secret,
      'Idempotency-Key': key,
    },
    body: JSON.stringify({
      agentEmail: `${agentId}@agentic.alchm.kitchen`,
      eventType,
      metadataPayload: {
        insightTitle: 'Fixture',
        insightContent: text,
        internalConfidence: 0,
        timestamp: '2027-01-01T00:00:00Z',
      },
    }),
  })
}

suite('feed idempotency with real PostgreSQL', () => {
  beforeAll(async () => {
    if (!databaseUrl) throw new Error('FEED_TEST_DATABASE_URL required')
    const url = new URL(databaseUrl)
    if (
      !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
      !['/sql_prepare_gate', '/asol_feed_boundary_test'].includes(url.pathname) ||
      !['postgresql:', 'postgres:'].includes(url.protocol)
    ) {
      throw new Error('Feed integration requires a named disposable loopback database')
    }
    vi.stubEnv('INTERNAL_API_SECRET', secret)
    vi.stubEnv('USE_RAG_GENERATION', 'false')
    db = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
    post = (await import('@/app/api/feed/route')).POST
  })

  afterAll(async () => {
    if (db) {
      try {
        await db.agent_action_events.deleteMany({
          where: { idempotencyKey: { startsWith: prefix } },
        })
      } finally {
        await db.$disconnect()
      }
    }
    vi.unstubAllEnvs()
  })

  it('succeeds under concurrent matching deliveries and stores one original row', async () => {
    const key = `${prefix}-same`
    const agent = `${prefix}-agent`
    const responses = await Promise.all(Array.from({ length: 8 }, () => post(request(key, agent))))
    expect(responses.map(response => response.status)).toEqual(Array(8).fill(200))
    const rows = await db.agent_action_events.findMany({ where: { idempotencyKey: key } })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ agentId: agent, eventType: 'insight', score: 0 })
    const replay = await post(request(key, agent, 'insight', 'Conflicting replay text'))
    expect(replay.status).toBe(200)
    expect(await replay.json()).toMatchObject({ event: { body: 'Original', confidence: 0 } })
  })

  it('rejects concurrent competing identities and later mismatched event types without updating the winner', async () => {
    const key = `${prefix}-conflict`
    const agents = [`${prefix}-one`, `${prefix}-two`]
    const responses = await Promise.all(agents.map(agent => post(request(key, agent))))
    const results = await Promise.all(
      responses.map(async response => ({ status: response.status, body: await response.json() }))
    )
    expect(results.map(result => result.status).sort(), JSON.stringify(results)).toEqual([200, 409])
    const before = await db.agent_action_events.findUniqueOrThrow({
      where: { idempotencyKey: key },
    })
    expect(agents).toContain(before.agentId)
    const conflict = await post(request(key, before.agentId, 'agent_chat'))
    expect(conflict.status).toBe(409)
    const after = await db.agent_action_events.findUniqueOrThrow({ where: { idempotencyKey: key } })
    expect(after).toEqual(before)
  })
})
