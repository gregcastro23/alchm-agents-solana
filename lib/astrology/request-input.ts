import { z } from 'zod'

const ExtendedDateSchema = z
  .string()
  .regex(/^[+-]\d{6}-\d{2}-\d{2}$/)
  .refine(value => {
    const date = new Date(value)
    const year = Number(value.slice(0, 7))
    const month = Number(value.slice(8, 10))
    const day = Number(value.slice(11, 13))
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() + 1 === month &&
      date.getUTCDate() === day
    )
  })

export const ChartDateInputSchema = z.union([
  z.string().date(),
  ExtendedDateSchema,
  z
    .string()
    .datetime({ offset: true })
    .refine(value => Number.isFinite(Date.parse(value))),
])

// Chart forms use 24-hour values; older saved charts may store AM/PM.
export const ChartTimeInputSchema = z
  .union([
    z
      .string()
      .trim()
      .regex(/^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/),
    z
      .string()
      .trim()
      .regex(/^(?:0?[1-9]|1[0-2]):[0-5]\d\s*(?:am|pm)$/i),
  ])
  .transform(value => {
    const [clock, period] = value
      .replace(/(am|pm)$/i, ' $1')
      .trim()
      .split(/\s+/)
    const [rawHour, minute] = clock.split(':').map(Number)
    const hour = period ? (rawHour % 12) + (period.toLowerCase() === 'pm' ? 12 : 0) : rawHour
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  })

export const LatitudeInputSchema = z.number().finite().min(-90).max(90)
export const LongitudeInputSchema = z.number().finite().min(-180).max(180)
