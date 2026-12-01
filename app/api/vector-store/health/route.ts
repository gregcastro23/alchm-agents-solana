/**
 * Vector Store Health Check Endpoint — gated by USE_RAG_GENERATION feature flag.
 * When RAG is disabled, returns 503 without loading any vector-store modules.
 */
import { NextResponse } from 'next/server'
import { requireAdminOrService } from '@/lib/security/privileged-api-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(req: Request) {
  const access = await requireAdminOrService(req)
  if (!access.ok) return access.response

  if (process.env.USE_RAG_GENERATION !== 'true') {
    return NextResponse.json(
      {
        status: 'disabled',
        message:
          'RAG features are disabled. Set USE_RAG_GENERATION=true and run `yarn install --include=optional` to enable.',
      },
      { status: 503, headers: NO_STORE }
    )
  }
  // Dynamic import — chromadb/llamaindex stay out of the cold-start graph
  const { healthCheck, listCollections, getCollectionCount, getOrCreateCollection } =
    await import('@/lib/llamaindex')
  try {
    const health = await healthCheck()
    const collections = await listCollections()
    const counts = await Promise.all(
      collections.map(async (name: string) => ({
        name,
        count: await getCollectionCount(await getOrCreateCollection(name)),
      }))
    )
    return NextResponse.json({ status: 'ok', health, collections: counts }, { headers: NO_STORE })
  } catch (err) {
    console.error('[Vector Store Health] Error:', err)
    return NextResponse.json(
      { status: 'error', error: 'Vector store health check failed' },
      { status: 500, headers: NO_STORE }
    )
  }
}
