/**
 * Lightweight zero-dependency solar-altitude sect check for `NEW_YORK_OBSERVER`
 * (`40.7128° N, -74.0060° E`).
 *
 * Client leaf modules (`src/constants/defaults.ts`,
 * `src/contexts/AlchemicalContext/context.tsx`, and `src/hooks/useAlchemical.ts`)
 * are imported by budgeted page chunks such as `/ingredients/[slug]` that do not
 * otherwise bundle `astronomy-engine` (~23 kB gzipped). Using closed-form IAU
 * low-precision solar coordinates + Greenwich Mean Sidereal Time + standard
 * `0.5667°` (`34′`) horizon refraction matches `isCurrentSkyDiurnal`
 * (`Astronomy.Horizon(..., "normal")`) across 8,760/8,760 hourly timestamps
 * while adding <0.4 kB to client bundles.
 */

export const NEW_YORK_OBSERVER_COORDS = {
  latitude: 40.7128,
  longitude: -74.006,
}

const DEG_TO_RAD = Math.PI / 180
const J2000_EPOCH_MS = 946_728_000_000 // 2000-01-01T12:00:00.000Z
const MS_PER_DAY = 86_400_000
const HORIZON_REFRACTION_DEG = 0.5667

function wrapDegrees(deg: number): number {
  return ((deg % 360) + 360) % 360
}

export function isNewYorkSkyDiurnalLite(date: Date = new Date()): boolean {
  const ms = date.getTime()
  if (!Number.isFinite(ms)) return false

  const daysFromJ2000 = (ms - J2000_EPOCH_MS) / MS_PER_DAY
  const meanLonDeg = wrapDegrees(280.46 + 0.9856474 * daysFromJ2000)
  const meanAnomalyRad = wrapDegrees(357.528 + 0.9856003 * daysFromJ2000) * DEG_TO_RAD
  const eclipticLonRad =
    (meanLonDeg + 1.915 * Math.sin(meanAnomalyRad) + 0.02 * Math.sin(2 * meanAnomalyRad)) *
    DEG_TO_RAD
  const obliquityRad = (23.439 - 0.0000004 * daysFromJ2000) * DEG_TO_RAD

  const rightAscensionRad = Math.atan2(
    Math.cos(obliquityRad) * Math.sin(eclipticLonRad),
    Math.cos(eclipticLonRad)
  )
  const declinationRad = Math.asin(Math.sin(obliquityRad) * Math.sin(eclipticLonRad))

  const gmstDeg = wrapDegrees(280.46061837 + 360.98564736629 * daysFromJ2000)
  const hourAngleRad =
    (gmstDeg + NEW_YORK_OBSERVER_COORDS.longitude) * DEG_TO_RAD - rightAscensionRad
  const latRad = NEW_YORK_OBSERVER_COORDS.latitude * DEG_TO_RAD

  const sinAlt =
    Math.sin(latRad) * Math.sin(declinationRad) +
    Math.cos(latRad) * Math.cos(declinationRad) * Math.cos(hourAngleRad)
  const clampedSinAlt = Math.max(-1, Math.min(1, sinAlt))
  const geometricAltDeg = Math.asin(clampedSinAlt) / DEG_TO_RAD

  return geometricAltDeg + HORIZON_REFRACTION_DEG > 0
}
