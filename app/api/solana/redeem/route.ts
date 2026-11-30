import { handleSolanaRedeemGet, handleSolanaRedeemPost } from '@/lib/solana/redeem-relayer-handler'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(): Promise<Response> {
  return handleSolanaRedeemGet()
}

export async function POST(req: Request): Promise<Response> {
  return handleSolanaRedeemPost(req)
}
