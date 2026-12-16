import 'server-only'

import { bearerToken, safeEqual } from './secure-compare'

/**
 * Shared server-to-server authorization for internal API routes.
 *
 * Returns true iff the request carries the configured internal secret as either
 * an `Authorization: Bearer <secret>`, `X-Internal-Secret`, or
 * `X-Sync-Secret` header.
 *
 * Fail-closed: if NO secret is configured, this returns false (callers should
 * combine it with another gate, e.g. an admin session, or reject). Never
 * fail-open on a missing secret — that turns a misconfigured env into an open
 * privileged endpoint.
 */
function matchesSecret(request: Request, secret: string | undefined): boolean {
  const expected = secret?.trim()
  if (!expected) return false
  // The scheme is optional here (unchanged from the pre-constant-time version):
  // `Authorization: Bearer <secret>` and a bare `Authorization: <secret>` both count.
  const authorization = request.headers.get('authorization')
  const candidates = [
    authorization ? (bearerToken(authorization)?.trim() ?? authorization.trim()) : null,
    request.headers.get('x-sync-secret')?.trim() ?? null,
    request.headers.get('x-internal-secret')?.trim() ?? null,
  ]
  // Compare every candidate (constant time, length hidden) so timing does not
  // reveal which header carried the match.
  let matched = false
  for (const candidate of candidates) {
    if (safeEqual(candidate, expected)) matched = true
  }
  return matched
}

/** The shared kitchen sync credential is intentionally separate from admin-adjacent service auth. */
export function hasInternalApiSecret(request: Request): boolean {
  return matchesSecret(
    request,
    process.env.INTERNAL_API_SECRET?.trim() || process.env.ALCHM_KITCHEN_SYNC_SECRET?.trim()
  )
}

/**
 * Cross-site profile/chart sync authorization (`alchm.kitchen` <-> `agents.alchm.kitchen`).
 * Prefers `ALCHM_KITCHEN_SYNC_SECRET` (matching `lib/wten-profile-sync.ts` and `alchm.kitchen`),
 * falling back to `INTERNAL_API_SECRET` only when `ALCHM_KITCHEN_SYNC_SECRET` is unset or blank.
 */
export function hasKitchenSyncSecret(request: Request): boolean {
  return matchesSecret(
    request,
    process.env.ALCHM_KITCHEN_SYNC_SECRET?.trim() || process.env.INTERNAL_API_SECRET?.trim()
  )
}

/** Admin-adjacent routes accept only the dedicated internal service credential. */
export function hasPrivilegedInternalApiSecret(request: Request): boolean {
  return matchesSecret(request, process.env.INTERNAL_API_SECRET)
}
