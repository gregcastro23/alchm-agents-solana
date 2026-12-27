import { z } from 'zod'

const BalanceSchema = z.object({
  spirit: z.number().finite(),
  essence: z.number().finite(),
  matter: z.number().finite(),
  substance: z.number().finite(),
})
const SiteSchema = z.enum(['agents', 'kitchen'])
const AccountSchema = z
  .object({
    site: SiteSchema,
    label: z.string().min(1),
    homeUrl: z.enum(['https://agents.alchm.kitchen', 'https://alchm.kitchen']),
    balances: BalanceSchema,
    canClaimDaily: z.boolean(),
    streak: z.number().int().nonnegative(),
    lastDailyClaimAt: z.string().datetime({ offset: true }).nullable(),
    status: z.enum(['linked', 'local-dev']),
  })
  .refine(
    account =>
      account.homeUrl ===
      (account.site === 'agents' ? 'https://agents.alchm.kitchen' : 'https://alchm.kitchen')
  )

export const DesktopYieldSessionSchema = z
  .object({
    mode: z.enum(['authenticated', 'local-dev']),
    userId: z.string().min(1),
    apiKey: z.string().nullable(),
    balances: BalanceSchema,
    accounts: z
      .array(AccountSchema)
      .length(2)
      .refine(accounts => new Set(accounts.map(account => account.site)).size === accounts.length),
  })
  .refine(session =>
    session.accounts.every(account =>
      session.mode === 'authenticated'
        ? account.status === 'linked'
        : account.status === 'local-dev' && !account.canClaimDaily
    )
  )

const DistributionAmount = z.number().finite().nonnegative()
const DailyYieldDistributionSchema = z.union([
  BalanceSchema.extend({
    spirit: DistributionAmount,
    essence: DistributionAmount,
    matter: DistributionAmount,
    substance: DistributionAmount,
  }),
  z
    .object({
      Spirit: DistributionAmount,
      Essence: DistributionAmount,
      Matter: DistributionAmount,
      Substance: DistributionAmount,
    })
    .transform(({ Spirit, Essence, Matter, Substance }) => ({
      spirit: Spirit,
      essence: Essence,
      matter: Matter,
      substance: Substance,
    })),
])
export const YieldClaimResponseSchema = z.object({
  success: z.literal(true),
  site: SiteSchema,
  distribution: DailyYieldDistributionSchema,
})

export const DesktopLinkResponseSchema = z.object({
  success: z.literal(true),
  deepLink: z.string().refine(value => {
    try {
      const url = new URL(value)
      return (
        url.protocol === 'alchm:' &&
        url.hostname === 'link-account' &&
        !url.username &&
        !url.password &&
        !url.port &&
        !url.pathname &&
        !url.hash &&
        ['userId', 'apiKey', 'displayName', 'expiresAt', 'sig'].every(key =>
          Boolean(url.searchParams.get(key))
        ) &&
        url.searchParams.has('email')
      )
    } catch {
      return false
    }
  }),
})
export const YieldErrorResponseSchema = z.object({ error: z.string().min(1) })

export type DesktopYieldSession = z.infer<typeof DesktopYieldSessionSchema>
export type DesktopYieldAccount = z.infer<typeof AccountSchema>
export type DesktopYieldSite = z.infer<typeof SiteSchema>
