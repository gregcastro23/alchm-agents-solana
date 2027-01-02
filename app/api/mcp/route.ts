import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { MAX_BATCH_SIZE, readRequestBody } from '@modelcontextprotocol/sdk/server/requestBody.js'
import {
  CallToolRequestSchema,
  JSONRPCMessageSchema,
  isJSONRPCRequest,
  type JSONRPCMessage,
  type RequestId,
} from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import {
  buildMcpCorsHeaders,
  isAllowedMcpOrigin,
  MAX_BODY_BYTES,
  redactSensitiveString,
  sanitizeHeaderInput,
} from '@/lib/mcp/httpSecurity'
import { createPlanetaryAgentsMcpServer } from '@/lib/mcp/serverFactory'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Extract Bearer token from Authorization header if present.
 */
function extractBearerToken(req: Request): string | undefined {
  const authHeader = req.headers.get('authorization')
  if (!authHeader) return undefined
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  const rawToken = match?.[1]?.trim()
  if (!rawToken) return undefined
  return sanitizeHeaderInput(rawToken, 256)
}

/**
 * Append CORS headers to a Web Standard Response if Origin is trusted.
 */
function withCorsHeaders(req: Request, response: Response): Response {
  const corsHeaders = buildMcpCorsHeaders(req)
  if (Object.keys(corsHeaders).length === 0) {
    return response
  }

  const headers = new Headers(response.headers)
  for (const [k, v] of Object.entries(corsHeaders)) {
    headers.set(k, v)
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

const ToolArgumentsSchema = z
  .object({
    apiKey: z.string().optional(),
    sessionToken: z.string().optional(),
    idempotencyKey: z.string().optional(),
    _meta: z.record(z.unknown()).optional(),
  })
  .passthrough()

/** Inject transport headers only into a validated tools/call request. */
function bridgeHeadersIntoJsonRpcBody(message: JSONRPCMessage, req: Request, bearerToken?: string) {
  if (!isJSONRPCRequest(message) || message.method !== 'tools/call') return { message }
  const call = CallToolRequestSchema.safeParse(message)
  if (!call.success || !call.data.params.name.trim()) return { invalidId: message.id }
  const parsedArgs = ToolArgumentsSchema.safeParse(call.data.params.arguments ?? {})
  if (!parsedArgs.success) return { invalidId: message.id }
  const args = parsedArgs.data

  if (bearerToken && !args.apiKey && !args.sessionToken) args.apiKey = bearerToken
  const idempotencyHeader = sanitizeHeaderInput(req.headers.get('idempotency-key'), 128)
  if (idempotencyHeader && !args.idempotencyKey) args.idempotencyKey = idempotencyHeader

  const correlationId = sanitizeHeaderInput(req.headers.get('x-correlation-id'), 128)
  const userAgent = sanitizeHeaderInput(req.headers.get('user-agent'), 256)
  if (correlationId || userAgent) {
    args._meta = {
      ...args._meta,
      ...(correlationId ? { correlationId } : {}),
      ...(userAgent ? { clientUserAgent: userAgent } : {}),
    }
  }
  return { message: { ...message, params: { ...message.params, arguments: args } } }
}

function rpcError(
  req: Request,
  status: number,
  code: number,
  message: string,
  id: RequestId | null = null,
  data?: Record<string, string>
) {
  return withCorsHeaders(
    req,
    new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        error: { code, message, ...(data ? { data } : {}) },
        id,
      }),
      {
        status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }
    )
  )
}

const RpcBatchSchema = z.array(z.unknown()).min(1).max(MAX_BATCH_SIZE)

export async function OPTIONS(req: Request): Promise<Response> {
  const origin = req.headers.get('origin')
  if (origin && !isAllowedMcpOrigin(origin)) {
    return new Response(null, {
      status: 403,
      headers: {
        'Cache-Control': 'no-store',
        Vary: 'Origin',
      },
    })
  }

  return new Response(null, {
    status: 204,
    headers: {
      ...buildMcpCorsHeaders(req),
      'Cache-Control': 'no-store',
    },
  })
}

export async function POST(req: Request): Promise<Response> {
  try {
    const origin = req.headers.get('origin')
    if (origin && !isAllowedMcpOrigin(origin)) {
      return rpcError(req, 403, -32600, 'Forbidden Origin')
    }
    const contentType = req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (contentType !== 'application/json') {
      return rpcError(
        req,
        415,
        -32000,
        'Unsupported Media Type: Content-Type must be application/json'
      )
    }
    const rawBody = await readRequestBody(req, MAX_BODY_BYTES)
    if (rawBody.tooLarge) {
      return rpcError(
        req,
        413,
        -32600,
        'Payload Too Large: Request body exceeds 256 KB limit.',
        null,
        {
          errorCode: 'PAYLOAD_TOO_LARGE',
          remediation:
            'Reduce the JSON-RPC request body size below 256 KB or split batch requests into smaller calls.',
        }
      )
    }
    let rawJson: unknown
    try {
      rawJson = JSON.parse(rawBody.text)
    } catch {
      return rpcError(req, 400, -32700, 'Parse error: Invalid JSON')
    }
    const batch = Array.isArray(rawJson)
    if (batch && !RpcBatchSchema.safeParse(rawJson).success) {
      return rpcError(req, 400, -32600, 'Invalid JSON-RPC batch size')
    }
    const messages = Array.isArray(rawJson) ? rawJson : [rawJson]
    const bearerToken = extractBearerToken(req)
    const validated: JSONRPCMessage[] = []
    for (const item of messages) {
      const parsed = JSONRPCMessageSchema.safeParse(item)
      if (!parsed.success)
        return rpcError(req, 400, -32700, 'Parse error: Invalid JSON-RPC message')
      const bridged = bridgeHeadersIntoJsonRpcBody(parsed.data, req, bearerToken)
      if (bridged.invalidId !== undefined) {
        return rpcError(req, 400, -32602, 'Invalid tools/call parameters', bridged.invalidId)
      }
      validated.push(bridged.message)
    }
    const parsedBody = batch ? validated : validated[0]

    const server = createPlanetaryAgentsMcpServer({
      defaultApiKey: bearerToken || process.env.ALCHM_MCP_API_KEY,
      defaultSessionToken: process.env.ALCHM_MCP_SESSION_TOKEN,
    })
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    await server.connect(transport)
    const headers = new Headers(req.headers)
    headers.set('accept', 'application/json, text/event-stream')
    const normalizedReq = new Request(req.url, { method: req.method, headers })

    const response = await transport.handleRequest(normalizedReq, { parsedBody })
    return withCorsHeaders(req, response)
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : 'Internal MCP gateway error'
    const safeMsg = redactSensitiveString(rawMsg)
    console.error('[/api/mcp POST] Unhandled error:', safeMsg)
    return withCorsHeaders(
      req,
      new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: safeMsg,
            data: {
              errorCode: 'INTERNAL_GATEWAY_ERROR',
              remediation:
                'Retry the request with a valid JSON-RPC 2.0 body or verify header formatting.',
            },
          },
          id: null,
        }),
        {
          status: 500,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          },
        }
      )
    )
  }
}

export async function GET(req: Request): Promise<Response> {
  return withCorsHeaders(
    req,
    new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message:
            'Method Not Allowed: Stateless Streamable HTTP MCP endpoint only accepts POST requests.',
          data: {
            errorCode: 'METHOD_NOT_ALLOWED',
            remediation:
              'Send JSON-RPC 2.0 requests via HTTP POST to https://agents.alchm.kitchen/api/mcp.',
          },
        },
        id: null,
      }),
      {
        status: 405,
        headers: {
          Allow: 'POST, OPTIONS',
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      }
    )
  )
}

export async function DELETE(req: Request): Promise<Response> {
  return withCorsHeaders(
    req,
    new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message:
            'Method Not Allowed: Stateless Streamable HTTP MCP endpoint does not maintain server-side sessions to delete.',
          data: {
            errorCode: 'METHOD_NOT_ALLOWED',
            remediation:
              'Stateless Streamable HTTP does not create server-side sessions; no DELETE teardown is needed.',
          },
        },
        id: null,
      }),
      {
        status: 405,
        headers: {
          Allow: 'POST, OPTIONS',
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      }
    )
  )
}
