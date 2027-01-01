import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { listKeys, saveKey, deleteKey } from '@/lib/byok/store'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const ProviderSchema = z.enum(['openai', 'anthropic', 'openrouter', 'google'], {
  errorMap: () => ({ message: 'provider must be one of: openai, anthropic, openrouter, google' }),
})
const KeySchema = z.object({
  provider: ProviderSchema,
  apiKey: z
    .string()
    .trim()
    .min(1, 'apiKey is required')
    .regex(/^[!-~]+$/, 'apiKey must be a printable token'),
})

/** GET — list the user's connected keys as masked summaries (never the key). */
export async function GET() {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const keys = await listKeys(userId)
  return NextResponse.json({ keys })
}

/** POST { provider, apiKey } — validate against the provider, then store encrypted. */
export async function POST(request: NextRequest) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body: unknown = await request.json().catch(() => null)
  const parsed = KeySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid key request' },
      { status: 400 }
    )
  }

  const result = await saveKey(userId, parsed.data.provider, parsed.data.apiKey)
  if (!result.ok) {
    // Surface only the validation error — never echo the submitted key.
    return NextResponse.json({ error: result.error }, { status: 422 })
  }
  return NextResponse.json({ key: result.summary })
}

/** DELETE ?provider=openai|anthropic|openrouter|google — disconnect a key. */
export async function DELETE(request: NextRequest) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const parsed = ProviderSchema.safeParse(new URL(request.url).searchParams.get('provider'))
  if (!parsed.success) {
    return NextResponse.json({ error: 'provider query param required' }, { status: 400 })
  }
  await deleteKey(userId, parsed.data)
  return NextResponse.json({ ok: true })
}
