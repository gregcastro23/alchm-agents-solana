import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { getAgentRouter } from '@/lib/langchain'

const NonblankString = z.string().refine(value => value.trim().length > 0)
const LangChainAgentSchema = z
  .object({
    query: NonblankString,
    agentId: NonblankString.default('orchestrator'),
    sessionId: NonblankString.optional(),
    chartId: NonblankString.optional(),
    model: z.enum(['openai', 'anthropic', 'groq']).default('openai'),
    temperature: z.number().finite().min(0).max(2).default(0.7),
    history: z
      .array(z.object({ role: z.string().optional(), content: z.string().optional() }))
      .optional(),
  })
  .refine(body => body.model !== 'anthropic' || body.temperature <= 1, {
    message: 'Anthropic temperature must be at most 1',
  })

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    const userId = session?.user?.id
    const userName = session?.user?.name
    const userEmail = session?.user?.email

    const rawBody: unknown = await request.json().catch(() => null)
    const parsed = LangChainAgentSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Invalid LangChain agent request' },
        { status: 400 }
      )
    }
    const { query, agentId, sessionId, chartId, model, temperature, history } = parsed.data

    // Spend token economy resources for tool-calling agent operations
    const { EconomyService } = await import('@/lib/services/economyService')
    const { AGENT_OPERATION_COSTS } = await import('@/lib/economy-config')
    const { isAgentFreeThisWeek } = await import('@/lib/agents/weekly-feature-rotation')

    const freeThisWeek =
      agentId !== 'orchestrator' ? await isAgentFreeThisWeek(agentId).catch(() => false) : false

    if (!userId && !freeThisWeek) {
      return NextResponse.json(
        { success: false, error: 'Authentication or ESMS tokens required.' },
        { status: 401 }
      )
    }

    let balances
    if (freeThisWeek) {
      balances = userId ? await EconomyService.getBalances(userId) : EconomyService.ZERO_BALANCES
    } else if (userId) {
      let currentAlchemy: unknown
      try {
        const { getAlchemicalQuantitiesLegacy } = await import('@/lib/backend')
        currentAlchemy = await getAlchemicalQuantitiesLegacy()
      } catch {}

      const { calculateAgentChatPricing } = await import('@/lib/economy/chat-pricing')
      const pricing = calculateAgentChatPricing(agentId, currentAlchemy, { message: query })

      const debitResult = await EconomyService.debitDynamic(userId, pricing.cost)
      if (!debitResult.ok) {
        return NextResponse.json(
          {
            success: false,
            error: 'Insufficient tokens',
            data: { required: pricing.cost, pricing },
          },
          { status: 402 }
        )
      }
      balances = debitResult.balances
    }

    // Initialize the AgentRouter with user identity & session options
    const router = await getAgentRouter({
      model,
      temperature,
      sessionId,
      agentId,
      userId,
      userName,
      userEmail,
      chartId,
      enableMemory: true,
    })

    // Execute the agent query
    const result = await router.execute(query, { history })

    // Log the transaction telemetry to Galileo logger if available
    try {
      const { logAgentConversation, createConversationContext } =
        await import('@/lib/galileo-agent-logger')
      const conversationContext = createConversationContext(agentId, 'LangChain', 'AgentRouter')
      await logAgentConversation(
        {
          sessionId: sessionId || conversationContext.sessionId,
          userMessage: query,
          agentResponse: result.output || result.error || 'No response',
          planet: agentId,
          sign: 'LangChain',
          degree: 'ReAct',
          elementalInfo: {
            signElement: 'tools',
            planetElement: 'react',
            elementalAffinity: 1.0,
            isDiurnal: true,
          },
          processingTimeMs: result.metadata?.duration || 0,
          agentType: 'planetary',
        },
        conversationContext
      )
    } catch (logError) {
      console.warn('Galileo logging skipped in langchain-agent route:', logError)
    }

    return NextResponse.json({
      success: !result.error,
      data: {
        output: result.output,
        toolCalls: result.toolCalls,
        intermediateSteps: result.intermediateSteps,
        metadata: result.metadata,
      },
      balances,
      free: freeThisWeek,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    console.error('LangChain Agent Router Route Error:', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Internal Server Error',
      },
      { status: 500 }
    )
  }
}
