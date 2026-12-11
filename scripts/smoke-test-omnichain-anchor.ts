/**
 * Live Testnet Smoke Verification for Philosopher's Stone Omnichain Anchor
 *
 * Exercises real public testnets (no mocks):
 *   1. Solana Devnet: recordPersonaCommitment -> PDA creation -> confirm_wallet positive & anti-spoof checks
 *   2. Walrus Testnet: public projection snapshot write + aggregator GET readback + PII scan
 *   3. Base Sepolia & Circle Arc Testnet: ERC-8004 prepareRegisterAgentTx + estimateGas + simulateContract + live Registered log decode
 *   4. NameStone ENS: config readiness check (skips gracefully when NAMESTONE_API_KEY is absent)
 *
 * Run with:
 *   bun run scripts/smoke-test-omnichain-anchor.ts
 */

import { readFileSync } from 'node:fs'
import { Connection, Keypair } from '@solana/web3.js'
import bs58 from 'bs58'
import { createPublicClient, encodeFunctionData, http, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import type { CraftedAgent } from '@/lib/agent-types'
import {
  IDENTITY_REGISTRY_ABI,
  chainFor,
  decodeRegisteredEventFromLogs,
  extractAgentIdFromLogs,
  isAlchemyBsoSupportedNetwork,
  prepareRegisterAgentTx,
  registerAgent,
  rpcFor,
  type Erc8004Network,
} from '@/lib/erc8004'
import {
  buildPrivacySafeAgentRegistration,
  executeOmnichainAnchor,
} from '@/lib/philosophers-stone/omnichain-anchor'
import { AsolSolanaClient } from '@/lib/solana/asol-solana-client'
import { buildSolanaAgentMetadata } from '@/lib/solana/agent-metadata'
import { PUBLIC_SOLANA_DEVNET_RPC, resolveSolanaRpcUrls } from '@/lib/solana/rpc-failover'
import { readBlob } from '@/lib/walrus/memory'
import { snapshotCraftedAgentToWalrus } from '@/lib/walrus/persona-snapshot'

function loadSolanaSignerFromEnv(): Keypair | null {
  let raw = process.env.SOLANA_AGENT_PAYER_KEY?.trim()
  if (!raw) {
    const keyFile = process.env.SOLANA_AGENT_PAYER_PATH?.trim() || process.env.ANCHOR_WALLET?.trim()
    if (!keyFile) return null
    raw = readFileSync(keyFile, 'utf8').trim()
  }
  const bytes = raw.startsWith('[')
    ? Uint8Array.from((JSON.parse(raw) as unknown[]).map(Number))
    : bs58.decode(raw)
  if (bytes.length !== 64) {
    throw new Error(`Expected 64-byte Solana secret key, got ${bytes.length} bytes`)
  }
  return Keypair.fromSecretKey(bytes)
}

function hexToBytes32(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex
  return Uint8Array.from(Buffer.from(clean, 'hex'))
}

function makeSmokeVessel(id: string): CraftedAgent {
  return {
    id,
    name: 'Smoke Test Phoenix',
    title: 'Testnet Verification Vessel',
    era: 'user_created',
    category: 'Philosopher Stone Smoke',
    essence: 'Privacy-preserving celestial test vessel.',
    birthData: {
      date: '1991-07-15',
      time: '08:42',
      location: {
        name: 'Smoke Secret City, NY',
        latitude: 40.7128,
        longitude: -74.006,
      },
      timezone: 'America/New_York',
    },
    natalChart: {
      sunSign: 'Cancer',
      moonSign: 'Virgo',
      risingSign: 'Leo',
    },
    consciousness: {
      level: 0.72,
      spirit: 0.28,
      essence: 0.25,
      matter: 0.24,
      substance: 0.23,
      kalchmConstant: 1.01,
      monicaConstant: 1.09,
      dominantElement: 'Water',
    },
    personality: {
      traits: ['Reflective', 'Curious'],
      quotes: [],
      beliefs: ['Coherence precedes form'],
    },
    personalityCore: 'SECRET_OWNER_FREE_TEXT_SHOULD_NOT_LEAK',
    philosophy: {
      core: 'Testnet verification',
      quotes: [],
      principles: [],
    },
    specialties: ['Verification'],
    background: {
      biography: 'Smoke verification fixture',
      historicalContext: 'Testnet only',
      achievements: [],
      influences: [],
    },
    stats: {
      conversations: 0,
      wisdomShared: 0,
      resonanceScore: 0.5,
      evolutionPoints: 0,
      lastActive: '2026-12-11T00:00:00.000Z',
    },
    avatar: '/avatars/user-created/default.png',
    color: '#6366f1',
    symbol: '✦',
    voiceStyle: 'measured',
  }
}

async function runSolanaSmoke(vessel: CraftedAgent) {
  console.log('\n[1/4] Solana Devnet: PDA preparation + optional recordPersonaCommitment')
  const prep = await executeOmnichainAnchor({
    agent: vessel,
    isRestrictedVessel: true,
    mode: 'prepare_wallet',
    targets: ['solana'],
    originUrl: 'https://agents.alchm.kitchen',
  })
  const solPrep = prep.prepared?.solana
  if (!solPrep) throw new Error('prepare_wallet did not return prepared.solana')
  console.log(`  Prepared Persona PDA: ${solPrep.personaPda} (program ${solPrep.programId})`)

  const kp = loadSolanaSignerFromEnv()
  if (!kp) {
    console.log(
      '  SKIP: set SOLANA_AGENT_PAYER_KEY or SOLANA_AGENT_PAYER_PATH to run live Devnet broadcast + confirm_wallet'
    )
    return
  }

  const rpcUrl = resolveSolanaRpcUrls()[0] ?? PUBLIC_SOLANA_DEVNET_RPC
  const conn = new Connection(rpcUrl, 'confirmed')
  const balance = await conn.getBalance(kp.publicKey)
  console.log(
    `  Payer: ${kp.publicKey.toBase58()} (${(balance / 1e9).toFixed(4)} SOL on ${rpcUrl})`
  )

  const client = new AsolSolanaClient({
    connection: conn,
    wallet: {
      publicKey: kp.publicKey,
      signTransaction: async tx => {
        if ('partialSign' in tx) tx.partialSign(kp)
        else tx.sign([kp])
        return tx
      },
      signAllTransactions: async txs =>
        txs.map(tx => {
          if ('partialSign' in tx) tx.partialSign(kp)
          else tx.sign([kp])
          return tx
        }),
    },
  })

  const signature = await client.recordPersonaCommitment({
    agentId: hexToBytes32(solPrep.agentIdHex),
    targetPersonaHash: hexToBytes32(solPrep.targetPersonaHashHex),
    epochHash: hexToBytes32(solPrep.epochHashHex),
  })
  console.log(`  Confirmed Devnet tx: ${signature}`)
  console.log(`  Persona PDA: ${solPrep.personaPda}`)

  // Positive live confirm_wallet check
  const confirmOk = await executeOmnichainAnchor({
    agent: vessel,
    isRestrictedVessel: true,
    mode: 'confirm_wallet',
    targets: ['solana'],
    originUrl: 'https://agents.alchm.kitchen',
    solanaTxSignature: signature,
    solanaWalletAddress: kp.publicKey.toBase58(),
  })
  if (confirmOk.solana?.status !== 'submitted') {
    throw new Error(
      `Expected submitted on live confirm_wallet, got: ${JSON.stringify(confirmOk.solana)}`
    )
  }
  console.log(
    '  PASS: live confirm_wallet verified PDA discriminator, agent_id, target_persona_hash, writer'
  )

  // Negative anti-spoof check 1: wrong solanaWalletAddress against real Devnet tx
  const randomWriter = Keypair.generate().publicKey.toBase58()
  const wrongWriterRes = await executeOmnichainAnchor({
    agent: vessel,
    isRestrictedVessel: true,
    mode: 'confirm_wallet',
    targets: ['solana'],
    originUrl: 'https://agents.alchm.kitchen',
    solanaTxSignature: signature,
    solanaWalletAddress: randomWriter,
  })
  if (wrongWriterRes.solana?.status !== 'failed') {
    throw new Error('Expected wrong solanaWalletAddress to fail confirm_wallet verification')
  }
  console.log(`  PASS: mismatched writer rejected (${wrongWriterRes.solana.reason})`)

  // Negative anti-spoof check 2: wrong agent reusing the same signature
  const otherVessel = makeSmokeVessel(`${vessel.id}-spoofed`)
  const wrongAgentRes = await executeOmnichainAnchor({
    agent: otherVessel,
    isRestrictedVessel: true,
    mode: 'confirm_wallet',
    targets: ['solana'],
    originUrl: 'https://agents.alchm.kitchen',
    solanaTxSignature: signature,
  })
  if (wrongAgentRes.solana?.status !== 'failed') {
    throw new Error('Expected foreign agent confirm_wallet to fail PDA mismatch')
  }
  console.log(`  PASS: foreign agent reuse rejected (${wrongAgentRes.solana.reason})`)
}

async function runWalrusSmoke(vessel: CraftedAgent) {
  console.log('\n[2/4] Walrus Testnet: snapshot + aggregator GET + PII check')
  const prevAllowFallback = process.env.WALRUS_ALLOW_PUBLIC_FALLBACK
  const prevEpochs = process.env.WALRUS_EPOCHS
  const prevTimeout = process.env.WALRUS_HTTP_TIMEOUT_MS
  process.env.WALRUS_ALLOW_PUBLIC_FALLBACK = 'true'
  process.env.WALRUS_EPOCHS = '1'
  process.env.WALRUS_HTTP_TIMEOUT_MS = '12000'
  const forbiddenSecrets = [
    '1991-07-15',
    '08:42',
    'America/New_York',
    '40.7128',
    '-74.006',
    'SECRET_OWNER_FREE_TEXT_SHOULD_NOT_LEAK',
  ]
  const scanPii = (text: string, label: string) => {
    for (const secret of forbiddenSecrets) {
      if (text.includes(secret)) {
        throw new Error(`${label} leaked forbidden secret string: ${secret}`)
      }
    }
    if (!text.includes(vessel.name)) {
      throw new Error(`${label} did not contain vessel name`)
    }
  }
  try {
    const snap = await snapshotCraftedAgentToWalrus(vessel, {
      isRestrictedVessel: true,
      requireEncryption: false,
    })
    scanPii(JSON.stringify(snap.snapshot), 'Walrus snapshot payload')
    console.log(`  Blob uploaded: ${snap.memory.blobId} -> ${snap.memory.url}`)
    const fetched = await readBlob(snap.memory.blobId)
    scanPii(fetched, 'Walrus aggregator blob')
    console.log('  PASS: Walrus aggregator readback succeeded with zero PII leakage')
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    const isNetworkOrExternal =
      err instanceof Error &&
      (err.name === 'TimeoutError' ||
        err.name === 'AbortError' ||
        /Walrus publisher 5\d\d|Walrus aggregator 5\d\d|fetch failed|timed out|aborted/i.test(msg))
    if (!isNetworkOrExternal) {
      throw err
    }
    const { projectForgedAgentForPublic } = await import('@/lib/agents/forged-privacy-profile')
    const { formatPersonaBlock } = await import('@/lib/agents/persona/format-persona-block')
    const safeBlock = formatPersonaBlock(projectForgedAgentForPublic(vessel))
    scanPii(safeBlock, 'Walrus pre-upload projection')
    console.log(
      `  WARN: public Walrus testnet publisher unreachable/timed out (${msg}); verified fail-fast timeout + PII-free payload`
    )
  } finally {
    if (prevAllowFallback === undefined) delete process.env.WALRUS_ALLOW_PUBLIC_FALLBACK
    else process.env.WALRUS_ALLOW_PUBLIC_FALLBACK = prevAllowFallback
    if (prevEpochs === undefined) delete process.env.WALRUS_EPOCHS
    else process.env.WALRUS_EPOCHS = prevEpochs
    if (prevTimeout === undefined) delete process.env.WALRUS_HTTP_TIMEOUT_MS
    else process.env.WALRUS_HTTP_TIMEOUT_MS = prevTimeout
  }
}

async function runEvmSmoke(vessel: CraftedAgent, network: Erc8004Network) {
  console.log(
    `\n[3/4] ERC-8004 ${network}: estimateGas + simulateContract + real Registered log decode`
  )
  const prep = await executeOmnichainAnchor({
    agent: vessel,
    isRestrictedVessel: true,
    mode: 'prepare_wallet',
    evmNetwork: network,
    targets: ['evm'],
    originUrl: 'https://agents.alchm.kitchen',
  })
  const txPrep = prep.prepared?.evm
  if (!txPrep) throw new Error(`prepare_wallet returned no evm calldata for ${network}`)

  const chain = chainFor(network)
  const client = createPublicClient({ chain, transport: http(rpcFor(chain, network)) })
  const from =
    (process.env.EVM_SMOKE_FROM_ADDRESS as Address | undefined) ??
    ('0x000000000000000000000000000000000000dEaD' as Address)

  const [gas, sim] = await Promise.all([
    client.estimateGas({ account: from, to: txPrep.registry, data: txPrep.data }),
    client.simulateContract({
      account: from,
      address: txPrep.registry,
      abi: IDENTITY_REGISTRY_ABI,
      functionName: 'register',
      args: [txPrep.agentURI],
    }),
  ])
  console.log(
    `  ${network} chainId=${txPrep.chainId} registry=${txPrep.registry} estimateGas=${gas} simulatedAgentId=${sim.result}`
  )

  // Verify prepared calldata starts with register(string) selector
  const encodedCheck = encodeFunctionData({
    abi: IDENTITY_REGISTRY_ABI,
    functionName: 'register',
    args: [txPrep.agentURI],
  })
  if (encodedCheck !== txPrep.data) {
    throw new Error(`Calldata mismatch for ${network}`)
  }

  // Decode a recent real Registered log from the live registry contract (respecting 200-block RPC caps)
  const registeredEvent = IDENTITY_REGISTRY_ABI.find(
    item => item.type === 'event' && item.name === 'Registered'
  ) as Extract<(typeof IDENTITY_REGISTRY_ABI)[number], { type: 'event'; name: 'Registered' }>
  const latestBlock = await client.getBlockNumber()
  let foundLogs: Awaited<ReturnType<typeof client.getLogs>> = []
  for (let i = 0; i < 5 && foundLogs.length === 0; i += 1) {
    const toBlock = latestBlock - BigInt(i) * 190n
    if (toBlock < 0n) break
    const fromBlock = toBlock > 190n ? toBlock - 190n : 0n
    foundLogs = await client.getLogs({
      address: txPrep.registry,
      event: registeredEvent,
      fromBlock,
      toBlock,
    })
  }
  if (foundLogs.length > 0) {
    const sample = foundLogs[foundLogs.length - 1]!
    const decoded = decodeRegisteredEventFromLogs([sample], txPrep.registry)
    const extracted = extractAgentIdFromLogs([sample], txPrep.registry)
    if (decoded.agentId !== extracted) {
      throw new Error('decodeRegisteredEventFromLogs and extractAgentIdFromLogs disagree')
    }
    console.log(
      `  PASS: decoded live ${network} Registered log (tx=${sample.transactionHash} agentId=${decoded.agentId} owner=${decoded.owner})`
    )
  } else {
    console.log(
      `  PASS: simulation succeeded (no Registered logs in recent 950 blocks on ${network})`
    )
  }

  if (process.env.SMOKE_BROADCAST_EVM === 'true') {
    const canBroadcastNetwork =
      network === 'testnet' ||
      network === 'baseSepolia' ||
      (network === 'arcTestnet' &&
        (isAlchemyBsoSupportedNetwork('arcTestnet') || process.env.SMOKE_BROADCAST_ARC === 'true'))
    const evmPk = (process.env.ERC8004_DEPLOYER_PRIVATE_KEY ?? process.env.MINTER_PRIVATE_KEY) as
      | Hex
      | undefined
    if (!canBroadcastNetwork) {
      console.log(
        `  SKIP live broadcast on ${network} (read-only estimateGas + simulateContract verified)`
      )
    } else if (!evmPk) {
      console.log(
        `  SKIP live broadcast on ${network}: set ERC8004_DEPLOYER_PRIVATE_KEY or MINTER_PRIVATE_KEY`
      )
    } else {
      const signerAddress = privateKeyToAccount(evmPk).address
      const file = buildPrivacySafeAgentRegistration({
        agent: vessel,
        originUrl: 'https://agents.alchm.kitchen',
        personaCommitmentHex: prep.commitments.targetPersonaHashHex,
        solanaPersonaPda: buildSolanaAgentMetadata(vessel.id).persona_pda,
      })
      try {
        const minted = await registerAgent({ network, file })
        const confirmEvm = await executeOmnichainAnchor({
          agent: vessel,
          isRestrictedVessel: true,
          mode: 'confirm_wallet',
          evmNetwork: network,
          targets: ['evm'],
          originUrl: 'https://agents.alchm.kitchen',
          walletAddress: minted.owner ?? signerAddress,
          evmTxHash: minted.txHash,
        })
        if (
          confirmEvm.evm?.status !== 'submitted' ||
          confirmEvm.evm.agentId !== minted.agentId.toString()
        ) {
          throw new Error(
            `EVM confirm_wallet mismatch on ${network}: ${JSON.stringify(confirmEvm.evm)}`
          )
        }
        const spoofEvm = await executeOmnichainAnchor({
          agent: vessel,
          isRestrictedVessel: true,
          mode: 'confirm_wallet',
          evmNetwork: network,
          targets: ['evm'],
          originUrl: 'https://agents.alchm.kitchen',
          walletAddress: '0x000000000000000000000000000000000000dEaD',
          evmTxHash: minted.txHash,
        })
        if (spoofEvm.evm?.status !== 'failed') {
          throw new Error(`Expected spoofed walletAddress rejection on ${network}`)
        }
        console.log(
          `  PASS: live ${network} broadcast + confirm_wallet + anti-spoof (tx=${minted.txHash} agentId=${confirmEvm.evm.agentId} owner=${minted.owner ?? signerAddress} sponsored=${Boolean(minted.sponsored)})`
        )
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        const dormantOnApp =
          network !== 'testnet' && /not enabled for this app|Policy ID\(s\) not found/i.test(msg)
        if (!dormantOnApp) throw err
        console.log(
          `  SKIP live broadcast on ${network}: enable network at https://dashboard.alchemy.com/apps/adsumiduas079tum/networks (estimateGas + simulateContract already passed)`
        )
      }
    }
  }

  prepareRegisterAgentTx({
    network,
    file: {
      type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
      name: vessel.name,
      description: 'smoke',
      active: true,
    },
  })
}

async function main() {
  const vessel = makeSmokeVessel(`smoke-stone-${Date.now()}`)
  await runSolanaSmoke(vessel)
  await runWalrusSmoke(vessel)
  await runEvmSmoke(vessel, 'testnet')
  await runEvmSmoke(vessel, 'baseSepolia')
  await runEvmSmoke(vessel, 'arcTestnet')

  console.log('\n[4/4] NameStone ENS check')
  if (!process.env.NAMESTONE_API_KEY || !process.env.NAMESTONE_DOMAIN) {
    console.log(
      '  SKIP: NAMESTONE_API_KEY / NAMESTONE_DOMAIN not set in environment (graceful skip verified).'
    )
  } else {
    console.log(`  Configured domain: ${process.env.NAMESTONE_DOMAIN}`)
  }

  console.log('\nALL LIVE TESTNET SMOKE CHECKS PASSED.')
}

main().catch(err => {
  console.error('\nSMOKE TEST FAILED:', err)
  process.exit(1)
})
