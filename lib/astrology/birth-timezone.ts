/**
 * Pure, isomorphic IANA timezone inference, local-to-UTC birth moment resolution,
 * and astronomical mean lunar node calculation.
 *
 * Zero Node-only (`node:*`) or database imports so both client preview forms
 * and server API routes/pages share identical timezone & node calculations.
 */

const ZODIAC_SIGNS = [
  'Aries',
  'Taurus',
  'Gemini',
  'Cancer',
  'Leo',
  'Virgo',
  'Libra',
  'Scorpio',
  'Sagittarius',
  'Capricorn',
  'Aquarius',
  'Pisces',
] as const

const FALLBACK_SUPPORTED_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Toronto',
  'America/Vancouver',
  'America/Mexico_City',
  'America/Bogota',
  'America/Lima',
  'America/Santiago',
  'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires',
  'Europe/London',
  'Europe/Dublin',
  'Europe/Lisbon',
  'Europe/Madrid',
  'Europe/Paris',
  'Europe/Amsterdam',
  'Europe/Berlin',
  'Europe/Zurich',
  'Europe/Rome',
  'Europe/Vienna',
  'Europe/Athens',
  'Europe/Istanbul',
  'Africa/Cairo',
  'Africa/Johannesburg',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Bangkok',
  'Asia/Singapore',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Australia/Sydney',
  'Australia/Melbourne',
  'Australia/Perth',
  'Pacific/Auckland',
]

const US_STATE_NAME_TO_CODE: Record<string, string> = {
  alabama: 'AL',
  alaska: 'AK',
  arizona: 'AZ',
  arkansas: 'AR',
  california: 'CA',
  colorado: 'CO',
  connecticut: 'CT',
  delaware: 'DE',
  'district of columbia': 'DC',
  florida: 'FL',
  georgia: 'GA',
  hawaii: 'HI',
  idaho: 'ID',
  illinois: 'IL',
  indiana: 'IN',
  iowa: 'IA',
  kansas: 'KS',
  kentucky: 'KY',
  louisiana: 'LA',
  maine: 'ME',
  maryland: 'MD',
  massachusetts: 'MA',
  michigan: 'MI',
  minnesota: 'MN',
  mississippi: 'MS',
  missouri: 'MO',
  montana: 'MT',
  nebraska: 'NE',
  nevada: 'NV',
  'new hampshire': 'NH',
  'new jersey': 'NJ',
  'new mexico': 'NM',
  'new york': 'NY',
  'north carolina': 'NC',
  'north dakota': 'ND',
  ohio: 'OH',
  oklahoma: 'OK',
  oregon: 'OR',
  pennsylvania: 'PA',
  'puerto rico': 'PR',
  'rhode island': 'RI',
  'south carolina': 'SC',
  'south dakota': 'SD',
  tennessee: 'TN',
  texas: 'TX',
  utah: 'UT',
  vermont: 'VT',
  virginia: 'VA',
  washington: 'WA',
  'west virginia': 'WV',
  wisconsin: 'WI',
  wyoming: 'WY',
}

const US_STATE_SIMPLE_TZ: Record<string, string> = {
  ME: 'America/New_York',
  NH: 'America/New_York',
  VT: 'America/New_York',
  MA: 'America/New_York',
  RI: 'America/New_York',
  CT: 'America/New_York',
  NY: 'America/New_York',
  NJ: 'America/New_York',
  PA: 'America/New_York',
  DE: 'America/New_York',
  MD: 'America/New_York',
  DC: 'America/New_York',
  VA: 'America/New_York',
  WV: 'America/New_York',
  NC: 'America/New_York',
  SC: 'America/New_York',
  GA: 'America/New_York',
  OH: 'America/New_York',
  MI: 'America/Detroit',
  PR: 'America/Puerto_Rico',
  AL: 'America/Chicago',
  AR: 'America/Chicago',
  IA: 'America/Chicago',
  IL: 'America/Chicago',
  LA: 'America/Chicago',
  MN: 'America/Chicago',
  MO: 'America/Chicago',
  MS: 'America/Chicago',
  OK: 'America/Chicago',
  WI: 'America/Chicago',
  CO: 'America/Denver',
  MT: 'America/Denver',
  NM: 'America/Denver',
  UT: 'America/Denver',
  WY: 'America/Denver',
  AZ: 'America/Phoenix',
  CA: 'America/Los_Angeles',
  NV: 'America/Los_Angeles',
  WA: 'America/Los_Angeles',
  AK: 'America/Anchorage',
  HI: 'Pacific/Honolulu',
}

const CANADA_PROVINCE_TZ: Record<string, string> = {
  ontario: 'America/Toronto',
  on: 'America/Toronto',
  quebec: 'America/Toronto',
  qc: 'America/Toronto',
  'british columbia': 'America/Vancouver',
  bc: 'America/Vancouver',
  alberta: 'America/Edmonton',
  ab: 'America/Edmonton',
  manitoba: 'America/Winnipeg',
  mb: 'America/Winnipeg',
  saskatchewan: 'America/Regina',
  sk: 'America/Regina',
  'nova scotia': 'America/Halifax',
  ns: 'America/Halifax',
  'new brunswick': 'America/Moncton',
  nb: 'America/Moncton',
  'prince edward island': 'America/Halifax',
  pe: 'America/Halifax',
  'newfoundland and labrador': 'America/St_Johns',
  nl: 'America/St_Johns',
}

const AUSTRALIA_STATE_TZ: Record<string, string> = {
  'new south wales': 'Australia/Sydney',
  nsw: 'Australia/Sydney',
  victoria: 'Australia/Melbourne',
  vic: 'Australia/Melbourne',
  'australian capital territory': 'Australia/Sydney',
  act: 'Australia/Sydney',
  tasmania: 'Australia/Hobart',
  tas: 'Australia/Hobart',
  queensland: 'Australia/Brisbane',
  qld: 'Australia/Brisbane',
  'south australia': 'Australia/Adelaide',
  sa: 'Australia/Adelaide',
  'northern territory': 'Australia/Darwin',
  nt: 'Australia/Darwin',
  'western australia': 'Australia/Perth',
  wa: 'Australia/Perth',
}

const COUNTRY_TZ: Record<string, string> = {
  'united kingdom': 'Europe/London',
  uk: 'Europe/London',
  england: 'Europe/London',
  scotland: 'Europe/London',
  wales: 'Europe/London',
  ireland: 'Europe/Dublin',
  france: 'Europe/Paris',
  germany: 'Europe/Berlin',
  deutschland: 'Europe/Berlin',
  spain: 'Europe/Madrid',
  españa: 'Europe/Madrid',
  portugal: 'Europe/Lisbon',
  italy: 'Europe/Rome',
  italia: 'Europe/Rome',
  netherlands: 'Europe/Amsterdam',
  belgium: 'Europe/Brussels',
  switzerland: 'Europe/Zurich',
  austria: 'Europe/Vienna',
  poland: 'Europe/Warsaw',
  sweden: 'Europe/Stockholm',
  norway: 'Europe/Oslo',
  denmark: 'Europe/Copenhagen',
  finland: 'Europe/Helsinki',
  greece: 'Europe/Athens',
  czechia: 'Europe/Prague',
  'czech republic': 'Europe/Prague',
  hungary: 'Europe/Budapest',
  romania: 'Europe/Bucharest',
  ukraine: 'Europe/Kyiv',
  turkey: 'Europe/Istanbul',
  türkiye: 'Europe/Istanbul',
  israel: 'Asia/Jerusalem',
  'united arab emirates': 'Asia/Dubai',
  uae: 'Asia/Dubai',
  'saudi arabia': 'Asia/Riyadh',
  egypt: 'Africa/Cairo',
  'south africa': 'Africa/Johannesburg',
  nigeria: 'Africa/Lagos',
  kenya: 'Africa/Nairobi',
  morocco: 'Africa/Casablanca',
  india: 'Asia/Kolkata',
  pakistan: 'Asia/Karachi',
  bangladesh: 'Asia/Dhaka',
  thailand: 'Asia/Bangkok',
  vietnam: 'Asia/Ho_Chi_Minh',
  singapore: 'Asia/Singapore',
  malaysia: 'Asia/Kuala_Lumpur',
  philippines: 'Asia/Manila',
  china: 'Asia/Shanghai',
  taiwan: 'Asia/Taipei',
  'hong kong': 'Asia/Hong_Kong',
  japan: 'Asia/Tokyo',
  'south korea': 'Asia/Seoul',
  'korea, republic of': 'Asia/Seoul',
  korea: 'Asia/Seoul',
  'new zealand': 'Pacific/Auckland',
  mexico: 'America/Mexico_City',
  méxico: 'America/Mexico_City',
  colombia: 'America/Bogota',
  peru: 'America/Lima',
  perú: 'America/Lima',
  chile: 'America/Santiago',
  argentina: 'America/Argentina/Buenos_Aires',
  brazil: 'America/Sao_Paulo',
  brasil: 'America/Sao_Paulo',
  venezuela: 'America/Caracas',
  cuba: 'America/Havana',
  jamaica: 'America/Jamaica',
  iceland: 'Atlantic/Reykjavik',
}

const CITY_TZ: Array<[string, string]> = [
  ['new york', 'America/New_York'],
  ['brooklyn', 'America/New_York'],
  ['manhattan', 'America/New_York'],
  ['boston', 'America/New_York'],
  ['philadelphia', 'America/New_York'],
  ['miami', 'America/New_York'],
  ['atlanta', 'America/New_York'],
  ['washington, d.c.', 'America/New_York'],
  ['chicago', 'America/Chicago'],
  ['houston', 'America/Chicago'],
  ['dallas', 'America/Chicago'],
  ['austin', 'America/Chicago'],
  ['new orleans', 'America/Chicago'],
  ['denver', 'America/Denver'],
  ['phoenix', 'America/Phoenix'],
  ['los angeles', 'America/Los_Angeles'],
  ['san francisco', 'America/Los_Angeles'],
  ['seattle', 'America/Los_Angeles'],
  ['portland', 'America/Los_Angeles'],
  ['honolulu', 'Pacific/Honolulu'],
  ['anchorage', 'America/Anchorage'],
  ['toronto', 'America/Toronto'],
  ['montreal', 'America/Toronto'],
  ['vancouver', 'America/Vancouver'],
  ['mexico city', 'America/Mexico_City'],
  ['london', 'Europe/London'],
  ['paris', 'Europe/Paris'],
  ['berlin', 'Europe/Berlin'],
  ['madrid', 'Europe/Madrid'],
  ['rome', 'Europe/Rome'],
  ['amsterdam', 'Europe/Amsterdam'],
  ['zurich', 'Europe/Zurich'],
  ['vienna', 'Europe/Vienna'],
  ['dublin', 'Europe/Dublin'],
  ['athens', 'Europe/Athens'],
  ['istanbul', 'Europe/Istanbul'],
  ['cairo', 'Africa/Cairo'],
  ['mumbai', 'Asia/Kolkata'],
  ['delhi', 'Asia/Kolkata'],
  ['bangalore', 'Asia/Kolkata'],
  ['bangkok', 'Asia/Bangkok'],
  ['singapore', 'Asia/Singapore'],
  ['tokyo', 'Asia/Tokyo'],
  ['seoul', 'Asia/Seoul'],
  ['beijing', 'Asia/Shanghai'],
  ['shanghai', 'Asia/Shanghai'],
  ['hong kong', 'Asia/Hong_Kong'],
  ['sydney', 'Australia/Sydney'],
  ['melbourne', 'Australia/Melbourne'],
  ['perth', 'Australia/Perth'],
  ['auckland', 'Pacific/Auckland'],
]

export function isValidIanaTimezone(tz: string | null | undefined): tz is string {
  if (!tz || typeof tz !== 'string') return false
  const trimmed = tz.trim()
  if (!trimmed) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed })
    return true
  } catch {
    return false
  }
}

function resolveUsStateTimezone(
  stateCode: string,
  latitude?: number | null,
  longitude?: number | null
): string | null {
  const simple = US_STATE_SIMPLE_TZ[stateCode]
  if (simple) return simple

  const lon = typeof longitude === 'number' && Number.isFinite(longitude) ? longitude : null
  const lat = typeof latitude === 'number' && Number.isFinite(latitude) ? latitude : null

  switch (stateCode) {
    case 'TX':
      return lon !== null && lon < -105 ? 'America/Denver' : 'America/Chicago'
    case 'FL':
      return lon !== null && lon < -85.2 ? 'America/Chicago' : 'America/New_York'
    case 'TN':
      return lon !== null && lon < -85.3 ? 'America/Chicago' : 'America/New_York'
    case 'KY':
      return lon !== null && lon < -85.9 ? 'America/Chicago' : 'America/New_York'
    case 'IN':
      if (lon !== null && lon < -86.9 && lat !== null && (lat > 41 || lat < 38.4)) {
        return 'America/Chicago'
      }
      return 'America/Indiana/Indianapolis'
    case 'OR':
      return lon !== null && lon > -118.2 ? 'America/Boise' : 'America/Los_Angeles'
    case 'ID':
      return lat !== null && lat > 45.4 ? 'America/Los_Angeles' : 'America/Boise'
    case 'ND':
    case 'SD':
    case 'KS':
      return lon !== null && lon < -101 ? 'America/Denver' : 'America/Chicago'
    case 'NE':
      return lon !== null && lon < -100.5 ? 'America/Denver' : 'America/Chicago'
    default:
      return null
  }
}

function extractUsStateCode(
  state: string | null | undefined,
  displayName: string | null | undefined,
  isUsContext: boolean
): string | null {
  if (state) {
    const cleaned = state.trim().toLowerCase()
    if (US_STATE_NAME_TO_CODE[cleaned]) return US_STATE_NAME_TO_CODE[cleaned]
    const upper = state.trim().toUpperCase()
    if (
      isUsContext &&
      (US_STATE_SIMPLE_TZ[upper] || /^(TX|FL|TN|KY|IN|OR|ID|ND|SD|NE|KS)$/.test(upper))
    ) {
      return upper
    }
  }

  if (displayName) {
    const tokens = displayName
      .split(',')
      .map(t => t.trim())
      .filter(Boolean)
    for (const token of tokens) {
      const lower = token.toLowerCase()
      if (US_STATE_NAME_TO_CODE[lower]) return US_STATE_NAME_TO_CODE[lower]
      const upper = token.toUpperCase()
      if (
        isUsContext &&
        (US_STATE_SIMPLE_TZ[upper] || /^(TX|FL|TN|KY|IN|OR|ID|ND|SD|NE|KS)$/.test(upper))
      ) {
        return upper
      }
    }
  }

  return null
}

function longitudeToFixedTimezone(longitude?: number | null): string {
  if (typeof longitude !== 'number' || !Number.isFinite(longitude)) return 'UTC'
  const offset = Math.max(-12, Math.min(14, Math.round(longitude / 15)))
  if (offset === 0) return 'UTC'
  // IANA Etc/GMT uses POSIX inverted signs: Etc/GMT+5 is UTC-5, Etc/GMT-5 is UTC+5.
  return offset > 0 ? `Etc/GMT-${offset}` : `Etc/GMT+${Math.abs(offset)}`
}

export function inferIanaTimezone(input: {
  latitude?: number | null
  longitude?: number | null
  country?: string | null
  state?: string | null
  city?: string | null
  displayName?: string | null
  timezone?: string | null
}): string {
  if (isValidIanaTimezone(input.timezone)) {
    return input.timezone.trim()
  }

  const combined = [input.city, input.state, input.country, input.displayName]
    .filter(Boolean)
    .join(', ')
    .toLowerCase()

  const isUsContext =
    /\b(united states|united states of america|usa|u\.s\.a\.|u\.s\.)\b/i.test(combined) ||
    /,\s*us\b/i.test(combined) ||
    (input.country
      ? /^(us|usa|united states|united states of america)$/i.test(input.country.trim())
      : false)

  const usStateCode = extractUsStateCode(input.state, input.displayName, isUsContext)
  if (usStateCode) {
    const usTz = resolveUsStateTimezone(usStateCode, input.latitude, input.longitude)
    if (usTz && isValidIanaTimezone(usTz)) return usTz
  }

  const stateLower = input.state?.trim().toLowerCase() || ''
  const countryLower = input.country?.trim().toLowerCase() || ''
  const isCanada = countryLower === 'canada' || /\bcanada\b/i.test(combined)
  if (isCanada && stateLower && CANADA_PROVINCE_TZ[stateLower]) {
    return CANADA_PROVINCE_TZ[stateLower]
  }
  const isAustralia = countryLower === 'australia' || /\baustralia\b/i.test(combined)
  if (isAustralia && stateLower && AUSTRALIA_STATE_TZ[stateLower]) {
    return AUSTRALIA_STATE_TZ[stateLower]
  }

  if (countryLower && COUNTRY_TZ[countryLower]) {
    return COUNTRY_TZ[countryLower]
  }

  // Check tokens from displayName right-to-left for country or state matches
  if (input.displayName) {
    const tokens = input.displayName
      .split(',')
      .map(t => t.trim().toLowerCase())
      .filter(Boolean)
    for (let i = tokens.length - 1; i >= 0; i -= 1) {
      const token = tokens[i]
      if (isCanada && CANADA_PROVINCE_TZ[token]) return CANADA_PROVINCE_TZ[token]
      if (isAustralia && AUSTRALIA_STATE_TZ[token]) return AUSTRALIA_STATE_TZ[token]
      if (COUNTRY_TZ[token]) return COUNTRY_TZ[token]
    }
  }

  for (const [cityKey, tz] of CITY_TZ) {
    if (combined.includes(cityKey) && isValidIanaTimezone(tz)) {
      return tz
    }
  }

  return longitudeToFixedTimezone(input.longitude)
}

function resolveOffsetHoursForTimezone(
  timezone: string,
  longitude: number | null | undefined,
  referenceDate: Date
): number {
  try {
    const utcMs = Math.floor(referenceDate.getTime() / 1000) * 1000
    const aligned = new Date(utcMs)
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    const parts = dtf.formatToParts(aligned)
    const partNum = (type: string) => Number(parts.find(p => p.type === type)?.value ?? NaN)
    const year = partNum('year')
    const month = partNum('month')
    const day = partNum('day')
    const rawHour = partNum('hour')
    const hour = rawHour === 24 ? 0 : rawHour
    const minute = partNum('minute')
    const second = partNum('second')
    if ([year, month, day, hour, minute, second].every(Number.isFinite)) {
      const localAsUtc = new Date(0)
      localAsUtc.setUTCFullYear(year, month - 1, day)
      localAsUtc.setUTCHours(hour, minute, second, 0)
      return Number(((localAsUtc.getTime() - utcMs) / 3_600_000).toFixed(4))
    }
  } catch {
    // Fall back to longitude estimate below
  }

  if (typeof longitude === 'number' && Number.isFinite(longitude)) {
    return Math.round(longitude / 15)
  }
  return 0
}

export function formatUtcOffsetLabel(utcOffsetHours: number): string {
  const totalMinutes = Math.round(utcOffsetHours * 60)
  if (totalMinutes === 0) return 'UTC+0'
  const sign = totalMinutes > 0 ? '+' : '-'
  const absMinutes = Math.abs(totalMinutes)
  const hours = Math.floor(absMinutes / 60)
  const minutes = absMinutes % 60
  return minutes === 0
    ? `UTC${sign}${hours}`
    : `UTC${sign}${hours}:${String(minutes).padStart(2, '0')}`
}

export function formatUtcOffsetForBirthMoment(params: {
  year: number
  monthOneBased: number
  day: number
  hour: number
  minute: number
  latitude?: number
  longitude?: number
  timezone?: string | null
  locationName?: string | null
}): {
  timezone: string
  utcDate: Date
  utcOffsetHours: number
  offsetLabel: string
} {
  const timezone = inferIanaTimezone({
    latitude: params.latitude,
    longitude: params.longitude,
    displayName: params.locationName,
    timezone: params.timezone,
  })

  const localAsUtc = new Date(0)
  localAsUtc.setUTCFullYear(params.year, params.monthOneBased - 1, params.day)
  localAsUtc.setUTCHours(params.hour, params.minute, 0, 0)

  const firstOffset = resolveOffsetHoursForTimezone(timezone, params.longitude, localAsUtc)
  const firstUtc = new Date(localAsUtc.getTime() - firstOffset * 3_600_000)
  const utcOffsetHours = resolveOffsetHoursForTimezone(timezone, params.longitude, firstUtc)
  const utcDate = new Date(localAsUtc.getTime() - utcOffsetHours * 3_600_000)

  return {
    timezone,
    utcDate,
    utcOffsetHours,
    offsetLabel: formatUtcOffsetLabel(utcOffsetHours),
  }
}

export function getSupportedTimezones(): string[] {
  try {
    const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] }
    if (typeof intl.supportedValuesOf === 'function') {
      const list = intl.supportedValuesOf('timeZone')
      if (Array.isArray(list) && list.length > 0) {
        return list.includes('UTC') ? list : ['UTC', ...list]
      }
    }
  } catch {
    // Fallback list below
  }
  return FALLBACK_SUPPORTED_TIMEZONES
}

function norm360(deg: number): number {
  const m = ((deg % 360) + 360) % 360
  return m >= 360 ? 0 : m
}

function longitudeToSignDegree(longitude: number): {
  sign: string
  degree: number
  longitude: number
} {
  const lon = norm360(longitude)
  const idx = Math.floor(lon / 30) % 12
  return {
    sign: ZODIAC_SIGNS[idx],
    degree: Number((lon % 30).toFixed(2)),
    longitude: Number(lon.toFixed(4)),
  }
}

/**
 * Astronomical mean lunar ascending node (Meeus Ch. 47).
 */
export function computeMeanLunarNodes(utcDate: Date): {
  northNode: { sign: string; degree: number; longitude: number }
  southNode: { sign: string; degree: number; longitude: number }
} {
  const jd = utcDate.getTime() / 86_400_000 + 2_440_587.5
  const t = (jd - 2_451_545.0) / 36_525.0
  const omega = norm360(125.04452 - 1934.136261 * t + 0.0020708 * t * t + (t * t * t) / 450_000)
  return {
    northNode: longitudeToSignDegree(omega),
    southNode: longitudeToSignDegree(omega + 180),
  }
}
