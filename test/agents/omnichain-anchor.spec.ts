// @vitest-environment node
import { createHash } from 'node:crypto'
import { PublicKey } from '@solana/web3.js'
import { NextRequest } from 'next/server'
import { encodeAbiParameters, encodeEventTopics, type Address, type Hex } from 'viem'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ERC8004_ADDRESSES, IDENTITY_REGISTRY_ABI, prepareRegisterAgentTx } from '@/lib/erc8004'
import { dbAgentToCraftedAgent } from '@/lib/historical-agents-db'
import {
  buildPrivacySafeAgentRegistration,
  mergeOmnichainReceipts,
} from '@/lib/philosophers-stone/omnichain-anchor'
import { buildSolanaAgentMetadata, solanaAgentIdBytes } from '@/lib/solana/agent-metadata'
import { FORGE_INPUT, OWNER_FREE_TEXT, forgeVessel } from './support/forge'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.doUnmock('@/lib/agents/forged-privacy.server')
  vi.doUnmock('@/lib/agents/resolve-any-agent')
  vi.doUnmock('@/lib/philosophers-stone/omnichain-anchor')
  vi.doUnmock('@/lib/db')
  vi.doUnmock('@/lib/erc8004/register-client')
  vi.doUnmock('@/lib/jepa/onchain-sync')
  vi.doUnmock('@/lib/namestone')
  vi.doUnmock('@/lib/walrus/persona-snapshot')
  vi.doUnmock('@alchemy/wallet-apis')
  vi.doUnmock('viem')
  vi.doUnmock('@solana/web3.js')
  vi.resetModules()
})

describe('ERC-8004 multi-chain registration preparation', () => {
  it.each([
    ['arcTestnet', 5042002, ERC8004_ADDRESSES.arcTestnet.identity],
    ['baseSepolia', 84532, ERC8004_ADDRESSES.baseSepolia.identity],
    ['base', 8453, ERC8004_ADDRESSES.base.identity],
    ['testnet', 11155111, ERC8004_ADDRESSES.testnet.identity],
    ['mainnet', 1, ERC8004_ADDRESSES.mainnet.identity],
  ] as const)(
    'prepares register(agentURI) calldata for %s (chain %i)',
    (network, expectedChainId, expectedRegistry) => {
      const prepared = prepareRegisterAgentTx({
        network,
        agent: {
          name: 'Verdant Wren',
          description: 'Verdant Wren — Garden alchemy (Cancer Sun)',
          a2aCardUrl: 'https://alchm.example/a2a/wren/.well-known/agent-card.json',
          webUrl: 'https://alchm.example/agent/wren',
          x402Support: true,
        },
      })

      expect(prepared.chainId).toBe(expectedChainId)
      expect(prepared.registry).toBe(expectedRegistry)
      expect(prepared.data.startsWith('0x')).toBe(true)
      expect(prepared.agentURI.startsWith('data:application/json;base64,')).toBe(true)
    }
  )
})

describe('Omnichain anchor privacy guarantees', () => {
  it('omits private birth data, coordinates, degrees, and owner text from ERC-8004 URI and unencrypted Walrus snapshots', async () => {
    const vessel = await forgeVessel({ creatorId: 'creator-privacy-1' })
    const crafted = dbAgentToCraftedAgent(vessel.row as any)

    const reg = buildPrivacySafeAgentRegistration({
      agent: crafted,
      originUrl: 'https://agents.alchm.kitchen',
      ensName: 'verdant-wren.alchmagents.eth',
      personaCommitmentHex: '0x' + 'ab'.repeat(32),
      solanaPersonaPda: '11111111111111111111111111111111',
    })

    const regJson = JSON.stringify(reg)
    expect(reg.name).toBe('Verdant Wren')
    expect(reg.x402Support).toBe(true)
    expect(regJson).toContain('Cancer Sun')
    expect(regJson).not.toContain('1987')
    expect(regJson).not.toContain(String(FORGE_INPUT.birthInfo.latitude))
    expect(regJson).not.toContain(String(FORGE_INPUT.birthInfo.longitude))
    for (const secret of Object.values(OWNER_FREE_TEXT)) {
      expect(regJson).not.toContain(secret)
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          newlyCreated: { blobObject: { blobId: 'walrus-blob-test-123' } },
        })
      )
    )
    const { snapshotCraftedAgentToWalrus } = await import('@/lib/walrus/persona-snapshot')
    const snap = await snapshotCraftedAgentToWalrus(crafted, { isRestrictedVessel: true })
    expect(snap.memory.blobId).toBe('walrus-blob-test-123')
    expect(snap.snapshot.personaBlock).toContain('Verdant Wren')
    expect(snap.snapshot.personaBlock).not.toContain('1987')
    expect(snap.snapshot.personaBlock).not.toContain(String(FORGE_INPUT.birthInfo.latitude))
    for (const secret of Object.values(OWNER_FREE_TEXT)) {
      expect(snap.snapshot.personaBlock).not.toContain(secret)
    }
    vi.unstubAllGlobals()
  })
})

describe('POST /api/agents/[slug]/anchor-onchain authorization & modes', () => {
  function setupRouteMocks(viewer: {
    userId: string | null
    isAdmin: boolean
    creatorAgentIds: Set<string>
  }) {
    vi.resetModules()
    const executeMock = vi.fn().mockResolvedValue({
      agentId: 'agent-forged-1',
      anchoredAt: '2026-12-11T00:00:00.000Z',
      commitments: {
        agentIdHex: '0x' + '11'.repeat(32),
        targetPersonaHashHex: '0x' + '22'.repeat(32),
        epochHashHex: '0x' + '33'.repeat(32),
      },
      solana: {
        status: 'skipped',
        cluster: 'devnet',
        programId: '5QheuqaicKvPPRFEoEXwaE5xaFp7gauvJCfsjpQv8WzD',
        personaPda: 'Pda1111111111111111111111111111111111111111',
        reason: 'SOLANA_AGENT_PAYER_KEY is unconfigured',
      },
    })
    vi.doMock('@/lib/agents/forged-privacy.server', () => ({
      resolveForgedViewer: vi.fn().mockResolvedValue({
        ...viewer,
        degraded: false,
      }),
    }))
    vi.doMock('@/lib/agents/resolve-any-agent', () => ({
      resolveAnyAgentRecord: vi.fn().mockResolvedValue({
        origin: 'database',
        row: {
          agentId: 'agent-forged-1',
          historicalEra: 'user_created',
          craftedBy: 'philosopher-stone-user',
        },
        agent: {
          id: 'agent-forged-1',
          name: 'Ada',
          title: 'Crafted Vessel',
          consciousness: { dominantElement: 'Air', monicaConstant: 1.5 },
        },
      }),
    }))
    vi.doMock('@/lib/philosophers-stone/omnichain-anchor', () => ({
      MAINNET_EVM_NETWORKS: new Set(['mainnet', 'base']),
      executeOmnichainAnchor: executeMock,
      readPersistedOnchainReceipt: vi.fn().mockResolvedValue(null),
    }))
    return executeMock
  }

  it('rejects anonymous callers with 401 and non-creator strangers with 403', async () => {
    setupRouteMocks({ userId: null, isAdmin: false, creatorAgentIds: new Set() })
    let mod = await import('@/app/api/agents/[slug]/anchor-onchain/route')
    const anonRes = await mod.POST(
      new NextRequest('http://localhost/api/agents/agent-forged-1/anchor-onchain', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'relay' }),
      }),
      { params: Promise.resolve({ slug: 'agent-forged-1' }) }
    )
    expect(anonRes.status).toBe(401)

    setupRouteMocks({
      userId: 'stranger-1',
      isAdmin: false,
      creatorAgentIds: new Set(['agent-other']),
    })
    mod = await import('@/app/api/agents/[slug]/anchor-onchain/route')
    const strangerRes = await mod.POST(
      new NextRequest('http://localhost/api/agents/agent-forged-1/anchor-onchain', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'relay' }),
      }),
      { params: Promise.resolve({ slug: 'agent-forged-1' }) }
    )
    expect(strangerRes.status).toBe(403)
  })

  it('allows the vessel creator to invoke relay and prepare_wallet modes', async () => {
    const executeMock = setupRouteMocks({
      userId: 'creator-1',
      isAdmin: false,
      creatorAgentIds: new Set(['agent-forged-1']),
    })
    const mod = await import('@/app/api/agents/[slug]/anchor-onchain/route')

    const relayRes = await mod.POST(
      new NextRequest('http://localhost/api/agents/agent-forged-1/anchor-onchain', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'relay',
          evmNetwork: 'baseSepolia',
          targets: ['solana', 'evm'],
        }),
      }),
      { params: Promise.resolve({ slug: 'agent-forged-1' }) }
    )
    expect(relayRes.status).toBe(200)
    expect(executeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'relay',
        evmNetwork: 'baseSepolia',
        targets: ['solana', 'evm'],
        isRestrictedVessel: true,
      })
    )

    const prepRes = await mod.POST(
      new NextRequest('http://localhost/api/agents/agent-forged-1/anchor-onchain', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'prepare_wallet', evmNetwork: 'arcTestnet' }),
      }),
      { params: Promise.resolve({ slug: 'agent-forged-1' }) }
    )
    expect(prepRes.status).toBe(200)
    expect(executeMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        mode: 'prepare_wallet',
        evmNetwork: 'arcTestnet',
      })
    )
  })

  it('rejects empty confirm_wallet requests with 400, blocks mainnet relay with 403, and enforces rate limits with 429', async () => {
    setupRouteMocks({
      userId: 'creator-guard-1',
      isAdmin: false,
      creatorAgentIds: new Set(['agent-forged-1']),
    })
    let mod = await import('@/app/api/agents/[slug]/anchor-onchain/route')

    const emptyConfirm = await mod.POST(
      new NextRequest('http://localhost/api/agents/agent-forged-1/anchor-onchain', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'confirm_wallet' }),
      }),
      { params: Promise.resolve({ slug: 'agent-forged-1' }) }
    )
    expect(emptyConfirm.status).toBe(400)

    const nonAdminMainnet = await mod.POST(
      new NextRequest('http://localhost/api/agents/agent-forged-1/anchor-onchain', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'relay', evmNetwork: 'base', targets: ['evm'] }),
      }),
      { params: Promise.resolve({ slug: 'agent-forged-1' }) }
    )
    expect(nonAdminMainnet.status).toBe(403)

    // Admin without ALLOW_MAINNET_ANCHOR_RELAY=true is also blocked on mainnet relay
    vi.stubEnv('ALLOW_MAINNET_ANCHOR_RELAY', 'false')
    setupRouteMocks({
      userId: 'admin-guard-1',
      isAdmin: true,
      creatorAgentIds: new Set(['agent-forged-1']),
    })
    mod = await import('@/app/api/agents/[slug]/anchor-onchain/route')
    const adminUnflagged = await mod.POST(
      new NextRequest('http://localhost/api/agents/agent-forged-1/anchor-onchain', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'relay', evmNetwork: 'mainnet', targets: ['evm'] }),
      }),
      { params: Promise.resolve({ slug: 'agent-forged-1' }) }
    )
    expect(adminUnflagged.status).toBe(403)

    // Rate limit: 5 relay calls per hour per user, 6th returns 429
    const uniqueUser = `rate-limit-user-${Date.now()}`
    setupRouteMocks({
      userId: uniqueUser,
      isAdmin: false,
      creatorAgentIds: new Set(['agent-forged-1']),
    })
    mod = await import('@/app/api/agents/[slug]/anchor-onchain/route')
    for (let i = 0; i < 5; i += 1) {
      const okRes = await mod.POST(
        new NextRequest('http://localhost/api/agents/agent-forged-1/anchor-onchain', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ mode: 'relay', evmNetwork: 'arcTestnet', targets: ['solana'] }),
        }),
        { params: Promise.resolve({ slug: 'agent-forged-1' }) }
      )
      expect(okRes.status).toBe(200)
    }
    const throttledRes = await mod.POST(
      new NextRequest('http://localhost/api/agents/agent-forged-1/anchor-onchain', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'relay', evmNetwork: 'arcTestnet', targets: ['solana'] }),
      }),
      { params: Promise.resolve({ slug: 'agent-forged-1' }) }
    )
    expect(throttledRes.status).toBe(429)
    expect(throttledRes.headers.get('Retry-After')).toBeTruthy()
  })
})

describe('Omnichain anchor security: confirm_wallet anti-spoofing, idempotency, partial-failure, Walrus fail-closed', () => {
  function encodeRegisteredLog(args: {
    registry: Address
    agentId: bigint
    agentURI: string
    owner: Address
  }) {
    const registeredAbi = IDENTITY_REGISTRY_ABI.find(
      item => item.type === 'event' && item.name === 'Registered'
    )!
    const topics = encodeEventTopics({
      abi: [registeredAbi],
      eventName: 'Registered',
      args: {
        agentId: args.agentId,
        owner: args.owner,
      },
    }) as [Hex, ...Hex[]]
    const data = encodeAbiParameters([{ name: 'agentURI', type: 'string' }], [args.agentURI])
    return { address: args.registry, topics, data }
  }

  function buildValidPersonaCommitmentData(args: {
    agentId: string
    targetPersonaHashHex: Hex
    epochHashHex: Hex
    writer: PublicKey
  }): Buffer {
    const disc = createHash('sha256').update('account:PersonaCommitment').digest().subarray(0, 8)
    const buf = Buffer.alloc(154)
    disc.copy(buf, 0)
    buf.writeUInt8(1, 8)
    Buffer.from(solanaAgentIdBytes(args.agentId)).copy(buf, 9)
    Buffer.from(args.targetPersonaHashHex.slice(2), 'hex').copy(buf, 41)
    Buffer.from(args.epochHashHex.slice(2), 'hex').copy(buf, 73)
    buf.writeBigUInt64LE(1n, 105)
    args.writer.toBuffer().copy(buf, 113)
    buf.writeBigUInt64LE(123456n, 145)
    buf.writeUInt8(254, 153)
    return buf
  }

  it('rejects spoofed EVM & Solana proofs on confirm_wallet and accepts valid cryptographic proofs', async () => {
    const vessel = await forgeVessel({ creatorId: 'creator-verify-1' })
    const crafted = dbAgentToCraftedAgent(vessel.row as any)
    const solMeta = buildSolanaAgentMetadata(crafted.id)
    const walletAddr = '0x1111111111111111111111111111111111111111' as Address
    const wrongWallet = '0x2222222222222222222222222222222222222222' as Address
    const registry = ERC8004_ADDRESSES.arcTestnet.identity
    const solWriter = new PublicKey('AhNRjjyhJ4dR6ZSvWyJNSpbJFbFnxhkRdUNMY31fJ3S5')

    vi.resetModules()
    const { executeOmnichainAnchor: unmockedExec } =
      await import('@/lib/philosophers-stone/omnichain-anchor')
    const prep = await unmockedExec({
      agent: crafted,
      isRestrictedVessel: true,
      mode: 'prepare_wallet',
      evmNetwork: 'arcTestnet',
      originUrl: 'https://alchm.example',
    })
    const { WalletPreparationReceiptSchema, validateWalletPreparation } =
      await import('@/lib/philosophers-stone/seal-response-contract')
    await expect(
      validateWalletPreparation(
        WalletPreparationReceiptSchema.parse(prep),
        crafted.id,
        'arcTestnet',
        ['solana', 'evm', 'walrus', 'ens']
      )
    ).resolves.toBeUndefined()
    const expectedUri = prep.prepared!.evm!.agentURI
    const commitments = prep.commitments

    let mockReceipt: any
    let mockSolTx: any
    let mockPdaInfo: any

    vi.resetModules()
    vi.doMock('@/lib/db', () => ({
      prisma: {
        historical_agents: { findUnique: vi.fn().mockResolvedValue(null), update: vi.fn() },
        created_agents: { findMany: vi.fn().mockResolvedValue([]), update: vi.fn() },
      },
    }))
    vi.doMock('viem', async importOriginal => {
      const actual = await importOriginal<typeof import('viem')>()
      return {
        ...actual,
        createPublicClient: vi.fn(() => ({
          waitForTransactionReceipt: vi.fn(async () => mockReceipt),
        })),
      }
    })
    vi.doMock('@solana/web3.js', async importOriginal => {
      const actual = await importOriginal<typeof import('@solana/web3.js')>()
      class MockConnection {
        async getTransaction() {
          return mockSolTx
        }
        async getAccountInfo() {
          return mockPdaInfo
        }
      }
      return {
        ...actual,
        Connection: MockConnection,
      }
    })

    const { executeOmnichainAnchor } = await import('@/lib/philosophers-stone/omnichain-anchor')

    const validLog = encodeRegisteredLog({
      registry,
      agentId: 901n,
      agentURI: expectedUri,
      owner: walletAddr,
    })

    // 1. Reverted EVM tx
    mockReceipt = { status: 'reverted', to: registry, from: walletAddr, logs: [validLog] }
    mockSolTx = null
    mockPdaInfo = null
    let res = await executeOmnichainAnchor({
      agent: crafted,
      isRestrictedVessel: true,
      mode: 'confirm_wallet',
      evmNetwork: 'arcTestnet',
      targets: ['evm', 'solana'],
      originUrl: 'https://alchm.example',
      walletAddress: walletAddr,
      solanaWalletAddress: solWriter.toBase58(),
      evmTxHash: ('0x' + 'aa'.repeat(32)) as Hex,
      solanaTxSignature: '5'.repeat(64),
    })
    expect(res.evm?.status).toBe('failed')
    expect(res.solana?.status).toBe('failed')

    // 2. Wrong target contract
    mockReceipt = { status: 'success', to: wrongWallet, from: walletAddr, logs: [validLog] }
    res = await executeOmnichainAnchor({
      agent: crafted,
      isRestrictedVessel: true,
      mode: 'confirm_wallet',
      evmNetwork: 'arcTestnet',
      targets: ['evm'],
      originUrl: 'https://alchm.example',
      walletAddress: walletAddr,
      evmTxHash: ('0x' + 'bb'.repeat(32)) as Hex,
    })
    expect(res.evm?.status).toBe('failed')
    expect(res.evm?.reason).toContain('IdentityRegistry')

    // 3. Mismatched Registered.owner vs walletAddress
    const wrongOwnerLog = encodeRegisteredLog({
      registry,
      agentId: 902n,
      agentURI: expectedUri,
      owner: wrongWallet,
    })
    mockReceipt = { status: 'success', to: registry, from: walletAddr, logs: [wrongOwnerLog] }
    res = await executeOmnichainAnchor({
      agent: crafted,
      isRestrictedVessel: true,
      mode: 'confirm_wallet',
      evmNetwork: 'arcTestnet',
      targets: ['evm'],
      originUrl: 'https://alchm.example',
      walletAddress: walletAddr,
      evmTxHash: ('0x' + 'cc'.repeat(32)) as Hex,
    })
    expect(res.evm?.status).toBe('failed')
    expect(res.evm?.reason).toContain('owner')

    // 4. Mismatched agentURI (different agent vessel)
    const wrongUri =
      'data:application/json;base64,' +
      Buffer.from(
        JSON.stringify({ endpoints: { solanaPersonaPda: '11111111111111111111111111111111' } })
      ).toString('base64')
    const wrongUriLog = encodeRegisteredLog({
      registry,
      agentId: 903n,
      agentURI: wrongUri,
      owner: walletAddr,
    })
    mockReceipt = { status: 'success', to: registry, from: walletAddr, logs: [wrongUriLog] }
    res = await executeOmnichainAnchor({
      agent: crafted,
      isRestrictedVessel: true,
      mode: 'confirm_wallet',
      evmNetwork: 'arcTestnet',
      targets: ['evm'],
      originUrl: 'https://alchm.example',
      walletAddress: walletAddr,
      evmTxHash: ('0x' + 'dd'.repeat(32)) as Hex,
    })
    expect(res.evm?.status).toBe('failed')
    expect(res.evm?.reason).toContain('agentURI')

    // 5. Solana tx exists but does not reference persona_pda, and corrupted PDA bytes
    mockSolTx = {
      meta: { err: null },
      transaction: {
        message: { accountKeys: [solMeta.program_id] },
      },
    }
    res = await executeOmnichainAnchor({
      agent: crafted,
      isRestrictedVessel: true,
      mode: 'confirm_wallet',
      evmNetwork: 'arcTestnet',
      targets: ['solana'],
      originUrl: 'https://alchm.example',
      solanaWalletAddress: solWriter.toBase58(),
      solanaTxSignature: '4'.repeat(64),
    })
    expect(res.solana?.status).toBe('failed')

    // 6. Both EVM and Solana pass all cryptographic & PDA byte assertions
    mockReceipt = { status: 'success', to: registry, from: walletAddr, logs: [validLog] }
    mockSolTx = {
      meta: { err: null },
      transaction: {
        message: { accountKeys: [solMeta.program_id, solMeta.persona_pda] },
      },
    }
    mockPdaInfo = {
      owner: new PublicKey(solMeta.program_id),
      data: buildValidPersonaCommitmentData({
        agentId: crafted.id,
        targetPersonaHashHex: commitments.targetPersonaHashHex,
        epochHashHex: commitments.epochHashHex,
        writer: solWriter,
      }),
    }
    res = await executeOmnichainAnchor({
      agent: crafted,
      isRestrictedVessel: true,
      mode: 'confirm_wallet',
      evmNetwork: 'arcTestnet',
      targets: ['evm', 'solana'],
      originUrl: 'https://alchm.example',
      walletAddress: walletAddr,
      solanaWalletAddress: solWriter.toBase58(),
      evmTxHash: ('0x' + 'ee'.repeat(32)) as Hex,
      solanaTxSignature: '6'.repeat(64),
    })
    expect(res.evm?.status).toBe('submitted')
    expect(res.evm?.agentId).toBe('901')
    expect(res.solana?.status).toBe('submitted')
    expect(res.solana?.personaPda).toBe(solMeta.persona_pda)
  })

  it('persists partial failures across both tables, skips duplicate rails on retry, and updates only failed rails', async () => {
    const vessel = await forgeVessel({ creatorId: 'creator-partial-1' })
    const crafted = dbAgentToCraftedAgent(vessel.row as any)

    let historicalBg: Record<string, unknown> = {}
    let createdBp: Record<string, unknown> = { agentId: crafted.id }
    let failEvm = true
    let failEns = true

    const anchorPersonaStateMock = vi.fn(async () => ({
      evm: { status: 'skipped' as const },
      solana: { status: 'submitted' as const, transactionHash: 'sol-tx-111' },
    }))
    const registerAgentMock = vi.fn(async () => {
      if (failEvm) throw new Error('Arc RPC 503')
      return {
        agentId: 777n,
        globalId: 'eip155:5042002:0x8004A818BFB912233c491871b3d84c89A494BD9e:777',
        chainId: 5042002,
        registry: ERC8004_ADDRESSES.arcTestnet.identity,
        txHash: ('0x' + '12'.repeat(32)) as Hex,
      }
    })
    const snapshotMock = vi.fn(async () => ({
      snapshot: { agentId: crafted.id, personaBlock: 'safe', cacheKey: 'abc', capturedAt: 'now' },
      memory: {
        backend: 'walrus-http' as const,
        blobId: 'walrus-blob-77',
        url: 'https://aggregator.walrus-testnet.walrus.space/v1/blobs/walrus-blob-77',
        encrypted: false,
      },
    }))
    const mergeSetSubnameMock = vi.fn(async () => {
      if (failEns) throw new Error('NameStone timeout')
      return {}
    })

    vi.resetModules()
    vi.stubEnv('NAMESTONE_API_KEY', 'ns-key')
    vi.stubEnv('NAMESTONE_DOMAIN', 'alchmagents.eth')
    vi.doMock('@/lib/db', () => ({
      prisma: {
        historical_agents: {
          findUnique: vi.fn(async () => ({ background: historicalBg })),
          update: vi.fn(async ({ data }: any) => {
            historicalBg = data.background
            return { background: historicalBg }
          }),
        },
        created_agents: {
          findMany: vi.fn(async () => [{ id: 'ca-1', blueprint: createdBp }]),
          update: vi.fn(async ({ data }: any) => {
            createdBp = data.blueprint
            return { id: 'ca-1', blueprint: createdBp }
          }),
        },
      },
    }))
    vi.doMock('@/lib/jepa/onchain-sync', async importOriginal => {
      const actual = await importOriginal<typeof import('@/lib/jepa/onchain-sync')>()
      return { ...actual, anchorPersonaState: anchorPersonaStateMock }
    })
    vi.doMock('@/lib/erc8004/register-client', async importOriginal => {
      const actual = await importOriginal<typeof import('@/lib/erc8004/register-client')>()
      return { ...actual, registerAgent: registerAgentMock }
    })
    vi.doMock('@/lib/walrus/persona-snapshot', () => ({
      snapshotCraftedAgentToWalrus: snapshotMock,
    }))
    vi.doMock('@/lib/namestone', () => ({
      mergeSetSubname: mergeSetSubnameMock,
    }))

    const { executeOmnichainAnchor } = await import('@/lib/philosophers-stone/omnichain-anchor')

    // Attempt 1: Solana & Walrus succeed; EVM & ENS fail
    const first = await executeOmnichainAnchor({
      agent: crafted,
      isRestrictedVessel: true,
      mode: 'relay',
      evmNetwork: 'arcTestnet',
      originUrl: 'https://alchm.example',
    })
    expect(first.solana?.status).toBe('submitted')
    expect(first.walrus?.status).toBe('submitted')
    expect(first.evm?.status).toBe('failed')
    expect(first.ens?.status).toBe('failed')
    expect((createdBp.onchain as any).solana.status).toBe('submitted')
    expect((createdBp.onchain as any).walrus.status).toBe('submitted')
    expect(registerAgentMock).toHaveBeenCalledTimes(1)
    expect(anchorPersonaStateMock).toHaveBeenCalledTimes(1)
    expect(snapshotMock).toHaveBeenCalledTimes(1)

    // Attempt 2: retry full targets -> already-submitted Solana & Walrus MUST be skipped (idempotent)
    failEvm = false
    failEns = false
    const second = await executeOmnichainAnchor({
      agent: crafted,
      isRestrictedVessel: true,
      mode: 'relay',
      evmNetwork: 'arcTestnet',
      originUrl: 'https://alchm.example',
    })
    expect(second.solana?.status).toBe('submitted')
    expect(second.walrus?.status).toBe('submitted')
    expect(second.evm?.status).toBe('submitted')
    expect(second.evm?.agentId).toBe('777')
    expect(second.ens?.status).toBe('submitted')
    expect(anchorPersonaStateMock).toHaveBeenCalledTimes(1)
    expect(snapshotMock).toHaveBeenCalledTimes(1)
    expect(registerAgentMock).toHaveBeenCalledTimes(2)

    // Attempt 3: everything already submitted -> zero external writes
    const third = await executeOmnichainAnchor({
      agent: crafted,
      isRestrictedVessel: true,
      mode: 'relay',
      evmNetwork: 'arcTestnet',
      originUrl: 'https://alchm.example',
    })
    expect(third.evm?.agentId).toBe('777')
    expect(registerAgentMock).toHaveBeenCalledTimes(2)
    expect(mergeSetSubnameMock).toHaveBeenCalledTimes(2)

    // mergeOmnichainReceipts helper preserves submitted legs across targeted retries
    const partialMerged = mergeOmnichainReceipts(first, {
      ...second,
      solana: undefined,
      walrus: undefined,
    })
    expect(partialMerged.solana?.transactionHash).toBe('sol-tx-111')
    expect(partialMerged.walrus?.blobId).toBe('walrus-blob-77')
    expect(partialMerged.evm?.agentId).toBe('777')
  })

  it('fails closed on Walrus snapshot upload in production when MemWal encryption is unavailable', async () => {
    const vessel = await forgeVessel({ creatorId: 'creator-walrus-1' })
    const crafted = dbAgentToCraftedAgent(vessel.row as any)

    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    vi.stubEnv('NODE_ENV', 'production')
    delete process.env.MEMWAL_PRIVATE_KEY
    delete process.env.MEMWAL_ACCOUNT_ID
    delete process.env.WALRUS_ALLOW_PUBLIC_FALLBACK

    vi.resetModules()
    const { snapshotCraftedAgentToWalrus } = await import('@/lib/walrus/persona-snapshot')

    await expect(
      snapshotCraftedAgentToWalrus(crafted, { isRestrictedVessel: true })
    ).rejects.toThrow(/encrypted upload required/i)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('Alchemy Gas Manager EIP-7702 BSO integration & strict network policy separation', () => {
  function encodeRegisteredLogLocal(args: {
    registry: Address
    agentId: bigint
    agentURI: string
    owner: Address
  }) {
    const registeredAbi = IDENTITY_REGISTRY_ABI.find(
      item => item.type === 'event' && item.name === 'Registered'
    )!
    const topics = encodeEventTopics({
      abi: [registeredAbi],
      eventName: 'Registered',
      args: {
        agentId: args.agentId,
        owner: args.owner,
      },
    }) as [Hex, ...Hex[]]
    const data = encodeAbiParameters([{ name: 'agentURI', type: 'string' }], [args.agentURI])
    return { address: args.registry, topics, data }
  }

  it('uses ALCHEMY_GAS_POLICY_ID_TESTNET on baseSepolia with createSmartWalletClient (EIP-7702) and decodes Registered', async () => {
    const testPk = ('0x' + '1'.repeat(64)) as Hex
    const { privateKeyToAccount } = await import('viem/accounts')
    const expectedOwner = privateKeyToAccount(testPk).address
    const fakeTxHash = ('0x' + 'ab'.repeat(32)) as Hex
    const registry = ERC8004_ADDRESSES.baseSepolia.identity

    vi.stubEnv('ALCHEMY_API_KEY', 'test-alchemy-key-never-leaked')
    vi.stubEnv('ALCHEMY_GAS_POLICY_ID_TESTNET', 'policy-testnet-123')
    vi.stubEnv('ALCHEMY_GAS_POLICY_ID_MAINNET', 'policy-mainnet-999')
    vi.stubEnv('ERC8004_DEPLOYER_PRIVATE_KEY', testPk)
    delete process.env.ERC8004_AGENT_WALLET_ID
    delete process.env.PRIVY_MINTER_WALLET_ID

    const prepared = prepareRegisterAgentTx({
      network: 'baseSepolia',
      agent: {
        name: 'Sponsored Wren',
        description: 'Sponsored Wren — Alchemy EIP-7702 test',
        a2aCardUrl: 'https://alchm.example/a2a/wren/.well-known/agent-card.json',
        webUrl: 'https://alchm.example/agent/wren',
        x402Support: true,
      },
    })
    expect(prepared.rpcUrl).not.toContain('test-alchemy-key-never-leaked')

    const validLog = encodeRegisteredLogLocal({
      registry,
      agentId: 4242n,
      agentURI: prepared.agentURI,
      owner: expectedOwner,
    })

    const sendCallsMock = vi.fn(async () => ({ id: ('0x' + '99'.repeat(32)) as Hex }))
    const waitForCallsStatusMock = vi.fn(async () => ({
      status: 'success',
      receipts: [
        {
          transactionHash: fakeTxHash,
          logs: [validLog],
        },
      ],
    }))
    const createSmartWalletClientMock = vi.fn(() => ({
      sendCalls: sendCallsMock,
      waitForCallsStatus: waitForCallsStatusMock,
    }))
    const alchemyWalletTransportMock = vi.fn((cfg: { apiKey: string }) => ({
      type: 'alchemy-wallet-transport',
      ...cfg,
    }))

    vi.resetModules()
    vi.doMock('@alchemy/wallet-apis', () => ({
      createSmartWalletClient: createSmartWalletClientMock,
      alchemyWalletTransport: alchemyWalletTransportMock,
    }))

    const { registerAgent } = await import('@/lib/erc8004/register-client')
    const result = await registerAgent({
      network: 'baseSepolia',
      file: {
        type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
        name: 'Sponsored Wren',
        description: 'Sponsored Wren — Alchemy EIP-7702 test',
        active: true,
      },
    })

    expect(alchemyWalletTransportMock).toHaveBeenCalledWith({
      apiKey: 'test-alchemy-key-never-leaked',
    })
    expect(createSmartWalletClientMock).toHaveBeenCalledWith(
      expect.objectContaining({
        paymaster: { policyId: 'policy-testnet-123' },
      })
    )
    expect(sendCallsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        calls: [
          expect.objectContaining({
            to: registry,
            value: 0n,
          }),
        ],
        capabilities: {
          paymaster: { policyId: 'policy-testnet-123' },
        },
      })
    )
    expect(waitForCallsStatusMock).toHaveBeenCalledTimes(1)
    expect(result.agentId).toBe(4242n)
    expect(result.owner).toBe(expectedOwner)
    expect(result.txHash).toBe(fakeTxHash)
    expect(result.sponsored).toBe(true)
  })

  it('keeps mainnet Gas Manager policy IDs strictly isolated from testnet IDs and blocks unflagged mainnet relay', async () => {
    vi.stubEnv('ALCHEMY_GAS_POLICY_ID_TESTNET', 'policy-testnet-only')
    vi.stubEnv('ALCHEMY_GAS_POLICY_ID', 'policy-generic-only')
    delete process.env.ALCHEMY_GAS_POLICY_ID_MAINNET

    vi.resetModules()
    const { resolveAlchemyGasPolicyId } = await import('@/lib/erc8004/register-client')

    expect(resolveAlchemyGasPolicyId('baseSepolia')).toBe('policy-testnet-only')
    expect(resolveAlchemyGasPolicyId('testnet')).toBe('policy-testnet-only')
    expect(resolveAlchemyGasPolicyId('base')).toBeUndefined()
    expect(resolveAlchemyGasPolicyId('mainnet')).toBeUndefined()

    vi.stubEnv('ALCHEMY_GAS_POLICY_ID_MAINNET', 'policy-mainnet-only')
    expect(resolveAlchemyGasPolicyId('base')).toBe('policy-mainnet-only')
    expect(resolveAlchemyGasPolicyId('mainnet')).toBe('policy-mainnet-only')

    const vessel = await forgeVessel({ creatorId: 'creator-mainnet-block-1' })
    const crafted = dbAgentToCraftedAgent(vessel.row as any)
    vi.resetModules()
    const { executeOmnichainAnchor } = await import('@/lib/philosophers-stone/omnichain-anchor')
    await expect(
      executeOmnichainAnchor({
        agent: crafted,
        isRestrictedVessel: true,
        mode: 'relay',
        evmNetwork: 'base',
        targets: ['evm'],
        originUrl: 'https://alchm.example',
      })
    ).rejects.toThrow(/Mainnet|Wallet Sign/i)
  })

  it('falls back cleanly to raw EOA when Alchemy BSO env vars are unset and accepts ERC-4337 EntryPoint confirm_wallet receipts', async () => {
    const testPk = ('0x' + '2'.repeat(64)) as Hex
    const { privateKeyToAccount } = await import('viem/accounts')
    const expectedOwner = privateKeyToAccount(testPk).address
    const fakeTxHash = ('0x' + 'cd'.repeat(32)) as Hex
    const registry = ERC8004_ADDRESSES.baseSepolia.identity

    delete process.env.ALCHEMY_API_KEY
    delete process.env.ALCHEMY_GAS_POLICY_ID_TESTNET
    delete process.env.ALCHEMY_GAS_POLICY_ID
    delete process.env.ERC8004_AGENT_WALLET_ID
    delete process.env.PRIVY_MINTER_WALLET_ID
    vi.stubEnv('ERC8004_DEPLOYER_PRIVATE_KEY', testPk)

    const prepared = prepareRegisterAgentTx({
      network: 'baseSepolia',
      agent: {
        name: 'Fallback Finch',
        description: 'Fallback Finch — Raw EOA',
        a2aCardUrl: 'https://alchm.example/a2a/finch/.well-known/agent-card.json',
        webUrl: 'https://alchm.example/agent/finch',
        x402Support: true,
      },
    })
    const validLog = encodeRegisteredLogLocal({
      registry,
      agentId: 888n,
      agentURI: prepared.agentURI,
      owner: expectedOwner,
    })

    const sendTxMock = vi.fn(async () => fakeTxHash)
    const createSmartWalletClientMock = vi.fn()

    vi.resetModules()
    vi.doMock('@alchemy/wallet-apis', () => ({
      createSmartWalletClient: createSmartWalletClientMock,
      alchemyWalletTransport: vi.fn(),
    }))
    vi.doMock('viem', async importOriginal => {
      const actual = await importOriginal<typeof import('viem')>()
      return {
        ...actual,
        createWalletClient: vi.fn(() => ({
          sendTransaction: sendTxMock,
        })),
        createPublicClient: vi.fn(() => ({
          waitForTransactionReceipt: vi.fn(async () => ({
            status: 'success',
            to: registry,
            from: expectedOwner,
            logs: [validLog],
          })),
        })),
      }
    })

    const { registerAgent } = await import('@/lib/erc8004/register-client')
    const result = await registerAgent({
      network: 'baseSepolia',
      file: {
        type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
        name: 'Fallback Finch',
        description: 'Fallback Finch — Raw EOA',
        active: true,
      },
    })

    expect(createSmartWalletClientMock).not.toHaveBeenCalled()
    expect(sendTxMock).toHaveBeenCalledTimes(1)
    expect(result.agentId).toBe(888n)
    expect(result.sponsored).toBe(false)

    // Verify confirm_wallet accepts EntryPoint v0.7 bundles when Registered.owner matches walletAddress
    const vessel = await forgeVessel({ creatorId: 'creator-ep-1' })
    const crafted = dbAgentToCraftedAgent(vessel.row as any)
    const epPrepared = await (
      await import('@/lib/philosophers-stone/omnichain-anchor')
    ).executeOmnichainAnchor({
      agent: crafted,
      isRestrictedVessel: true,
      mode: 'prepare_wallet',
      evmNetwork: 'baseSepolia',
      originUrl: 'https://alchm.example',
    })
    const epLog = encodeRegisteredLogLocal({
      registry,
      agentId: 909n,
      agentURI: epPrepared.prepared!.evm!.agentURI,
      owner: expectedOwner,
    })

    vi.resetModules()
    vi.doMock('@/lib/db', () => ({
      prisma: {
        historical_agents: { findUnique: vi.fn().mockResolvedValue(null), update: vi.fn() },
        created_agents: { findMany: vi.fn().mockResolvedValue([]), update: vi.fn() },
      },
    }))
    vi.doMock('viem', async importOriginal => {
      const actual = await importOriginal<typeof import('viem')>()
      return {
        ...actual,
        createPublicClient: vi.fn(() => ({
          waitForTransactionReceipt: vi.fn(async () => ({
            status: 'success',
            to: '0x0000000071727de22e5e9d8baf0edac6f37da032',
            from: '0x9999999999999999999999999999999999999999', // Bundler EOA
            logs: [epLog],
          })),
        })),
      }
    })

    const { executeOmnichainAnchor } = await import('@/lib/philosophers-stone/omnichain-anchor')
    const confirmed = await executeOmnichainAnchor({
      agent: crafted,
      isRestrictedVessel: true,
      mode: 'confirm_wallet',
      evmNetwork: 'baseSepolia',
      targets: ['evm'],
      originUrl: 'https://alchm.example',
      walletAddress: expectedOwner,
      evmTxHash: fakeTxHash,
    })
    expect(confirmed.evm?.status).toBe('submitted')
    expect(confirmed.evm?.agentId).toBe('909')
  })
})
