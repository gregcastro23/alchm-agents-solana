import { z } from 'zod'

const Nonempty = z.string().trim().min(1)
const Bytes = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const Percentage = z.number().finite().min(0).max(100)
const InferenceProfileSchema = z.enum([
  'balanced',
  'fire-meltdown',
  'water-freeze',
  'earth-tectonic-root',
  'air-vacuum',
])
export const HardwareTelemetrySchema = z.object({
  online: z.boolean(),
  activeModel: z.string().nullable(),
  activeProfile: z.object({
    name: InferenceProfileSchema,
    label: Nonempty,
    element: Nonempty,
    contextPolicy: z.string(),
    threads: z.number().int().nonnegative(),
    contextSize: z.number().int().nonnegative(),
  }),
  llamaHot: z.boolean(),
  cpu: z.object({
    percent: Percentage.nullable(),
    logicalThreads: z.number().int().nonnegative(),
    loadAverage: z.array(z.number().finite().nonnegative()),
  }),
  memory: z.object({
    totalBytes: Bytes,
    usedBytes: Bytes,
    freeBytes: Bytes,
    usedPercent: Percentage,
  }),
  gpu: z
    .object({
      utilizationPercent: Percentage.nullable(),
      rendererPercent: Percentage.nullable(),
      vramUsedBytes: Bytes.nullable(),
      vramAllocatedBytes: Bytes.nullable(),
    })
    .nullable(),
  timestamp: z.string().datetime({ offset: true }),
})

const OfficialDownload = z.string().refine(value => {
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      url.hostname === 'huggingface.co' &&
      !url.username &&
      !url.password &&
      !url.port
    )
  } catch {
    return false
  }
})
export const DesktopModelCatalogSchema = z.array(
  z.object({
    id: Nonempty,
    tier: z.enum(['base', 'premium']),
    label: Nonempty,
    filename: Nonempty,
    sha256: z.string().regex(/^[a-fA-F0-9]{64}$/),
    size: Bytes.positive(),
    url: OfficialDownload,
    source: Nonempty,
  })
)
export const DesktopModelCheckSchema = z.array(
  z.object({
    id: Nonempty,
    present: z.boolean(),
    verified: z.boolean(),
    size: Bytes,
  })
)

export async function readDesktopResponse<T>(
  response: Response,
  schema: z.ZodType<T>,
  label: string
): Promise<T> {
  if (!response.ok) throw new Error(`${label} ${response.status}`)
  const body: unknown = await response.json().catch(() => null)
  const parsed = schema.safeParse(body)
  if (!parsed.success) throw new Error(`Invalid ${label} response`)
  return parsed.data
}

export type InferenceProfileName = z.infer<typeof InferenceProfileSchema>
export type HardwareTelemetry = z.infer<typeof HardwareTelemetrySchema>
