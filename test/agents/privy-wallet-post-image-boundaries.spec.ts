import { NextRequest } from 'next/server'
import { Prisma } from '@prisma/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  findUser: vi.fn(),
  updateUser: vi.fn(),
  verifyToken: vi.fn(),
  getWallet: vi.fn(),
  getAccount: vi.fn(),
  transfer: vi.fn(),
  isConfigured: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }))
vi.mock('@/lib/db', () => ({
  prisma: {
    users: {
      findUnique: mocks.findUser,
      update: mocks.updateUser,
    },
  },
}))
vi.mock('@/lib/privy/server', () => ({
  verifyPrivyToken: mocks.verifyToken,
  getPrivyWallet: mocks.getWallet,
  maskDid: () => 'did:privy:••••masked',
}))
vi.mock('@/lib/agentkit', () => ({ isCdpConfigured: mocks.isConfigured }))
vi.mock('@/lib/agentkit/cdp', () => ({
  getCdpAccount: mocks.getAccount,
  isCdpConfigured: mocks.isConfigured,
  CDP_NETWORK_ID: 'base-sepolia',
}))

import { POST as linkPrivy } from '@/app/api/account/privy/route'
import { POST as walletTransfer } from '@/app/api/agents/[slug]/wallet/transfer/route'
import { POST as generatePost } from '@/app/api/agents/post-image/route'

const SECRET = 'test-internal-secret'
const recipient = '0x0000000000000000000000000000000000000001'
const agentWallet = '0x0000000000000000000000000000000000000002'
const req = (body: unknown, headers: Record<string, string> = {}, malformed = false) =>
  new NextRequest('http://localhost/api/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: malformed ? '{' : JSON.stringify(body),
  })
const internal = { 'x-internal-secret': SECRET }
const context = (slug = 'ares') => ({ params: Promise.resolve({ slug }) })
const renderBirth = {
  year: -469,
  month: 5,
  date: 20,
  hour: 12,
  minute: 0,
  latitude: 0,
  longitude: 0,
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('INTERNAL_API_SECRET', SECRET)
  vi.stubEnv('ALCHM_KITCHEN_SYNC_SECRET', '')
  vi.stubEnv('ALCHM_RENDER_BACKEND_URL', 'https://render.test')
  mocks.auth.mockResolvedValue({ user: { id: 'owner' } })
  mocks.findUser.mockResolvedValue(null)
  mocks.verifyToken.mockResolvedValue({ did: 'did:privy:verified' })
  mocks.getWallet.mockResolvedValue(agentWallet)
  mocks.updateUser.mockResolvedValue({})
  mocks.isConfigured.mockReturnValue(true)
  mocks.getAccount.mockResolvedValue({ address: agentWallet, transfer: mocks.transfer })
  mocks.transfer.mockResolvedValue({ transactionHash: 'test-hash' })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('Privy account link request boundary', () => {
  it.each([
    null,
    [],
    { accessToken: 1 },
    { accessToken: '' },
    { accessToken: ' ' },
    { accessToken: 'a b' },
  ])('rejects malformed credentials before verification or DB calls: %j', async body => {
    expect((await linkPrivy(req(body))).status).toBe(400)
    expect(mocks.verifyToken).not.toHaveBeenCalled()
    expect(mocks.findUser).not.toHaveBeenCalled()
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })
  it('authenticates before parsing the request', async () => {
    mocks.auth.mockResolvedValue(null)
    expect((await linkPrivy(req(null, {}, true))).status).toBe(401)
    expect(mocks.verifyToken).not.toHaveBeenCalled()
  })
  it('stores only the verified identity and server wallet', async () => {
    const response = await linkPrivy(
      req({ accessToken: 'signed-token', did: 'forged', walletAddress: 'forged' })
    )
    expect(response.status).toBe(200)
    expect(mocks.verifyToken).toHaveBeenCalledWith('signed-token')
    expect(mocks.getWallet).toHaveBeenCalledWith('did:privy:verified')
    expect(mocks.updateUser).toHaveBeenCalledWith({
      where: { id: 'owner' },
      data: { privyDid: 'did:privy:verified', walletAddress: agentWallet },
    })
    expect(await response.json()).toMatchObject({
      connected: true,
      did: 'did:privy:••••masked',
      walletAddress: agentWallet,
    })
  })
  it('rejects a DID already owned by another account', async () => {
    mocks.findUser.mockResolvedValue({ id: 'other' })
    expect((await linkPrivy(req({ accessToken: 'token' }))).status).toBe(409)
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })
  it('reports the competing link if the unique DID index catches it', async () => {
    mocks.updateUser.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
      })
    )
    expect((await linkPrivy(req({ accessToken: 'token' }))).status).toBe(409)
  })
})

describe('agent wallet transfer request boundary', () => {
  it.each([
    null,
    [],
    { to: recipient, amount: true },
    { to: recipient, amount: [1] },
    { to: recipient, amount: {} },
    { to: recipient, amount: null },
    { to: 'not-an-address', amount: 1 },
    { to: recipient, amount: 0 },
    { to: recipient, amount: -1 },
    { to: recipient, amount: '0' },
    { to: recipient, amount: '1e3' },
    { to: recipient, amount: '0x10' },
    { to: recipient, amount: 1, token: 'USDC' },
    { to: recipient, amount: 1, token: null },
    { to: recipient, amount: '0.0000001' },
    { to: recipient, amount: 0.0000001 },
    { to: recipient, amount: 1e-19, token: 'eth' },
    { to: recipient, amount: '9'.repeat(79) },
    { to: recipient, amount: Number.MAX_SAFE_INTEGER + 1 },
  ])('rejects invalid transfers before account lookup: %j', async body => {
    expect((await walletTransfer(req(body, internal), context())).status).toBe(400)
    expect(mocks.getAccount).not.toHaveBeenCalled()
    expect(mocks.transfer).not.toHaveBeenCalled()
  })
  it.each(['ares/other', 'ares--other', 'ares_other', '-ares', 'a'.repeat(59), ' '])(
    'rejects ambiguous CDP wallet identifiers %s',
    async slug => {
      expect(
        (await walletTransfer(req({ to: recipient, amount: 1 }, internal), context(slug))).status
      ).toBe(400)
      expect(mocks.getAccount).not.toHaveBeenCalled()
    }
  )
  it('does not move funds without the dedicated internal secret', async () => {
    expect((await walletTransfer(req({ to: recipient, amount: 1 }), context())).status).toBe(401)
    vi.stubEnv('INTERNAL_API_SECRET', '')
    expect(
      (await walletTransfer(req({ to: recipient, amount: 1 }, internal), context())).status
    ).toBe(503)
    expect(mocks.transfer).not.toHaveBeenCalled()
  })
  it.each([
    {
      amount: '1.5000000',
      token: undefined,
      base: 1500000n,
      canonical: '1.5',
      expectedToken: 'usdc',
    },
    {
      amount: '9007199254740993.000001',
      token: 'usdc',
      base: 9007199254740993000001n,
      canonical: '9007199254740993.000001',
      expectedToken: 'usdc',
    },
    {
      amount: 1e-18,
      token: 'eth',
      base: 1n,
      canonical: '0.000000000000000001',
      expectedToken: 'eth',
    },
  ])(
    'moves exactly $canonical $expectedToken without rounding',
    async ({ amount, token, base, canonical, expectedToken }) => {
      const response = await walletTransfer(
        req({ to: recipient, amount, token }, internal),
        context('marcus-aurelius')
      )
      expect(response.status).toBe(200)
      expect(mocks.getAccount).toHaveBeenCalledWith('marcus-aurelius')
      expect(mocks.transfer).toHaveBeenCalledWith({
        to: recipient,
        amount: base,
        token: expectedToken,
        network: 'base-sepolia',
      })
      expect(await response.json()).toMatchObject({
        to: recipient,
        amount: canonical,
        token: expectedToken,
      })
    }
  )
})

describe('post image request boundary', () => {
  it.each([
    null,
    [],
    { agentId: 5 },
    { agentId: ' ' },
    { agentId: 'ares', mode: 'unknown' },
    { agentId: 'ares', provider: 'unknown' },
    { agentId: 'ares', architecture: 'unknown' },
    { agentId: 'ares', width: '1024' },
    { agentId: 'ares', width: 0 },
    { agentId: 'ares', height: 2.5 },
    { agentId: 'ares', width: 4097 },
    { agentId: 'ares', prompt: [] },
    { agentId: 'ares', alchemyInfo: [] },
    { agentId: 'ares', mode: 'alchmize' },
    { agentId: 'ares', birthInfo: [] },
    { agentId: 'ares', birthInfo: { ...renderBirth, latitude: null } },
    { agentId: 'ares', birthInfo: { ...renderBirth, longitude: 181 } },
    { agentId: 'ares', birthInfo: { ...renderBirth, latitude: 1, lat: 2 } },
    { agentId: 'ares', birthInfo: { ...renderBirth, date: 31, month: 1 } },
    { agentId: 'ares', birthInfo: { ...renderBirth, date: 29, month: 1, year: 2025 } },
    { agentId: 'ares', birthInfo: { ...renderBirth, hour: 24 } },
    { agentId: 'ares', birthInfo: { ...renderBirth, day: 21 } },
  ])('rejects invalid render data before contacting the provider: %j', async body => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    expect((await generatePost(req(body, internal))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('authenticates before parsing and stops malformed JSON', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    expect((await generatePost(req(null, {}, true))).status).toBe(401)
    expect((await generatePost(req(null, internal, true))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('renders the actual BCE calendar date and zero coordinates, preserving nested alchemy JSON', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ image_URL: 'https://cdn.test/image.png' }))
    vi.stubGlobal('fetch', fetchMock)
    const alchemyInfo = { supplemental: { value: [false, null, 0] } }
    const response = await generatePost(
      req(
        {
          agentId: 'ares',
          birthInfo: renderBirth,
          alchemyInfo,
          mode: 'alchmize',
          width: 1024,
          height: 512,
        },
        internal
      )
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ success: true, mode: 'alchmize' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://render.test/alchmize-public')
    expect(JSON.parse(init.body)).toMatchObject({
      birth_info: renderBirth,
      alchemy_info: alchemyInfo,
      imaginizer_info: { width: 1024, height: 512, provider: 'Livepeer' },
    })
  })
  it('normalizes the legacy one-based day and coordinate aliases once', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ image_URL: 'https://cdn.test/image.png' }))
    vi.stubGlobal('fetch', fetchMock)
    const response = await generatePost(
      req(
        { agentId: 'ares', birthInfo: { year: 2000, month: 2, day: 29, lat: 0, lon: 0 } },
        internal
      )
    )
    expect(response.status).toBe(200)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://render.test/alchmize-public')
    expect(JSON.parse(init.body).birth_info).toMatchObject({
      year: 2000,
      month: 1,
      date: 29,
      latitude: 0,
      longitude: 0,
      hour: 12,
      minute: 0,
    })
  })
  it('permits prompt-only requests with omitted birth info and the default free provider', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ image_URL: 'https://cdn.test/image.png' }))
    vi.stubGlobal('fetch', fetchMock)
    const response = await generatePost(
      req({ agentId: 'ares', prompt: 'A reflective image', birthInfo: null }, internal)
    )
    expect(response.status).toBe(200)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://render.test/generate-image')
    expect(JSON.parse(init.body)).toMatchObject({
      prompt: 'A reflective image',
      provider: 'Livepeer',
    })
  })
})
