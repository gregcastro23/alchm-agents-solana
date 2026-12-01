import { NextResponse } from 'next/server'
import { isGatewayEnabled, GATEWAY_BASE_URL } from '@/lib/models/gateway'
import {
  CLAUDE,
  OPENAI,
  GEMINI,
  GROQ,
  resolveClaudeModelId,
  resolveOpenAIModelId,
  resolveGoogleModelId,
  resolveGroqModelId,
} from '@/lib/models/registry'

/**
 * GET /api/ai-gateway
 *
 * Returns the active model routing table for this deployment.
 * Useful for dashboards, debugging, and confirming which models are live.
 */
export async function GET() {
  const routingTable = {
    powerful: {
      anthropic: resolveClaudeModelId('powerful'),
      openai: resolveOpenAIModelId('powerful'),
      google: resolveGoogleModelId('powerful'),
      groq: resolveGroqModelId('powerful'),
    },
    default: {
      anthropic: resolveClaudeModelId('default'),
      openai: resolveOpenAIModelId('default'),
      google: resolveGoogleModelId('default'),
      groq: resolveGroqModelId('default'),
    },
    fast: {
      anthropic: resolveClaudeModelId('fast'),
      openai: resolveOpenAIModelId('fast'),
      google: resolveGoogleModelId('fast'),
      groq: resolveGroqModelId('fast'),
    },
  }

  const activeProvider = process.env.DEFAULT_AI_PROVIDER || 'google'

  return NextResponse.json(
    {
      timestamp: new Date().toISOString(),
      gateway: {
        enabled: isGatewayEnabled,
        baseUrl: isGatewayEnabled ? GATEWAY_BASE_URL : 'direct (no gateway)',
      },
      activeProvider,
      routingTable,
      models: {
        claude: CLAUDE,
        openai: OPENAI,
        gemini: GEMINI,
        groq: GROQ,
      },
    },
    {
      headers: { 'Cache-Control': 'no-store' },
    }
  )
}
