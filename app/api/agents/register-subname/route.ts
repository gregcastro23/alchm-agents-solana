/**
 * POST /api/agents/register-subname — assign an agent its gasless ENS subname
 * (and ENSIP-25/26 text records) via NameStone.
 *
 * Body: { agentId, subname, address, textRecords?, domain? }
 *   - subname: the label (e.g. "plato"); resolves to <subname>.<NAMESTONE_DOMAIN>
 *   - address: the agent's wallet (Privy server wallet or Dynamic wallet)
 *
 * `set-name` is an upsert, so this both creates and updates — an existing
 * subname is simply re-pointed. NameStone client/auth errors surface as 4xx.
 */

import { NextResponse, type NextRequest } from 'next/server'
import { isAddress } from 'viem'
import { z } from 'zod'
import { requireAdminOrService } from '@/lib/security/privileged-api-auth'
import { AgentRequestIdSchema } from '@/lib/agents/request-id'
import { setSubname, NameStoneError } from '@/lib/namestone'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'private, no-store' }

const LabelSchema = z
  .string()
  .trim()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const DomainSchema = z
  .string()
  .trim()
  .min(1)
  .max(253)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/i)
const RecordKey = z
  .string()
  .min(1)
  .refine(
    key => !Object.prototype.hasOwnProperty.call(Object.prototype, key) && key !== 'prototype'
  )
const SubnameRequestSchema = z.object({
  agentId: AgentRequestIdSchema.optional(),
  subname: LabelSchema,
  address: z
    .string()
    .refine(value => isAddress(value), 'Invalid wallet address')
    .optional(),
  textRecords: z.record(RecordKey, z.string()).optional(),
  domain: DomainSchema.optional(),
})

export async function POST(req: NextRequest) {
  // NameStone upserts can repoint existing agent identities using our API key.
  const access = await requireAdminOrService(req)
  if (!access.ok) return access.response

  const body: unknown = await req.json().catch(() => null)
  const parsed = SubnameRequestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: 'Invalid subname registration request' },
      { status: 400, headers: NO_STORE }
    )
  }

  const { agentId, subname, address, textRecords, domain } = parsed.data
  const parent = domain ?? process.env.NAMESTONE_DOMAIN
  try {
    await setSubname({ name: subname, address, textRecords, domain })
    return NextResponse.json(
      {
        success: true,
        agentId,
        subname,
        address,
        ensName: parent ? `${subname}.${parent}` : subname,
      },
      { headers: NO_STORE }
    )
  } catch (err) {
    if (err instanceof NameStoneError) {
      // Pass through client errors (4xx) as-is; treat 5xx from NameStone as a gateway error.
      const status = err.status >= 400 && err.status < 500 ? err.status : 502
      return NextResponse.json(
        { success: false, error: err.message, namestoneStatus: err.status, body: err.body },
        { status, headers: NO_STORE }
      )
    }
    const message = err instanceof Error ? err.message : 'Failed to register subname'
    return NextResponse.json({ success: false, error: message }, { status: 500, headers: NO_STORE })
  }
}
