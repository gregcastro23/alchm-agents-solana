/**
 * WhatToEatNext (WTEN) sync client — single entrypoint for the
 * /api/internal/agent-sync push.
 *
 * Owns the WTEN base URL + shared-secret validation so callers
 * (scripts/provision-agentic-users.ts, scripts/backfill-agent-sync.ts,
 * future server routes) cannot drift on header name, endpoint path,
 * or env-var convention.
 *
 * The endpoint is idempotent: it returns 200 with the wtenUserId
 * whether the row was just created or already existed. Do NOT branch
 * on a `reason: "already_applied"` field — it does not exist for this
 * endpoint (that's the /api/economy/sync-debit contract).
 */

import { deliverToWten, stableEventId } from './wten/delivery'

const DEFAULT_WTEN_BASE = 'https://alchm.kitchen'

export interface SyncAgentToWtenResult {
  wtenUserId: string
  created: boolean
}

export interface SyncAgentProfilePayload {
  physicsVersion?: 'esms-v2.0'
  avatar?: string
  bio?: string
  birthDate?: string
  birthTime?: string
  birthLocation?: unknown
  natalChart?: unknown
  natalPositions?: unknown
  monicaConstant?: number
  dominantElement?: string
}

let cachedConfig: { baseUrl: string; syncSecret: string; internalSecret: string } | null = null

function loadConfig(): { baseUrl: string; syncSecret: string; internalSecret: string } {
  if (cachedConfig) return cachedConfig
  const syncSecret =
    process.env.ALCHM_KITCHEN_SYNC_SECRET ||
    process.env.INTERNAL_API_SECRET ||
    process.env.WHATTOEATNEXT_API_KEY ||
    ''
  const internalSecret =
    process.env.INTERNAL_API_SECRET ||
    process.env.ALCHM_KITCHEN_SYNC_SECRET ||
    process.env.WHATTOEATNEXT_API_KEY ||
    ''
  const baseUrl = (
    process.env.ALCHM_KITCHEN_SYNC_URL ||
    process.env.WTEN_API_BASE_URL ||
    process.env.NEXT_PUBLIC_ALCHM_KITCHEN_URL ||
    DEFAULT_WTEN_BASE
  ).replace(/\/$/, '')
  cachedConfig = { baseUrl, syncSecret, internalSecret }
  return cachedConfig
}

/**
 * Push an agentic user to WTEN's user table and return the WTEN-side UUID.
 * Throws on any non-2xx response — callers decide whether to retry, log,
 * or surface the failure. Header name is exact: `X-Sync-Secret`
 * (case-sensitive on WTEN's side).
 */
export async function syncAgentToWten(
  email: string,
  displayName?: string | null,
  profile?: SyncAgentProfilePayload
): Promise<SyncAgentToWtenResult> {
  if (!email.endsWith('@agentic.alchm.kitchen') && !email.endsWith('@agents.alchm.kitchen')) {
    throw new Error(
      `syncAgentToWten: email must end with @agentic.alchm.kitchen or @agents.alchm.kitchen (got ${email}).`
    )
  }
  const { baseUrl, syncSecret } = loadConfig()
  if (!syncSecret) {
    throw new Error(
      'ALCHM_KITCHEN_SYNC_SECRET is required. Set it in the environment before calling syncAgentToWten().'
    )
  }
  const stampedNatalChart =
    profile?.natalChart &&
    typeof profile.natalChart === 'object' &&
    !Array.isArray(profile.natalChart)
      ? { physicsVersion: 'esms-v2.0', ...(profile.natalChart as Record<string, unknown>) }
      : profile?.natalChart

  const body = {
    email,
    displayName: displayName ?? undefined,
    physicsVersion: profile?.physicsVersion ?? 'esms-v2.0',
    ...profile,
    ...(stampedNatalChart !== undefined ? { natalChart: stampedNatalChart } : {}),
  }
  // The endpoint upserts by email, so the event ID is the email plus a hash of
  // what is being written: re-sending the same profile is the same event.
  const delivery = await deliverToWten({
    endpoint: 'internal/agent-sync',
    url: `${baseUrl}/api/internal/agent-sync`,
    headers: {
      'X-Sync-Secret': syncSecret,
      Authorization: `Bearer ${syncSecret}`,
    },
    body,
    eventId: stableEventId(`agent-sync:${email}`, body),
  })
  if (!delivery.ok) {
    const detail = delivery.body ? JSON.stringify(delivery.body) : delivery.error
    throw new Error(`agent-sync ${delivery.status ?? 'network error'} for ${email}: ${detail}`)
  }
  const data = (delivery.body ?? {}) as { ok?: boolean; wtenUserId?: string; created?: boolean }
  if (!data.ok || !data.wtenUserId) {
    throw new Error(`agent-sync returned malformed payload for ${email}: ${JSON.stringify(data)}`)
  }
  return { wtenUserId: data.wtenUserId, created: data.created ?? false }
}

export interface WeeklyMenuMeal {
  id: string
  dayOfWeek: number
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  servings: number
  recipe?: {
    id: string
    name: string
    cuisine?: string
    ingredients?: string[]
    nutrition?: any
    elementalProperties?: any
  }
  planetarySnapshot?: {
    dominantPlanet: string
    zodiacSign: string
    lunarPhase: string
    elementalState: {
      Fire: number
      Water: number
      Earth: number
      Air: number
    }
    timestamp: string
  }
  notes?: string
  createdAt?: string
  updatedAt?: string
}

export interface WeeklyMenu {
  id?: string
  agentSlug: string
  agentDisplayName: string
  weekStartDate: string // ISO date format
  status: 'draft' | 'completed'
  shareToFeed: boolean
  title: string
  summary: string
  meals: WeeklyMenuMeal[]
  nutritionalTotals?: Record<string, any>
  groceryList?: Array<{
    name: string
    category?: string
    quantity?: number
    unit?: string
    checked?: boolean
  }>
  inventory?: string[]
  weeklyBudget?: number | null
  planetaryFocus?: string
  dietaryFocus?: string
  featuredMeals?: Array<{
    dayOfWeek: number
    mealType: string
    recipeId: string
    recipeName: string
  }>
  planetarySignature?: {
    planetaryHour: string
    planetaryDay: string
    dominantElement: string
    postedAt?: string
    dominantSign?: string
    natalPositions?: any[]
    transitPositions?: any[]
  }
  createdAt?: string
  updatedAt?: string
}

export interface WeeklyMenuResponse {
  success: boolean
  agentEmail: string
  userId: string
  menu: { id: string }
  feedShared?: boolean
  feedMetadata?: any
}

/**
 * Fetch a weekly menu for an agent by slug and weekStartDate.
 * Attunes Authorization to "Bearer ${secret}".
 */
export async function getAgentWeeklyMenu(
  agentSlug: string,
  weekStartDate: string
): Promise<WeeklyMenu | null> {
  const { baseUrl, internalSecret } = loadConfig()
  if (!internalSecret) {
    throw new Error('INTERNAL_API_SECRET or ALCHM_KITCHEN_SYNC_SECRET is required.')
  }
  const url = `${baseUrl}/api/menu-planner/agent-weekly-menu?agentSlug=${encodeURIComponent(agentSlug)}&weekStartDate=${encodeURIComponent(weekStartDate)}`

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${internalSecret}`,
      'X-Sync-Secret': internalSecret,
      Accept: 'application/json',
    },
  })

  if (res.status === 404) {
    return null
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '(unreadable)')
    throw new Error(`getAgentWeeklyMenu failed (${res.status}): ${text}`)
  }

  const data = await res.json()
  return data.success && data.menu ? data.menu : null
}

/**
 * Create or update a weekly menu for an agent.
 * Attunes Authorization to "Bearer ${secret}".
 */
export async function postAgentWeeklyMenu(
  menu: WeeklyMenu,
  eventId: string
): Promise<WeeklyMenuResponse> {
  const { baseUrl, internalSecret } = loadConfig()
  if (!internalSecret) {
    throw new Error('INTERNAL_API_SECRET or ALCHM_KITCHEN_SYNC_SECRET is required.')
  }
  const url = `${baseUrl}/api/menu-planner/agent-weekly-menu`

  // Publication is reserved in our durable ledger before this call. Until WTEN
  // guarantees atomic feed deduplication, an ambiguous attempt must not retry.
  const delivery = await deliverToWten({
    endpoint: 'menu-planner/agent-weekly-menu',
    url,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${internalSecret}`,
      'X-Sync-Secret': internalSecret,
    },
    body: menu,
    eventId,
    maxAttempts: 1,
  })

  if (!delivery.ok) {
    throw new Error('Weekly menu publication could not be confirmed')
  }

  const result = delivery.body as WeeklyMenuResponse | null
  if (result?.success !== true || typeof result.menu?.id !== 'string') {
    throw new Error('Weekly menu publication returned an invalid response')
  }
  return result
}
