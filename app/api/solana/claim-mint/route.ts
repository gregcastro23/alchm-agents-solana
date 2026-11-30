import { handleSolanaClaimMintPost } from '@/lib/solana/claim-mint-relayer-handler'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function POST(req: Request): Promise<Response> {
  return handleSolanaClaimMintPost(req)
}
