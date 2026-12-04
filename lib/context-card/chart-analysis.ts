import type {
  ContextCardAspect,
  ContextCardBirth,
  ContextCardDispositorSummary,
  ContextCardHouse,
  ContextCardPlacement,
  ContextCardProfection,
  ContextCardSect,
  ContextCardStellium,
} from './types'
import { SIGN_ELEMENTS, SIGN_MODALITIES, SIGN_ORDER, normalizeSign } from './types'

export const MODERN_RULER: Record<string, string> = {
  Aries: 'Mars',
  Taurus: 'Venus',
  Gemini: 'Mercury',
  Cancer: 'Moon',
  Leo: 'Sun',
  Virgo: 'Mercury',
  Libra: 'Venus',
  Scorpio: 'Pluto',
  Sagittarius: 'Jupiter',
  Capricorn: 'Saturn',
  Aquarius: 'Uranus',
  Pisces: 'Neptune',
}

export const TRADITIONAL_RULER: Record<string, string> = {
  Aries: 'Mars',
  Taurus: 'Venus',
  Gemini: 'Mercury',
  Cancer: 'Moon',
  Leo: 'Sun',
  Virgo: 'Mercury',
  Libra: 'Venus',
  Scorpio: 'Mars',
  Sagittarius: 'Jupiter',
  Capricorn: 'Saturn',
  Aquarius: 'Saturn',
  Pisces: 'Jupiter',
}

const PLANET_DOMICILES: Record<string, string[]> = {
  Sun: ['Leo'],
  Moon: ['Cancer'],
  Mercury: ['Gemini', 'Virgo'],
  Venus: ['Taurus', 'Libra'],
  Mars: ['Aries', 'Scorpio'],
  Jupiter: ['Sagittarius', 'Pisces'],
  Saturn: ['Capricorn', 'Aquarius'],
  Uranus: ['Aquarius'],
  Neptune: ['Pisces'],
  Pluto: ['Scorpio'],
}

export function getRulersForSign(sign: string): {
  modern: string
  traditional: string
  label: string
} {
  const norm = normalizeSign(sign)
  const modern = MODERN_RULER[norm] || 'Sun'
  const traditional = TRADITIONAL_RULER[norm] || modern
  const label = modern === traditional ? modern : `${modern} / ${traditional}`
  return { modern, traditional, label }
}

export function ordinal(n: number): string {
  if (!Number.isFinite(n)) return String(n)
  const absN = Math.abs(Math.trunc(n))
  const mod100 = absN % 100
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`
  switch (absN % 10) {
    case 1:
      return `${n}st`
    case 2:
      return `${n}nd`
    case 3:
      return `${n}rd`
    default:
      return `${n}th`
  }
}

export function norm360(x: number): number {
  return ((x % 360) + 360) % 360
}

export function placementLon(sign: string, deg: number): number {
  const idx = SIGN_ORDER.indexOf(normalizeSign(sign))
  return norm360((idx < 0 ? 0 : idx) * 30 + deg)
}

export function fmtDegree(d: number): string {
  const deg = Math.floor(d)
  const min = Math.round((d - deg) * 60)
  const dd = min === 60 ? deg + 1 : deg
  const mm = min === 60 ? 0 : min
  return `${dd}°${String(mm).padStart(2, '0')}'`
}

/**
 * Formats a Date as an ISO-8601 timestamp with explicit UTC offset (`±HH:MM`).
 * When `offsetMinutesEast` is omitted, uses the host Date's local timezone offset.
 */
export function formatIsoWithOffset(date: Date, offsetMinutesEast?: number): string {
  const offset =
    typeof offsetMinutesEast === 'number' && Number.isFinite(offsetMinutesEast)
      ? Math.trunc(offsetMinutesEast)
      : -date.getTimezoneOffset()
  const shifted = new Date(date.getTime() + offset * 60_000)
  const pad2 = (n: number) => String(n).padStart(2, '0')
  const yr = shifted.getUTCFullYear()
  const yearStr = yr < 0 ? `-${String(Math.abs(yr)).padStart(4, '0')}` : String(yr).padStart(4, '0')
  const datePart = `${yearStr}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`
  const timePart = `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}:${pad2(shifted.getUTCSeconds())}`
  const sign = offset >= 0 ? '+' : '-'
  const absOff = Math.abs(offset)
  const offH = pad2(Math.floor(absOff / 60))
  const offM = pad2(absOff % 60)
  return `${datePart}T${timePart}${sign}${offH}:${offM}`
}

/**
 * Assigns an ecliptic longitude (0–360°) to its astrological house (1–12),
 * guarding against floating-point cusp boundary jitter (e.g. Ascendant dropping into House 12).
 */
export function assignHouse(lon: number, houseCuspLons: number[], body?: string): number {
  if (body === 'Ascendant') return 1
  if (!Array.isArray(houseCuspLons) || houseCuspLons.length !== 12) return 1

  const pLon = norm360(lon)
  const cusps = houseCuspLons.map(norm360)
  const EPS = 1e-6

  // First pass: snap bodies sitting within EPS of a cusp directly into that house
  for (let h = 0; h < 12; h++) {
    const distToCusp = norm360(cusps[h] - pLon)
    if (distToCusp <= EPS || Math.abs(distToCusp - 360) <= EPS) {
      return h + 1
    }
  }

  // Second pass: check clockwise ecliptic span from cusp[h] to cusp[(h+1)%12]
  for (let h = 0; h < 12; h++) {
    const curr = cusps[h]
    const next = cusps[(h + 1) % 12]
    const span = norm360(next - curr) || 360
    const distFromCurr = norm360(pLon - curr)
    if (distFromCurr < span) {
      return h + 1
    }
  }

  return 1
}

export function computeSect(
  sunLon: number | null,
  ascLon: number | null,
  sunHouse?: number
): ContextCardSect {
  const sunAboveHorizon =
    sunLon != null && ascLon != null
      ? norm360(sunLon - ascLon) >= 180
      : typeof sunHouse === 'number'
        ? sunHouse >= 7 && sunHouse <= 12
        : true

  if (sunAboveHorizon) {
    return {
      type: 'Diurnal',
      sunAboveHorizon: true,
      beneficOfSect: 'Jupiter',
      constructiveMalefic: 'Saturn',
      summary:
        'Diurnal (Day chart — Sun above horizon; Saturn is the more constructive malefic, Jupiter is the primary benefic)',
    }
  }

  return {
    type: 'Nocturnal',
    sunAboveHorizon: false,
    beneficOfSect: 'Venus',
    constructiveMalefic: 'Mars',
    summary:
      'Nocturnal (Night chart — Sun below horizon; Mars is the more constructive malefic, Venus is the primary benefic)',
  }
}

function formatPlanetHouseSummary(p: ContextCardPlacement | undefined): string {
  if (!p) return 'Unknown'
  const houseLabel = p.house && p.house > 0 ? ordinal(p.house) : 'N/A'
  return `${normalizeSign(p.sign)} · ${houseLabel}${p.retro ? ' (Rx)' : ''}`
}

export function enrichHousesWithRulers(
  houses: ContextCardHouse[],
  planets: ContextCardPlacement[]
): ContextCardHouse[] {
  const byBody = new Map(planets.map(p => [p.body, p]))
  return houses.map(h => {
    const sign = normalizeSign(h.sign)
    const { modern, traditional } = getRulersForSign(sign)
    const modPlacement = formatPlanetHouseSummary(byBody.get(modern))
    const rulerPlacement =
      modern === traditional
        ? modPlacement
        : `${modPlacement} / ${formatPlanetHouseSummary(byBody.get(traditional))}`
    return {
      ...h,
      sign,
      ruler: modern,
      traditionalRuler: traditional,
      rulerPlacement,
    }
  })
}

export function computeChartRulerDetail(
  houses: ContextCardHouse[],
  planets: ContextCardPlacement[],
  risingSign: string
): string {
  const normRising = normalizeSign(risingSign)
  const { modern, traditional } = getRulersForSign(normRising)
  const ruledHouses = houses
    .filter(h => {
      const sign = normalizeSign(h.sign)
      return MODERN_RULER[sign] === modern
    })
    .map(h => ordinal(h.house))

  const rulerBody = planets.find(p => p.body === modern)
  const rulerTag = modern === traditional ? modern : `${modern} (trad. ${traditional})`
  const scope = ruledHouses.length > 0 ? ` (rules ${ruledHouses.join(' & ')})` : ''
  if (!rulerBody) return `${rulerTag}${scope}`

  const houseStr =
    rulerBody.house && rulerBody.house > 0 ? `, ${ordinal(rulerBody.house)} House` : ''
  const rxStr = rulerBody.retro ? ' (Rx)' : ''
  return `${rulerTag}${scope} → ${normalizeSign(rulerBody.sign)}${houseStr}${rxStr}`
}

function isPlanetDomiciled(p: ContextCardPlacement): boolean {
  if (p.dignity && p.dignity.toLowerCase() === 'domicile') return true
  const domSigns = PLANET_DOMICILES[p.body] || []
  return domSigns.includes(normalizeSign(p.sign))
}

function getDispositorForSign(sign: string, byBody: Map<string, ContextCardPlacement>): string {
  const norm = normalizeSign(sign)
  const trad = TRADITIONAL_RULER[norm]
  const mod = MODERN_RULER[norm] || 'Sun'
  if (trad && trad !== mod) {
    const tradPlacement = byBody.get(trad)
    if (tradPlacement && isPlanetDomiciled(tradPlacement)) {
      return trad
    }
  }
  return mod
}

export function computeDispositorSummary(
  planets: ContextCardPlacement[]
): ContextCardDispositorSummary {
  const byBody = new Map(planets.map(p => [p.body, p]))

  const domiciles = planets
    .filter(isPlanetDomiciled)
    .map(p => ({ body: p.body, sign: normalizeSign(p.sign) }))

  // Mutual receptions (modern or traditional domicile signs, excluding planets already in own domicile)
  const mutualReceptions: Array<[string, string]> = []
  for (let i = 0; i < planets.length; i++) {
    for (let j = i + 1; j < planets.length; j++) {
      const a = planets[i]
      const b = planets[j]
      if (isPlanetDomiciled(a) || isPlanetDomiciled(b)) continue
      const aDoms = PLANET_DOMICILES[a.body] || []
      const bDoms = PLANET_DOMICILES[b.body] || []
      if (bDoms.includes(normalizeSign(a.sign)) && aDoms.includes(normalizeSign(b.sign))) {
        mutualReceptions.push([a.body, b.body])
      }
    }
  }

  // Group planets sharing the same sign for readable dispositor chains
  const bySign = new Map<string, ContextCardPlacement[]>()
  for (const p of planets) {
    const s = normalizeSign(p.sign)
    const list = bySign.get(s) || []
    list.push(p)
    bySign.set(s, list)
  }

  const traceChain = (startSign: string, seedBodies?: string[]): string => {
    const visitedSigns = new Set<string>()
    const steps: string[] = []
    let currSign = normalizeSign(startSign)
    let isFirst = true
    let incomingRuler: string | undefined

    while (currSign && !visitedSigns.has(currSign) && steps.length < 8) {
      visitedSigns.add(currSign)
      const occupants = bySign.get(currSign) || []
      const names =
        isFirst && seedBodies && seedBodies.length > 0
          ? seedBodies.join('/')
          : incomingRuler ||
            (occupants.length > 0
              ? occupants.map(o => o.body).join('/')
              : getDispositorForSign(currSign, byBody))
      steps.push(`${names} (${currSign})`)
      isFirst = false

      const rulerName = getDispositorForSign(currSign, byBody)
      const rulerPlacement = byBody.get(rulerName)
      if (!rulerPlacement) break

      const nextSign = normalizeSign(rulerPlacement.sign)
      if (nextSign === currSign) {
        if (rulerName !== names) {
          steps.push(`${rulerName} (${nextSign})`)
        }
        break
      }

      if (isPlanetDomiciled(rulerPlacement)) {
        steps.push(`${rulerName} (${nextSign})`)
        break
      }
      incomingRuler = rulerName
      currSign = nextSign
    }

    return steps.join(' → ')
  }

  const chains: string[] = []
  const sun = byBody.get('Sun')
  const mercury = byBody.get('Mercury')
  const moon = byBody.get('Moon')

  if (sun) {
    const sunSign = normalizeSign(sun.sign)
    const seed = mercury && normalizeSign(mercury.sign) === sunSign ? ['Sun', 'Mercury'] : ['Sun']
    const chain = traceChain(sunSign, seed)
    if (chain) chains.push(chain)
  }
  if (moon && (!sun || normalizeSign(moon.sign) !== normalizeSign(sun.sign))) {
    const moonChain = traceChain(normalizeSign(moon.sign), ['Moon'])
    if (moonChain && !chains.some(c => c.includes(moonChain))) {
      chains.push(moonChain)
    }
  }

  const parts: string[] = []
  if (domiciles.length > 0) {
    const domList = domiciles.map(d => `${d.body} (${d.sign})`)
    const domStr =
      domList.length === 1
        ? `${domList[0]} is in domicile`
        : domList.length === 2
          ? `${domList[0]} and ${domList[1]} are in domicile`
          : `${domList.slice(0, -1).join(', ')}, and ${domList[domList.length - 1]} are in domicile`
    parts.push(domStr)
  }
  if (chains.length > 0) {
    parts.push(chains[0])
  }
  if (mutualReceptions.length > 0) {
    parts.push(`Mutual reception: ${mutualReceptions.map(([a, b]) => `${a}–${b}`).join(', ')}`)
  }

  return {
    domiciles,
    mutualReceptions,
    chains,
    highlight: parts.join('; '),
  }
}

const ANGLE_NODE_TARGETS = ['Ascendant', 'Midheaven', 'North Node', 'South Node']
const ANGLE_NODE_ASPECTS = [
  { type: 'conjunction', angle: 0, orb: 5 },
  { type: 'opposition', angle: 180, orb: 5 },
  { type: 'square', angle: 90, orb: 4 },
  { type: 'trine', angle: 120, orb: 4 },
  { type: 'sextile', angle: 60, orb: 3.5 },
]

export function computeAngleAndNodeAspects(
  planets: ContextCardPlacement[],
  points: ContextCardPlacement[],
  lonByBody?: Record<string, number>
): ContextCardAspect[] {
  const targets = points.filter(p => ANGLE_NODE_TARGETS.includes(p.body))
  if (!planets.length || !targets.length) return []

  const getLon = (p: ContextCardPlacement) =>
    lonByBody && typeof lonByBody[p.body] === 'number'
      ? norm360(lonByBody[p.body])
      : placementLon(p.sign, p.deg)

  const results: ContextCardAspect[] = []
  const southNodeConjunctPlanets = new Set<string>()

  // Pre-detect South Node conjunctions so we don't emit duplicate North Node oppositions
  const southNode = targets.find(t => t.body === 'South Node')
  if (southNode) {
    const snLon = getLon(southNode)
    for (const pl of planets) {
      let sep = Math.abs(getLon(pl) - snLon) % 360
      if (sep > 180) sep = 360 - sep
      if (sep <= 5) southNodeConjunctPlanets.add(pl.body)
    }
  }

  for (const pl of planets) {
    const pLon = getLon(pl)
    for (const pt of targets) {
      // Only surface conjunctions to South Node (other aspects mirror North Node)
      if (pt.body === 'South Node') {
        const snLon = getLon(pt)
        let sep = Math.abs(pLon - snLon) % 360
        if (sep > 180) sep = 360 - sep
        if (sep <= 5) {
          results.push({
            a: pl.body,
            b: pt.body,
            type: 'conjunction',
            orb: Math.round(sep * 10) / 10,
            applying: false,
            klass: 'major',
            category: 'angle-node',
          })
        }
        continue
      }

      if (pt.body === 'North Node' && southNodeConjunctPlanets.has(pl.body)) {
        continue
      }

      const ptLon = getLon(pt)
      let sep = Math.abs(pLon - ptLon) % 360
      if (sep > 180) sep = 360 - sep

      let best: { type: string; orb: number } | null = null
      for (const def of ANGLE_NODE_ASPECTS) {
        const delta = Math.abs(sep - def.angle)
        if (delta <= def.orb && (!best || delta < best.orb)) {
          best = { type: def.type, orb: Math.round(delta * 10) / 10 }
        }
      }

      if (best) {
        results.push({
          a: pl.body,
          b: pt.body,
          type: best.type,
          orb: best.orb,
          applying: false,
          klass: 'major',
          category: 'angle-node',
        })
      }
    }
  }

  return results.sort((x, y) => x.orb - y.orb)
}

export function computeChartShapeAndHemisphere(planets: ContextCardPlacement[]): {
  chartShape: string
  shapeNote: string
  hemisphere: string
} {
  if (!planets.length) {
    return {
      chartShape: 'Balanced',
      shapeNote: 'No planetary positions supplied',
      hemisphere: 'Balanced',
    }
  }

  const lons = planets.map(p => placementLon(p.sign, p.deg)).sort((a, b) => a - b)
  const gaps: number[] = []
  for (let i = 0; i < lons.length; i++) {
    const curr = lons[i]
    const next = lons[(i + 1) % lons.length]
    gaps.push(norm360(next - curr))
  }
  const sortedGaps = [...gaps].sort((a, b) => b - a)
  const maxGap = sortedGaps[0] || 0
  const secondGap = sortedGaps[1] || 0

  let chartShape = 'Splash'
  let shapeNote = 'Planetary energy distributed broadly across the zodiac'

  if (maxGap >= 240) {
    chartShape = 'Bundle'
    shapeNote = 'Tightly concentrated focus within a single trine span'
  } else if (maxGap >= 165) {
    if (secondGap >= 60 && maxGap + secondGap >= 230) {
      chartShape = 'Bucket'
      shapeNote = 'Bowl concentration channeled through a singleton handle planet'
    } else {
      chartShape = 'Bowl'
      shapeNote = 'Planetary energy contained within one hemisphere for self-contained focus'
    }
  } else if (maxGap >= 110) {
    chartShape = 'Locomotive'
    shapeNote = 'Planetary energy concentrated for targeted expression'
  } else if (maxGap >= 60 && secondGap >= 60) {
    chartShape = 'Seesaw'
    shapeNote = 'Polarized energy toggling between two opposing clusters'
  }

  let east = 0
  let west = 0
  let upper = 0
  let lower = 0
  for (const p of planets) {
    if (!p.house || p.house <= 0) continue
    if ([10, 11, 12, 1, 2, 3].includes(p.house)) east += 1
    else west += 1
    if (p.house >= 7 && p.house <= 12) upper += 1
    else lower += 1
  }

  const ew = east > west ? 'Eastern' : west > east ? 'Western' : 'Balanced'
  const ul = upper > lower ? 'Upper' : lower > upper ? 'Lower' : 'Balanced'
  const hemisphere = ew === 'Balanced' && ul === 'Balanced' ? 'Balanced' : `${ew} / ${ul}`

  return { chartShape, shapeNote, hemisphere }
}

const CANONICAL_BODY_ORDER = [
  'Sun',
  'Moon',
  'Mercury',
  'Venus',
  'Mars',
  'Jupiter',
  'Saturn',
  'Uranus',
  'Neptune',
  'Pluto',
  'North Node',
  'Part of Fortune',
  'Lilith',
  'Chiron',
  'Ascendant',
  'Midheaven',
  'South Node',
]

export function computeStelliums(
  planets: ContextCardPlacement[],
  points: ContextCardPlacement[]
): ContextCardStellium[] {
  const includedPoints = points.filter(p =>
    ['North Node', 'Part of Fortune', 'Lilith', 'Chiron'].includes(p.body)
  )
  const combined = [...planets, ...includedPoints]
  const hasHouses = planets.some(p => p.house > 0)

  const groups = new Map<string, { house?: number; sign: string; items: ContextCardPlacement[] }>()
  for (const item of combined) {
    const sign = normalizeSign(item.sign)
    const house = hasHouses && item.house > 0 ? item.house : undefined
    const key = house ? `${house}:${sign}` : sign
    const entry = groups.get(key) || { house, sign, items: [] }
    entry.items.push(item)
    groups.set(key, entry)
  }

  const stelliums: ContextCardStellium[] = []
  for (const entry of groups.values()) {
    const groupPlanets = entry.items.filter(i => i.kind === 'planet')
    const groupPoints = entry.items.filter(i => i.kind === 'point')

    if (groupPlanets.length < 3 && !(groupPlanets.length >= 2 && entry.items.length >= 3)) {
      continue
    }

    const orderIdx = (body: string) => {
      const idx = CANONICAL_BODY_ORDER.indexOf(body)
      return idx < 0 ? 99 : idx
    }
    groupPlanets.sort((a, b) => orderIdx(a.body) - orderIdx(b.body))
    groupPoints.sort((a, b) => orderIdx(a.body) - orderIdx(b.body))

    const ordered = [...groupPlanets, ...groupPoints]
    const label = entry.house ? `${ordinal(entry.house)} House ${entry.sign}` : entry.sign

    const parts: string[] = []
    for (let i = 0; i < ordered.length; i++) {
      const curr = ordered[i]
      const itemStr = `${curr.body} (${fmtDegree(curr.deg)})`
      if (i === 0) {
        parts.push(itemStr)
      } else {
        const prev = ordered[i - 1]
        const sep = Math.abs(curr.deg - prev.deg)
        const joiner = curr.kind === 'planet' && prev.kind === 'planet' && sep <= 8 ? ' ☌ ' : ' + '
        parts.push(joiner + itemStr)
      }
    }

    stelliums.push({
      label,
      house: entry.house,
      sign: entry.sign,
      bodies: ordered.map(o => ({ body: o.body, deg: o.deg, kind: o.kind })),
      summary: `**${label}:** ${parts.join('')}`,
    })
  }

  return stelliums.sort((a, b) => b.bodies.length - a.bodies.length)
}

export function computeAspectPatterns(
  planets: ContextCardPlacement[],
  aspects: ContextCardAspect[]
): string[] {
  const planetNames = new Set(planets.map(p => p.body))
  const byBody = new Map(planets.map(p => [p.body, p]))

  const majorPlanetAspects = aspects.filter(
    a =>
      a.klass === 'major' &&
      a.category !== 'angle-node' &&
      planetNames.has(a.a) &&
      planetNames.has(a.b)
  )

  if (!majorPlanetAspects.length) return []

  // Build conjunction clusters
  const adjConj = new Map<string, Set<string>>()
  for (const name of planetNames) adjConj.set(name, new Set())
  for (const a of majorPlanetAspects) {
    if (a.type === 'conjunction') {
      adjConj.get(a.a)?.add(a.b)
      adjConj.get(a.b)?.add(a.a)
    }
  }

  const visited = new Set<string>()
  const clusters: string[][] = []
  const clusterOf = new Map<string, number>()

  for (const p of planets) {
    if (visited.has(p.body)) continue
    const comp: string[] = []
    const queue = [p.body]
    visited.add(p.body)
    while (queue.length > 0) {
      const cur = queue.shift()!
      comp.push(cur)
      for (const nxt of adjConj.get(cur) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt)
          queue.push(nxt)
        }
      }
    }
    const idx = clusters.length
    clusters.push(comp)
    for (const m of comp) clusterOf.set(m, idx)
  }

  const clusterLabel = (idx: number): string => {
    const members = clusters[idx]
    const first = byBody.get(members[0])
    const sign = first ? normalizeSign(first.sign) : ''
    const house = first && first.house > 0 ? ordinal(first.house) : ''
    const loc = house ? ` (${sign}, ${house})` : sign ? ` (${sign})` : ''
    return `${members.join('–')}${loc}`
  }

  const hasClusterAspect = (c1: number, c2: number, type: string): ContextCardAspect | undefined =>
    majorPlanetAspects.find(
      a =>
        a.type === type &&
        ((clusterOf.get(a.a) === c1 && clusterOf.get(a.b) === c2) ||
          (clusterOf.get(a.a) === c2 && clusterOf.get(a.b) === c1))
    )

  const patterns: string[] = []

  // 1. Detect multi-body Square Clusters (e.g., Fixed Square between stellium & cluster)
  for (let i = 0; i < clusters.length; i++) {
    for (let j = i + 1; j < clusters.length; j++) {
      if (clusters[i].length < 2 && clusters[j].length < 2) continue
      const sq = hasClusterAspect(i, j, 'square')
      if (!sq) continue

      const c1 = clusters[i].length >= clusters[j].length ? j : i
      const c2 = c1 === i ? j : i
      const modA = SIGN_MODALITIES[normalizeSign(byBody.get(clusters[c1][0])?.sign || '')]
      const modB = SIGN_MODALITIES[normalizeSign(byBody.get(clusters[c2][0])?.sign || '')]
      const modPrefix = modA && modA === modB ? `${modA} Square` : 'Square Cluster'

      // Look for an opposition balancing either cluster
      let oppNote = ''
      for (let k = 0; k < clusters.length; k++) {
        if (k === c1 || k === c2) continue
        const opp2 = hasClusterAspect(c2, k, 'opposition')
        const opp1 = hasClusterAspect(c1, k, 'opposition')
        const opp = opp2 || opp1
        if (opp) {
          const anchorCluster = opp2 ? c2 : c1
          const oppInAnchor = clusterOf.get(opp.a) === anchorCluster
          const anchorName = oppInAnchor ? opp.a : opp.b
          const otherName = oppInAnchor ? opp.b : opp.a
          const pAnchor = byBody.get(anchorName)
          const pOther = byBody.get(otherName)
          const left = pAnchor?.house ? `${anchorName} (${ordinal(pAnchor.house)})` : anchorName
          const right = pOther
            ? `${otherName} (${normalizeSign(pOther.sign)}${pOther.house ? `, ${ordinal(pOther.house)}` : ''})`
            : otherName
          oppNote = `, balanced by ${left} ☍ ${right}`
          break
        }
      }

      patterns.push(`${modPrefix} — ${clusterLabel(c1)} □ ${clusterLabel(c2)}${oppNote}`)
    }
  }

  // 2. Detect T-Squares across distinct clusters (when not already captured above)
  if (patterns.length === 0) {
    for (let a = 0; a < clusters.length; a++) {
      for (let b = a + 1; b < clusters.length; b++) {
        if (!hasClusterAspect(a, b, 'opposition')) continue
        for (let apex = 0; apex < clusters.length; apex++) {
          if (apex === a || apex === b) continue
          if (hasClusterAspect(a, apex, 'square') && hasClusterAspect(b, apex, 'square')) {
            patterns.push(
              `T-Square — ${clusterLabel(a)} ☍ ${clusterLabel(b)}, apex ${clusterLabel(apex)}`
            )
          }
        }
      }
    }
  }

  // 3. Detect Grand Trines
  for (let a = 0; a < clusters.length; a++) {
    for (let b = a + 1; b < clusters.length; b++) {
      if (!hasClusterAspect(a, b, 'trine')) continue
      for (let c = b + 1; c < clusters.length; c++) {
        if (hasClusterAspect(a, c, 'trine') && hasClusterAspect(b, c, 'trine')) {
          const el = SIGN_ELEMENTS[normalizeSign(byBody.get(clusters[a][0])?.sign || '')] || ''
          patterns.push(
            `${el ? `${el} ` : ''}Grand Trine — ${clusterLabel(a)} △ ${clusterLabel(b)} △ ${clusterLabel(c)}`
          )
        }
      }
    }
  }

  if (patterns.length > 0) {
    return Array.from(new Set(patterns)).slice(0, 3)
  }

  // Fallback: top 2 tightest major planet aspects
  return majorPlanetAspects.slice(0, 2).map(a => `${a.a} ${a.type} ${a.b} (orb ${a.orb}°)`)
}

function parseYearMonthDay(
  birth: ContextCardBirth
): { year: number; month: number; day: number } | null {
  if (birth.isoTimestamp) {
    const m = birth.isoTimestamp.match(/^(-?\d{4})-(\d{2})-(\d{2})/)
    if (m) {
      return {
        year: parseInt(m[1], 10),
        month: parseInt(m[2], 10),
        day: parseInt(m[3], 10),
      }
    }
  }
  if (birth.date) {
    const isoMatch = birth.date.match(/^(-?\d{4})-(\d{2})-(\d{2})/)
    if (isoMatch) {
      return {
        year: parseInt(isoMatch[1], 10),
        month: parseInt(isoMatch[2], 10),
        day: parseInt(isoMatch[3], 10),
      }
    }
    const parsed = new Date(birth.date)
    if (!Number.isNaN(parsed.getTime())) {
      return {
        year: parsed.getUTCFullYear(),
        month: parsed.getUTCMonth() + 1,
        day: parsed.getUTCDate(),
      }
    }
  }
  return null
}

function parseRefYearMonthDay(
  ref: Date | string
): { year: number; month: number; day: number } | null {
  if (typeof ref === 'string') {
    const m = ref.match(/^(-?\d{4})-(\d{2})-(\d{2})/)
    if (m) {
      return {
        year: parseInt(m[1], 10),
        month: parseInt(m[2], 10),
        day: parseInt(m[3], 10),
      }
    }
    const parsed = new Date(ref)
    if (!Number.isNaN(parsed.getTime())) {
      return {
        year: parsed.getUTCFullYear(),
        month: parsed.getUTCMonth() + 1,
        day: parsed.getUTCDate(),
      }
    }
    return null
  }
  if (ref instanceof Date && !Number.isNaN(ref.getTime())) {
    return {
      year: ref.getFullYear(),
      month: ref.getMonth() + 1,
      day: ref.getDate(),
    }
  }
  return null
}

export function computeAnnualProfection(
  birth: ContextCardBirth,
  refDateOrIso: Date | string,
  houses: ContextCardHouse[],
  planets: ContextCardPlacement[]
): ContextCardProfection | undefined {
  const b = parseYearMonthDay(birth)
  const r = parseRefYearMonthDay(refDateOrIso)
  if (!b || !r) return undefined

  const beforeBirthday = r.month < b.month || (r.month === b.month && r.day < b.day)
  const age = r.year - b.year - (beforeBirthday ? 1 : 0)
  if (age < 0) return undefined

  const house = (age % 12) + 1
  const houseEntry = houses.find(h => h.house === house)
  const risingIdx = SIGN_ORDER.indexOf(normalizeSign(birth.bigThree?.rising || 'Aries'))
  const sign = houseEntry
    ? normalizeSign(houseEntry.sign)
    : SIGN_ORDER[((risingIdx < 0 ? 0 : risingIdx) + house - 1) % 12]

  const timeLord = TRADITIONAL_RULER[sign] || 'Sun'
  const lordPlacement = planets.find(p => p.body === timeLord)
  const timeLordPlacement = lordPlacement
    ? `Natal ${normalizeSign(lordPlacement.sign)}, ${ordinal(lordPlacement.house)} House${lordPlacement.retro ? ' (Rx)' : ''}`
    : 'Natal placement unavailable'

  return {
    age,
    house,
    sign,
    timeLord,
    timeLordPlacement,
    summary: `Age ${age} → **${ordinal(house)} House (${sign})** · **Time Lord: ${timeLord}** (${timeLordPlacement})`,
  }
}
