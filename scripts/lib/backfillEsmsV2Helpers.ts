/**
 * Pure helpers & mathematical recomputation kernel for `scripts/backfillEsmsV2.ts`.
 *
 * Strictly read-only in `--dry-run` mode (the default); enforces `TZ=UTC`
 * and delegates all physics to canonical `lib/physicsV2` + `lib/thermodynamics/kalchm`.
 */

import {
  aggregateZodiacElementalsV2,
  calculateAlchemicalFromPlanetsDetailedV2,
  isNewYorkSkyDiurnalLite,
  resolveCanonicalV2Body,
  type V2PlanetPosition,
  type V2PlanetPositions,
} from '@/lib/physicsV2'
import {
  calculateKalchm,
  calculateMonica,
  calculateThermodynamics,
} from '@/lib/thermodynamics/kalchm'

export const TARGET_PHYSICS_VERSION = 'esms-v2.0' as const
export const IDEMPOTENT_TOLERANCE = 1e-6

export const BACKFILL_TABLES = [
  'user_natal_charts',
  'historical_agents',
  'user_profiles',
  'created_agents',
  'agent_attachments',
  'temporal_analysis_cache',
  'consciousness_snapshots',
] as const

export type BackfillTableName = (typeof BACKFILL_TABLES)[number]

export interface BackfillCliOptions {
  apply: boolean
  dryRun: boolean
  limit: number | null
  table: BackfillTableName | null
}

export interface EsmsAxes {
  spirit: number
  essence: number
  matter: number
  substance: number
}

export interface RecomputedEsmsV2State {
  physicsVersion: typeof TARGET_PHYSICS_VERSION
  esms: EsmsAxes
  residual: EsmsAxes
  elementals: { Fire: number; Water: number; Earth: number; Air: number }
  dominantElement: 'Fire' | 'Water' | 'Earth' | 'Air'
  kalchm: number
  monica: number | null
  thermodynamics: {
    heat: number
    entropy: number
    reactivity: number
    gregsEnergy: number
  }
  aspectCount: number
}

export interface MoverRecord {
  table: BackfillTableName
  id: string
  label: string
  oldVersion: string | null
  before: EsmsAxes | null
  after: EsmsAxes
  deltas: EsmsAxes
  l1Delta: number
}

export interface TableAuditSummary {
  table: BackfillTableName
  scanned: number
  needsUpdate: number
  alreadyV2Skipped: number
  unparseable: number
  malformedSamples: string[]
}

export interface AxisDeltaStats {
  min: number
  median: number
  max: number
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function parseCliArgs(argv: readonly string[]): BackfillCliOptions {
  const apply = argv.includes('--apply')
  let limit: number | null = null
  let table: BackfillTableName | null = null

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg.startsWith('--limit=')) {
      const n = Number.parseInt(arg.slice('--limit='.length), 10)
      if (Number.isFinite(n) && n > 0) limit = n
    } else if (arg === '--limit' && argv[i + 1]) {
      const n = Number.parseInt(argv[i + 1], 10)
      if (Number.isFinite(n) && n > 0) limit = n
    } else if (arg.startsWith('--table=')) {
      const t = arg.slice('--table='.length) as BackfillTableName
      if (BACKFILL_TABLES.includes(t)) table = t
    } else if (arg === '--table' && argv[i + 1]) {
      const t = argv[i + 1] as BackfillTableName
      if (BACKFILL_TABLES.includes(t)) table = t
    }
  }

  return {
    apply,
    dryRun: !apply,
    limit,
    table,
  }
}

export function assertUtcTimezone(): void {
  if (new Date().getTimezoneOffset() !== 0) {
    throw new Error('scripts/backfillEsmsV2.ts must run under TZ=UTC for deterministic math.')
  }
}

function normalizePositionEntry(raw: unknown): V2PlanetPosition | null {
  if (typeof raw === 'string' && raw.trim()) {
    return { sign: raw.trim().toLowerCase() }
  }
  if (!isRecord(raw)) return null

  const signRaw =
    typeof raw.sign === 'string'
      ? raw.sign
      : isRecord(raw.Sign) && typeof raw.Sign.label === 'string'
        ? raw.Sign.label
        : null
  if (!signRaw || !signRaw.trim()) return null

  const pos: V2PlanetPosition = { sign: signRaw.trim().toLowerCase() }

  const deg =
    typeof raw.degree === 'number'
      ? raw.degree
      : typeof raw.degrees === 'number'
        ? raw.degrees
        : typeof raw.signDegree === 'number'
          ? raw.signDegree
          : undefined
  if (typeof deg === 'number' && Number.isFinite(deg)) {
    pos.degree = deg >= 0 && deg < 30 ? deg : ((deg % 30) + 30) % 30
  }

  const lon =
    typeof raw.exactLongitude === 'number'
      ? raw.exactLongitude
      : typeof raw.longitude === 'number'
        ? raw.longitude
        : isRecord(raw.ChartPosition) &&
            isRecord(raw.ChartPosition.Ecliptic) &&
            typeof raw.ChartPosition.Ecliptic.DecimalDegrees === 'number'
          ? raw.ChartPosition.Ecliptic.DecimalDegrees
          : undefined
  if (typeof lon === 'number' && Number.isFinite(lon)) {
    pos.exactLongitude = lon
  }

  const speed =
    typeof raw.longitudeSpeed === 'number'
      ? raw.longitudeSpeed
      : typeof raw.speed === 'number'
        ? raw.speed
        : undefined
  if (typeof speed === 'number' && Number.isFinite(speed)) {
    pos.longitudeSpeed = speed
  }

  const distance =
    typeof raw.distance === 'number'
      ? raw.distance
      : typeof raw.distanceAu === 'number'
        ? raw.distanceAu
        : undefined
  if (typeof distance === 'number' && Number.isFinite(distance)) {
    pos.distance = distance
  }

  return pos
}

function ingestPositionMap(out: V2PlanetPositions, mapObj: unknown): void {
  if (!isRecord(mapObj)) return
  for (const [rawKey, rawVal] of Object.entries(mapObj)) {
    const body = resolveCanonicalV2Body(rawKey)
    if (!body) continue
    const normalized = normalizePositionEntry(rawVal)
    if (normalized) {
      out[body] = normalized
    }
  }
}

export function extractV2PositionsFromChartJson(
  rawChart: unknown,
  rawFallbackPositions?: unknown
): V2PlanetPositions | null {
  const out: V2PlanetPositions = {}

  if (isRecord(rawChart)) {
    if (isRecord(rawChart.planets)) {
      ingestPositionMap(out, rawChart.planets)
    }

    const tropical = isRecord(rawChart.tropical) ? rawChart.tropical : null
    if (tropical) {
      const cb = isRecord(tropical.CelestialBodies) ? tropical.CelestialBodies : null
      if (cb && Array.isArray(cb.all)) {
        for (const item of cb.all) {
          if (!isRecord(item) || typeof item.label !== 'string') continue
          const body = resolveCanonicalV2Body(item.label)
          if (!body) continue
          const normalized = normalizePositionEntry(item)
          if (normalized) out[body] = normalized
        }
      }
      if (tropical.Ascendant) {
        const asc = normalizePositionEntry(tropical.Ascendant)
        if (asc) out.Ascendant = asc
      }
    }

    // Bare direct map fallback (e.g. { Sun: { sign: 'leo', ... }, Ascendant: ... })
    ingestPositionMap(out, rawChart)

    if (isRecord(rawChart.ascendant) && !out.Ascendant) {
      const asc = normalizePositionEntry(rawChart.ascendant)
      if (asc) out.Ascendant = asc
    }
  }

  if (Object.keys(out).length === 0 && rawFallbackPositions !== undefined) {
    if (isRecord(rawFallbackPositions)) {
      ingestPositionMap(out, rawFallbackPositions)
    }
  }

  return Object.keys(out).length > 0 ? out : null
}

export function resolveBirthSectFromRow(
  birthDate: Date | string | null | undefined,
  birthTime?: string | null,
  rawChart?: unknown
): boolean {
  if (isRecord(rawChart) && typeof rawChart.isDiurnal === 'boolean') {
    return rawChart.isDiurnal
  }
  if (birthDate instanceof Date && !Number.isNaN(birthDate.getTime())) {
    if (typeof birthTime === 'string' && /^\d{1,2}:\d{2}/.test(birthTime.trim())) {
      const [hh, mm] = birthTime
        .trim()
        .split(':')
        .map(n => Number.parseInt(n, 10))
      if (Number.isFinite(hh)) {
        const dt = new Date(
          Date.UTC(
            birthDate.getUTCFullYear(),
            birthDate.getUTCMonth(),
            birthDate.getUTCDate(),
            hh,
            Number.isFinite(mm) ? mm : 0,
            0
          )
        )
        return isNewYorkSkyDiurnalLite(dt)
      }
    }
    return isNewYorkSkyDiurnalLite(birthDate)
  }
  if (typeof birthDate === 'string' && birthDate.trim()) {
    const cleanDate = birthDate.trim()
    const cleanTime =
      typeof birthTime === 'string' && birthTime.trim()
        ? birthTime.trim().length === 5
          ? `${birthTime.trim()}:00`
          : birthTime.trim()
        : '12:00:00'
    const iso = cleanDate.includes('T') ? cleanDate : `${cleanDate}T${cleanTime}Z`
    const dt = new Date(iso)
    if (!Number.isNaN(dt.getTime())) {
      return isNewYorkSkyDiurnalLite(dt)
    }
  }
  return isNewYorkSkyDiurnalLite(new Date())
}

export function recomputeEsmsV2State(
  positions: V2PlanetPositions,
  diurnal: boolean
): RecomputedEsmsV2State {
  const detail = calculateAlchemicalFromPlanetsDetailedV2(positions, diurnal, {
    injectAscendant: positions.Ascendant === undefined,
  })
  const elemPositions =
    detail.ascendantInjected && !positions.Ascendant
      ? { ...positions, Ascendant: { sign: 'aries', degree: 0 } }
      : positions
  const elementals = aggregateZodiacElementalsV2(elemPositions, diurnal)

  const esms: EsmsAxes = {
    spirit: detail.totals.Spirit,
    essence: detail.totals.Essence,
    matter: detail.totals.Matter,
    substance: detail.totals.Substance,
  }
  const residual: EsmsAxes = {
    spirit: detail.residual.Spirit,
    essence: detail.residual.Essence,
    matter: detail.residual.Matter,
    substance: detail.residual.Substance,
  }

  const ranked = (
    Object.entries(elementals) as Array<['Fire' | 'Water' | 'Earth' | 'Air', number]>
  ).sort((a, b) => b[1] - a[1])
  const dominantElement = ranked[0][0]

  const kalchm = calculateKalchm(esms)
  const thermodynamics = calculateThermodynamics({
    ...esms,
    fire: elementals.Fire,
    water: elementals.Water,
    air: elementals.Air,
    earth: elementals.Earth,
  })
  const monica = calculateMonica({
    energy: thermodynamics.gregsEnergy,
    reactivity: thermodynamics.reactivity,
    kalchm,
  })

  return {
    physicsVersion: TARGET_PHYSICS_VERSION,
    esms,
    residual,
    elementals,
    dominantElement,
    kalchm,
    monica,
    thermodynamics,
    aspectCount: detail.aspects.length,
  }
}

export function readStoredPhysicsVersion(...containers: unknown[]): string | null {
  for (const c of containers) {
    if (!isRecord(c)) continue
    if (typeof c.physicsVersion === 'string') return c.physicsVersion
    if (typeof c.physics_model_version === 'string') return c.physics_model_version
    if (isRecord(c.preferences)) {
      if (typeof c.preferences.physicsVersion === 'string') return c.preferences.physicsVersion
      if (typeof c.preferences.physics_model_version === 'string') {
        return c.preferences.physics_model_version
      }
    }
    if (isRecord(c.alchemicalState) && typeof c.alchemicalState.physicsVersion === 'string') {
      return c.alchemicalState.physicsVersion
    }
  }
  return null
}

function finiteOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

export function extractExistingEsmsVector(...sources: unknown[]): EsmsAxes | null {
  for (const s of sources) {
    if (!isRecord(s)) continue

    const s0 = finiteOrNull(s.spiritScore ?? s.spirit ?? s.Spirit)
    const e0 = finiteOrNull(s.essenceScore ?? s.essence ?? s.Essence)
    const m0 = finiteOrNull(s.matterScore ?? s.matter ?? s.Matter)
    const sub0 = finiteOrNull(s.substanceScore ?? s.substance ?? s.Substance)
    if (s0 !== null && e0 !== null && m0 !== null && sub0 !== null) {
      return { spirit: s0, essence: e0, matter: m0, substance: sub0 }
    }

    const ae = isRecord(s['Alchemy Effects']) ? s['Alchemy Effects'] : null
    if (ae) {
      const s1 = finiteOrNull(ae['Total Spirit'])
      const e1 = finiteOrNull(ae['Total Essence'])
      const m1 = finiteOrNull(ae['Total Matter'])
      const sub1 = finiteOrNull(ae['Total Substance'])
      if (s1 !== null && e1 !== null && m1 !== null && sub1 !== null) {
        return { spirit: s1, essence: e1, matter: m1, substance: sub1 }
      }
    }

    const nested = isRecord(s.esms) ? s.esms : isRecord(s.alchemicalElements) ? s.alchemicalElements : null
    if (nested) {
      const fromNested = extractExistingEsmsVector(nested)
      if (fromNested) return fromNested
    }
  }
  return null
}

export function isAlreadyV2AndAligned(
  oldVersion: string | null,
  before: EsmsAxes | null,
  after: EsmsAxes,
  tol = IDEMPOTENT_TOLERANCE
): boolean {
  if (oldVersion !== TARGET_PHYSICS_VERSION || before === null) return false
  return (
    Math.abs(before.spirit - after.spirit) <= tol &&
    Math.abs(before.essence - after.essence) <= tol &&
    Math.abs(before.matter - after.matter) <= tol &&
    Math.abs(before.substance - after.substance) <= tol
  )
}

export function computeMoverRecord(
  table: BackfillTableName,
  id: string,
  label: string,
  oldVersion: string | null,
  before: EsmsAxes | null,
  after: EsmsAxes
): MoverRecord {
  const base = before ?? { spirit: 0, essence: 0, matter: 0, substance: 0 }
  const deltas: EsmsAxes = {
    spirit: after.spirit - base.spirit,
    essence: after.essence - base.essence,
    matter: after.matter - base.matter,
    substance: after.substance - base.substance,
  }
  const l1Delta =
    before === null
      ? 0
      : Math.abs(deltas.spirit) +
        Math.abs(deltas.essence) +
        Math.abs(deltas.matter) +
        Math.abs(deltas.substance)

  return { table, id, label, oldVersion, before, after, deltas, l1Delta }
}

function axisStats(values: number[]): AxisDeltaStats {
  if (values.length === 0) return { min: 0, median: 0, max: 0 }
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median =
    sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
  return {
    min: sorted[0],
    median,
    max: sorted[sorted.length - 1],
  }
}

export function summarizeDeltas(movers: readonly MoverRecord[]): {
  comparableCount: number
  perAxis: Record<keyof EsmsAxes | 'l1', AxisDeltaStats>
  top5Movers: MoverRecord[]
} {
  const comparable = movers.filter(m => m.before !== null)
  return {
    comparableCount: comparable.length,
    perAxis: {
      spirit: axisStats(comparable.map(m => m.deltas.spirit)),
      essence: axisStats(comparable.map(m => m.deltas.essence)),
      matter: axisStats(comparable.map(m => m.deltas.matter)),
      substance: axisStats(comparable.map(m => m.deltas.substance)),
      l1: axisStats(comparable.map(m => m.l1Delta)),
    },
    top5Movers: [...comparable].sort((a, b) => b.l1Delta - a.l1Delta).slice(0, 5),
  }
}
