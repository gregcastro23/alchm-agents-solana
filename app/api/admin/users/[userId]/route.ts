import { NextResponse, type NextRequest } from 'next/server'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { recordAdminAction } from '@/lib/admin/audit'
import { requireAdminRequest } from '@/lib/security/privileged-api-auth'

export const dynamic = 'force-dynamic'

/**
 * User administration mutations.
 *
 * Deliberately narrow. Only three fields are writable from the console —
 * `role`, `verified`, `isAgentic` — because those are the ones an operator
 * legitimately needs to change while triaging, and every other column either
 * belongs to the user (name, email, wallet) or is derived state that must not
 * be hand-edited (balances, activation counts). Balances in particular are
 * ledger-backed: changing one without a matching `token_transactions` entry
 * would desynchronise the two, so this route refuses rather than offering it.
 *
 * Every accepted change is audited, and the response says whether the audit
 * write actually landed.
 */

const ASSIGNABLE_ROLES = ['user', 'admin', 'moderator'] as const
const NO_WRITABLE_FIELD = 'No writable field supplied. Accepts: role, verified, isAgentic.'
const PatchSchema = z
  .object({
    role: z
      .enum(ASSIGNABLE_ROLES, {
        errorMap: () => ({ message: `role must be one of: ${ASSIGNABLE_ROLES.join(', ')}` }),
      })
      .optional(),
    verified: z.boolean({ invalid_type_error: 'verified must be a boolean' }).optional(),
    isAgentic: z.boolean({ invalid_type_error: 'isAgentic must be a boolean' }).optional(),
    note: z
      .string({ invalid_type_error: 'note must be a string' })
      .transform(value => value.slice(0, 500))
      .optional(),
  })
  .strict()
  .refine(
    patch =>
      patch.role !== undefined || patch.verified !== undefined || patch.isAgentic !== undefined,
    { message: NO_WRITABLE_FIELD }
  )

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ userId: string }> }) {
  const access = await requireAdminRequest(req)
  if (!access.ok) return access.response
  const { admin } = access

  const { userId } = await params

  const body: unknown = await req.json().catch(() => null)
  const parsed = PatchSchema.safeParse(body)
  if (!parsed.success) {
    const issues = parsed.error.issues
    const message =
      issues.find(issue => issue.message === NO_WRITABLE_FIELD)?.message ??
      issues.find(issue => issue.code !== 'unrecognized_keys')?.message ??
      'Only role, verified, isAgentic and note are accepted.'
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
  const patch = parsed.data

  const existing = await prisma.users.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, role: true, verified: true, isAgentic: true },
  })

  if (!existing) {
    return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
  }

  const changes: Record<string, unknown> = {}
  const before: Record<string, unknown> = {}
  for (const field of ['role', 'verified', 'isAgentic'] as const) {
    const next = patch[field]
    if (next === undefined || next === existing[field]) continue
    changes[field] = next
    before[field] = existing[field]
  }

  if (Object.keys(changes).length === 0) {
    return NextResponse.json({
      success: true,
      unchanged: true,
      message: 'Every supplied value already matches the stored record.',
      user: existing,
    })
  }

  // Reject the obvious last-admin case before writing an audit entry. The
  // update transaction below repeats this check to close the concurrent race.
  if (existing.role === 'admin' && changes.role !== undefined) {
    const lastAdmin = await prisma.$transaction(
      async tx => {
        const current = await tx.users.findUnique({
          where: { id: userId },
          select: { role: true },
        })
        if (current?.role !== 'admin') return false
        const adminCount = await tx.users.count({ where: { role: 'admin' } })
        return adminCount <= 1
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    )
    if (lastAdmin) {
      return NextResponse.json(
        { success: false, error: 'Refusing to demote the last database admin.' },
        { status: 409 }
      )
    }
  }

  const audit = await recordAdminAction(admin, {
    action: 'user.update.requested',
    targetType: 'user',
    targetId: userId,
    before,
    after: changes,
    note: patch.note ?? null,
  })

  if (!audit.recorded) {
    return NextResponse.json(
      {
        success: false,
        error: `Mandatory audit write failed: ${audit.reason}`,
      },
      { status: 503 }
    )
  }

  let updated: typeof existing
  try {
    const result = await prisma.$transaction(
      async tx => {
        const current = await tx.users.findUnique({
          where: { id: userId },
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            verified: true,
            isAgentic: true,
          },
        })
        if (!current) return { kind: 'missing' as const }

        const currentChanges: Record<string, unknown> = {}
        for (const field of ['role', 'verified', 'isAgentic'] as const) {
          const next = patch[field]
          if (next !== undefined && next !== current[field]) currentChanges[field] = next
        }
        if (Object.keys(currentChanges).length === 0) {
          return { kind: 'unchanged' as const, user: current }
        }

        if (current.role === 'admin' && currentChanges.role !== undefined) {
          const adminCount = await tx.users.count({ where: { role: 'admin' } })
          if (adminCount <= 1) return { kind: 'last-admin' as const }
        }

        const user = await tx.users.update({
          where: { id: userId },
          data: currentChanges,
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            verified: true,
            isAgentic: true,
          },
        })
        return { kind: 'updated' as const, user }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    )

    if (result.kind === 'missing') {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }
    if (result.kind === 'last-admin') {
      return NextResponse.json(
        { success: false, error: 'Refusing to demote the last database admin.' },
        { status: 409 }
      )
    }
    if (result.kind === 'unchanged') {
      return NextResponse.json({
        success: true,
        unchanged: true,
        message: 'Every supplied value already matches the stored record.',
        user: result.user,
      })
    }
    updated = result.user
  } catch (error) {
    // Serializable transactions can lose a race with another role mutation.
    // The caller can retry without presenting a partial or unaudited change.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return NextResponse.json(
        { success: false, error: 'Concurrent admin change detected; retry the operation.' },
        { status: 409 }
      )
    }
    throw error
  }

  return NextResponse.json({
    success: true,
    user: updated,
    changed: Object.keys(changes),
    audit,
  })
}
