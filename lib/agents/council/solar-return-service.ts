import 'server-only'
import { prisma } from '@/lib/db'
import {
  SOLAR_RETURN_COUNCIL_VERSION,
  type SolarReturnCouncilEdition,
  type SolarReturnCouncilResponse,
} from './solar-return-types'
import { parseSolarReturnCouncilEdition } from './solar-return-edition-schema'
import { fetchSolarReturnSky } from './solar-return-sky'
import {
  createSolarReturnBriefingEdition,
  generateSolarReturnEdition,
} from './solar-return-episode'

const STORE_READ_BUDGET_MS = 2_000
const IN_MEMORY_CACHE_LIMIT = 12
const IN_MEMORY_CACHE_TTL_MS = 600_000 // 10 minutes

interface CacheEntry {
  edition: SolarReturnCouncilEdition
  status: 'published' | 'briefing'
  expiresAt: number
}

const memoryCache = new Map<string, CacheEntry>()

export function solarReturnEditionKey(dateStr: string, yearsAgo: number = 1): string {
  const clamped = Math.max(1, Math.min(120, Math.round(yearsAgo)))
  return clamped === 1
    ? `${SOLAR_RETURN_COUNCIL_VERSION}:${dateStr}`
    : `${SOLAR_RETURN_COUNCIL_VERSION}:${dateStr}:y-${clamped}`
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Store read timeout')), timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function isSubstantiallyVoiced(edition: SolarReturnCouncilEdition): boolean {
  const modelTurns = edition.turns.filter(t => t.provenance.source === 'model').length
  return modelTurns >= Math.ceil(edition.turns.length / 2)
}

async function readFromStore(key: string): Promise<SolarReturnCouncilEdition | null> {
  try {
    const row = await withTimeout(
      prisma.council_daily_editions.findUnique({
        where: { id: key },
      }),
      STORE_READ_BUDGET_MS
    )
    if (!row || row.status !== 'published' || !row.payload) {
      return null
    }
    const edition = parseSolarReturnCouncilEdition(row.payload)
    if (
      !edition ||
      edition.promptVersion !== SOLAR_RETURN_COUNCIL_VERSION ||
      !isSubstantiallyVoiced(edition)
    ) {
      return null
    }
    return edition
  } catch {
    return null
  }
}

async function saveToStore(key: string, edition: SolarReturnCouncilEdition): Promise<void> {
  if (!isSubstantiallyVoiced(edition)) {
    return
  }
  try {
    const payload = JSON.parse(JSON.stringify(edition))
    await prisma.council_daily_editions.upsert({
      where: { id: key },
      create: {
        id: key,
        editionId: edition.id,
        day: edition.date,
        promptVersion: edition.promptVersion,
        status: 'published',
        payload,
        publishedAt: new Date(),
      },
      update: {
        payload,
        status: 'published',
        publishedAt: new Date(),
      },
    })
  } catch {
    // Non-fatal if DB is unreachable
  }
}

export function getCachedSolarReturnEdition(
  key: string
): { edition: SolarReturnCouncilEdition; status: 'published' | 'briefing' } | null {
  const cached = memoryCache.get(key)
  if (!cached) return null
  if (Date.now() > cached.expiresAt) {
    memoryCache.delete(key)
    return null
  }
  return { edition: cached.edition, status: cached.status }
}

export function setCachedSolarReturnEdition(
  key: string,
  edition: SolarReturnCouncilEdition,
  status: 'published' | 'briefing' = isSubstantiallyVoiced(edition) ? 'published' : 'briefing'
): void {
  if (memoryCache.size >= IN_MEMORY_CACHE_LIMIT) {
    const oldestKey = memoryCache.keys().next().value
    if (oldestKey) {
      memoryCache.delete(oldestKey)
    }
  }
  memoryCache.set(key, {
    edition,
    status,
    expiresAt: Date.now() + IN_MEMORY_CACHE_TTL_MS,
  })
}

/**
 * Loads or computes a Solar Return Historical Council edition.
 * Returns cached LLM-voiced editions if published, otherwise computes a fast
 * placement-specific briefing in memory without poisoning the persistent store.
 */
export async function getSolarReturnCouncilEdition(
  targetDate?: Date,
  yearsAgo: number = 1
): Promise<SolarReturnCouncilResponse> {
  const clampedYears = Math.max(1, Math.min(120, Math.round(yearsAgo)))
  const refDate = targetDate && !isNaN(targetDate.getTime()) ? targetDate : new Date()
  const dateStr = refDate.toISOString().slice(0, 10)
  const key = solarReturnEditionKey(dateStr, clampedYears)

  // 1. Check in-memory cache
  const memoryHit = getCachedSolarReturnEdition(key)
  if (memoryHit) {
    return {
      status: memoryHit.status,
      edition: memoryHit.edition,
    }
  }

  // 2. Check database store for a published LLM-voiced edition within budget
  const storeHit = await readFromStore(key)
  if (storeHit) {
    setCachedSolarReturnEdition(key, storeHit, 'published')
    return {
      status: 'published',
      edition: storeHit,
    }
  }

  // 3. Compute placement-specific deterministic briefing in memory (do NOT persist as published)
  try {
    const telemetry = await fetchSolarReturnSky(refDate, { yearsAgo: clampedYears })
    const edition = createSolarReturnBriefingEdition(telemetry, dateStr, clampedYears)

    setCachedSolarReturnEdition(key, edition, 'briefing')

    return {
      status: 'briefing',
      edition,
    }
  } catch {
    return {
      status: 'unavailable',
      edition: null,
      message: 'Solar return ephemeris calculation currently unavailable.',
    }
  }
}

/**
 * Generates an LLM-voiced Solar Return Council edition on demand and persists
 * it only if model voices actually succeeded.
 */
export async function publishSolarReturnEdition(
  targetDate?: Date,
  yearsAgo: number = 1,
  options?: { deadlineMs?: number }
): Promise<SolarReturnCouncilResponse> {
  const clampedYears = Math.max(1, Math.min(120, Math.round(yearsAgo)))
  const refDate = targetDate && !isNaN(targetDate.getTime()) ? targetDate : new Date()
  const dateStr = refDate.toISOString().slice(0, 10)
  const key = solarReturnEditionKey(dateStr, clampedYears)

  const cached = getCachedSolarReturnEdition(key)
  if (cached && cached.status === 'published') {
    return { status: 'published', edition: cached.edition }
  }

  const storeHit = await readFromStore(key)
  if (storeHit) {
    setCachedSolarReturnEdition(key, storeHit, 'published')
    return { status: 'published', edition: storeHit }
  }

  try {
    const telemetry = await fetchSolarReturnSky(refDate, { yearsAgo: clampedYears })
    const edition = await generateSolarReturnEdition(telemetry, dateStr, {
      yearsAgo: clampedYears,
      deadlineMs: options?.deadlineMs ?? Date.now() + 45_000,
    })

    const hasModelTurns = isSubstantiallyVoiced(edition)
    const status = hasModelTurns ? 'published' : 'briefing'
    setCachedSolarReturnEdition(key, edition, status)
    if (hasModelTurns) {
      await saveToStore(key, edition)
    }

    return {
      status,
      edition,
    }
  } catch {
    return {
      status: 'unavailable',
      edition: null,
      message: 'Solar return voice synthesis currently unavailable.',
    }
  }
}
