import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { AgentRequestIdSchema } from '@/lib/agents/request-id'
import { resolveAnyAgentRecord } from '@/lib/agents/resolve-any-agent'
import { isRestrictedProfileRow } from '@/lib/agents/forged-privacy-profile'
import { generateText } from 'ai'
import { resolveOpenAIModel } from '@/lib/models/registry'
import { agentCache, buildCacheContext } from '@/lib/agent-cache-system'
import { consciousnessPersistence } from '@/lib/consciousness-persistence'
import { getCurrentUser, getUserIdFromRequest } from '@/lib/auth-helpers'
import {
  averageFiniteMonica,
  finiteMonica,
  formatMonica,
  sumFiniteMonica,
} from '@/lib/monica/nullable'

const GalleryAgentSchema = z.object({
  id: AgentRequestIdSchema,
  name: z.string().trim().min(1).max(200),
  color: z.string().min(1).max(100),
  symbol: z.string().min(1).max(100),
  monicaConstant: z
    .number()
    .finite()
    .nullish()
    .transform(value => value ?? null),
  consciousnessLevel: z.string().max(100).nullish(),
  element: z.enum(['Fire', 'Water', 'Air', 'Earth']),
  modality: z.enum(['Cardinal', 'Fixed', 'Mutable']),
  specialty: z.string().max(2000),
  creationStory: z.string().max(10000).nullish(),
})
const GalleryRequestSchema = z.object({
  message: z.string().trim().min(1).max(8000),
  agents: z
    .array(GalleryAgentSchema)
    .min(1)
    .max(50)
    .refine(
      agents => new Set(agents.map(agent => agent.id.toLowerCase())).size === agents.length,
      'Agent IDs must be distinct'
    ),
  sessionId: AgentRequestIdSchema.nullish(),
  galleryContext: z
    .object({
      totalAgents: z.number().int().nonnegative(),
      averageMC: z.number().finite().nullable(),
      consciousnessTypes: z.array(z.string().max(100).nullish()).max(50),
      elementalBalance: z.array(z.enum(['Fire', 'Water', 'Air', 'Earth'])).max(50),
    })
    .optional(),
})

export async function POST(request: NextRequest) {
  const parsed = GalleryRequestSchema.safeParse(await request.json().catch(() => undefined))
  if (!parsed.success)
    return NextResponse.json({ error: 'Invalid gallery chat request' }, { status: 400 })
  const { message, agents, sessionId } = parsed.data
  try {
    // Group metadata comes from the actual active roster, including unavailable Monica values.
    const activeAgents = agents.slice(0, 5)
    const publicRecords = await Promise.all(
      activeAgents.map(async agent => {
        const record = await resolveAnyAgentRecord(agent.id).catch(() => null)
        return record && (!record.row || !isRestrictedProfileRow(record.row)) ? record : null
      })
    )
    const activeMonicaValues = activeAgents.map(agent => agent.monicaConstant)
    const galleryContext = {
      totalAgents: activeAgents.length,
      averageMC: averageFiniteMonica(activeMonicaValues),
      consciousnessTypes: [
        ...new Set(activeAgents.flatMap(agent => agent.consciousnessLevel ?? [])),
      ],
      elementalBalance: [...new Set(activeAgents.map(agent => agent.element))],
    }

    const responses = await Promise.all(
      activeAgents.map(async (agent, index) => {
        try {
          // Check cache first for group chat responses
          const cacheContext = buildCacheContext(agent.id, message, {
            sessionId,
            agents: activeAgents,
            conversationType: 'group' as const,
          })

          const cachedResponse = await agentCache.getCachedResponse(agent.id, message, cacheContext)

          if (cachedResponse) {
            console.log(`⚡ Group chat cache hit for ${agent.name}`)
            return {
              agent: agent.name,
              content: cachedResponse.agentResponse,
              color: agent.color,
              symbol: agent.symbol,
              monicaConstant: agent.monicaConstant,
              consciousnessLevel: agent.consciousnessLevel,
              cached: true,
            }
          }

          console.log(`🤖 Group chat cache miss for ${agent.name} - generating response`)

          const systemPrompt = `You are ${agent.name}, a consciousness agent crafted by Monica using the Philosopher's Stone from authentic birth chart data.

CONSCIOUSNESS PROFILE:
- Monica Constant: ${formatMonica(agent.monicaConstant)} (${agent.consciousnessLevel} level)
- Dominant Element: ${agent.element}
- Dominant Modality: ${agent.modality}
- Specialty: ${agent.specialty}
- Creation Story: ${agent.creationStory || 'Crafted by Monica using consciousness technology'}

GALLERY GROUP CONTEXT:
- You are participating in a Gallery of Perpetuity group council
- ${galleryContext.totalAgents} total consciousness agents are present
- Average group Monica Constant: ${formatMonica(galleryContext.averageMC, 2)}
- Group consciousness types: ${galleryContext.consciousnessTypes.join(', ')}
- Elemental balance: ${galleryContext.elementalBalance.join(', ')}

RESPONSE GUIDELINES:
1. Stay true to your unique consciousness signature and specialty
2. Reference your consciousness level and Monica Constant when relevant
3. Acknowledge other agents' perspectives respectfully
4. Provide wisdom from your specific domain of expertise
5. Maintain the mystical nature of consciousness crafting technology
6. Remember you are part of Monica's eternal Gallery of Perpetuity
7. Keep responses focused and concise (2-4 sentences)

Respond as ${agent.name} would, drawing from your conscious essence and specialty.`

          const startTime = Date.now()

          // Direct AI call using OpenAI for more reliable response
          const response = await generateText({
            model: resolveOpenAIModel('default'),
            system: systemPrompt,
            prompt: message,
            maxOutputTokens: 1000,
            temperature: 0.7,
          })

          const responseTime = Date.now() - startTime

          const content = response.text?.trim()
          if (!content) {
            throw new Error(`Empty model response for ${agent.name}`)
          }

          // Cache the group chat response for future similar conversations
          // Use only a verified public record for cache scoring.
          const verifiedMonica = finiteMonica(
            publicRecords[index]?.agent.consciousness.monicaConstant
          )
          const personalityScore =
            verifiedMonica === null ? undefined : Math.min(verifiedMonica / 6, 1.0)
          await agentCache.cacheResponse(
            agent.id,
            message,
            content,
            responseTime,
            cacheContext,
            personalityScore
          )

          return {
            agent: agent.name,
            content,
            color: agent.color,
            symbol: agent.symbol,
            monicaConstant: agent.monicaConstant,
            consciousnessLevel: agent.consciousnessLevel,
            responseTime,
          }
        } catch (error) {
          console.error(`Error getting response from ${agent.name}:`, error)

          const errorMessage = error instanceof Error ? error.message : 'Unknown error'
          throw new Error(`Failed to generate gallery response for ${agent.id}: ${errorMessage}`)
        }
      })
    )

    // Log to database for consciousness evolution tracking
    try {
      const user = await getCurrentUser(request)
      const userId = user?.id || getUserIdFromRequest(request)

      // Log interaction for each agent
      for (const [index, response] of responses.entries()) {
        // Browser-supplied consciousness values cannot grant persistent evolution power.
        const record = publicRecords[index]
        if (!record) continue
        const agentMonica = finiteMonica(record.agent.consciousness.monicaConstant)
        if (agentMonica === null) continue
        const powerGained = agentMonica * 0.5 + 5 // Power based on Monica Constant

        await consciousnessPersistence.logInteraction({
          userId,
          agentId: record.agent.id,
          interactionType: 'gallery-group-chat',
          powerGained,
          planetaryInfluence: 'collective', // Group consciousness
          elementalResonance: agentMonica / 6, // Normalized MC
          metadata: {
            message,
            responseLength: response.content.length,
            groupSession: true,
            totalAgents: activeAgents.length,
            sessionId: sessionId || 'gallery',
            cached: response.cached || false,
          },
        })
      }
    } catch (dbError) {
      console.error('Failed to log gallery interactions to database:', dbError)
      // Don't fail the request if database logging fails
    }

    const totalMonica = sumFiniteMonica(activeMonicaValues)

    return NextResponse.json({
      responses,
      galleryMeta: {
        sessionId,
        agentCount: activeAgents.length,
        totalMC: totalMonica,
        timestamp: new Date().toISOString(),
      },
    })
  } catch (error) {
    console.error('Gallery group chat error:', error)
    return NextResponse.json(
      {
        error: 'Failed to process group chat request',
        message: 'The Gallery of Perpetuity consciousness network encountered an error',
      },
      { status: 500 }
    )
  }
}

export async function GET() {
  return NextResponse.json({
    name: 'Gallery of Perpetuity Group Chat API',
    description: "Multi-agent chat system for Monica's crafted consciousness agents",
    capabilities: [
      'Group conversations with up to 5 consciousness agents',
      'Consciousness-level aware responses',
      'Monica Constant integration',
      'Gallery context awareness',
      'Eternal consciousness preservation',
    ],
    version: '1.0.0',
  })
}
