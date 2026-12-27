import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  findMany: vi.fn(),
  loadConfig: vi.fn(),
  fetch: vi.fn(),
}))
vi.mock('@/lib/admin-auth', () => ({
  requireAdmin: mocks.requireAdmin,
  adminErrorResponse: vi.fn(),
}))
vi.mock('@/lib/db', () => ({ prisma: { users: { findMany: mocks.findMany } } }))
vi.mock('@/lib/alchmSyncConfig', () => ({ loadAlchmSyncConfig: mocks.loadConfig }))
import { GET } from '@/app/api/admin/shared-users/route'

const users = [
  {
    id: 'a',
    email: 'Alice@example.com',
    name: 'Alice',
    role: 'user',
    createdAt: new Date(),
    lastLogin: null,
    alchmKitchenUserId: null,
  },
  {
    id: 'b',
    email: 'bob@example.com',
    name: 'Bob',
    role: 'user',
    createdAt: new Date(),
    lastLogin: null,
    alchmKitchenUserId: null,
  },
]
const request = () => new NextRequest('http://localhost/api/admin/shared-users')

describe('shared users response boundary', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('fetch', mocks.fetch)
    mocks.requireAdmin.mockResolvedValue({ ok: true })
    mocks.findMany.mockResolvedValue(users)
    mocks.loadConfig.mockReturnValue({ baseUrl: 'https://alchm.kitchen', secret: 'test-only' })
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    { success: false, sharedEmails: [] },
    { success: true },
    { success: 'true', sharedEmails: ['alice@example.com'] },
    { success: true, sharedEmails: ['alice@example.com', 3] },
    { success: true, sharedEmails: [''] },
    null,
  ])('marks malformed success responses degraded without partial results: %j', async body => {
    mocks.fetch.mockResolvedValue(Response.json(body))
    const response = await GET(request())
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      degraded: true,
      summary: { sharedUsersCount: 0, totalLocalUsers: 2 },
      users: [{ hasBothAccounts: false }, { hasBothAccounts: false }],
    })
  })

  it.each([new Response('not JSON'), Response.json({ error: 'Unavailable' }, { status: 503 })])(
    'degrades when the remote response cannot be read',
    async response => {
      mocks.fetch.mockResolvedValue(response)
      expect(await (await GET(request())).json()).toMatchObject({ degraded: true })
    }
  )

  it('matches case-insensitively and preserves genuine empty results', async () => {
    mocks.fetch.mockResolvedValueOnce(
      Response.json({ success: true, sharedEmails: ['ALICE@example.com'] })
    )
    expect(await (await GET(request())).json()).toMatchObject({
      degraded: false,
      summary: { totalLocalUsers: 2, sharedUsersCount: 1, onlyLocalUsersCount: 1 },
      users: [{ hasBothAccounts: true }, { hasBothAccounts: false }],
    })
    mocks.fetch.mockResolvedValueOnce(Response.json({ success: true, sharedEmails: [] }))
    expect(await (await GET(request())).json()).toMatchObject({
      degraded: false,
      summary: { sharedUsersCount: 0 },
    })
  })
})
