import type { z } from 'zod'
import {
  ControllerStatusResponseSchema,
  ControllerEvaluateResponseSchema,
  ControllerPreviewResponseSchema,
  ControllerErrorResponseSchema,
  type ControllerStatus,
  type PentaclesOperatorAction,
} from './controller-contract'

const endpoint = '/api/admin/pentacles-agents'

async function readControllerResponse<T>(
  response: Response,
  schema: z.ZodType<T>,
  fallback: string
): Promise<T> {
  const body: unknown = await response.json().catch(() => null)
  const parsed = schema.safeParse(body)
  if (!response.ok || !parsed.success) {
    const error = ControllerErrorResponseSchema.safeParse(body)
    throw new Error(error.success ? error.data.error : fallback)
  }
  return parsed.data
}

export async function fetchControllerStatus(): Promise<ControllerStatus> {
  const response = await fetch(endpoint, { cache: 'no-store' })
  const payload = await readControllerResponse(
    response,
    ControllerStatusResponseSchema,
    'Controller unavailable'
  )
  return payload.scheduler
}

export async function executeControllerAction(
  action: PentaclesOperatorAction
): Promise<ControllerStatus | null> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(action),
  })
  if (action.action === 'control') {
    const payload = await readControllerResponse(
      response,
      ControllerStatusResponseSchema,
      'Operator action failed'
    )
    return payload.scheduler
  }
  if (action.action === 'evaluate') {
    await readControllerResponse(
      response,
      ControllerEvaluateResponseSchema,
      'Operator action failed'
    )
  } else {
    await readControllerResponse(
      response,
      ControllerPreviewResponseSchema,
      'Operator action failed'
    )
  }
  return null
}
