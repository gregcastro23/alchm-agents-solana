// @vitest-environment node

import { Keypair } from '@solana/web3.js'
import bs58 from 'bs58'
import nacl from 'tweetnacl'
import { describe, expect, it, vi } from 'vitest'

// lib/security/internal-auth imports `server-only`, which throws under Node Vitest unless stubbed.
vi.mock('server-only', () => ({}))

import { handleSolanaClaimMintPost } from '@/lib/solana/claim-mint-relayer-handler'
import { ASOL_SOLANA_PROGRAM_ID, buildRedeemAuthorizationMessage } from '@/lib/solana/esms'
import { getSolanaNetworkConfig, SQUADS_V4_PROGRAM_ID_STR } from '@/lib/solana/network-config'
import { handleSolanaRedeemGet, handleSolanaRedeemPost } from '@/lib/solana/redeem-relayer-handler'

const CLUSTER_DOMAIN = Uint8Array.from(
  Buffer.from('8c7b9d1e2ddac483a34b84b67bc4e8982967f9a773061a5e6d72347149257899', 'hex')
)

describe('ASOL Cross-App Solana Relayer Endpoints', () => {
  describe('GET /api/solana/redeem', () => {
    it('returns canonical program, CAIP-2 cluster, clusterDomain, mints, Squads ID, and default yield cap', async () => {
      const res = await handleSolanaRedeemGet({
        networkConfig: () =>
          getSolanaNetworkConfig({
            NODE_ENV: 'development',
            SOLANA_NETWORK: 'devnet',
          }),
        createClient: () => ({
          programId: ASOL_SOLANA_PROGRAM_ID,
          fetchClusterDomain: async () => CLUSTER_DOMAIN,
          hasOrderReceipt: async () => false,
          readEsmsBalances: async () => [0n, 0n, 0n, 0n],
          redeemForEsms: async () => 'sig',
        }),
      })

      expect(res.status).toBe(200)
      const body = (await res.json()) as Record<string, any>
      expect(body.programId).toBe(ASOL_SOLANA_PROGRAM_ID.toBase58())
      expect(body.cluster).toBe('devnet')
      expect(body.caip2).toBe('solana:devnet')
      expect(body.clusterDomain).toBe(Buffer.from(CLUSTER_DOMAIN).toString('hex'))
      expect(body.squadsProgramId).toBe(SQUADS_V4_PROGRAM_ID_STR)
      expect(body.defaultStarVaultMaxRateAtomsPerUsdcDay).toBe('500')
      expect(body.esmsMints.spirit).toBe('K5kwwomtWYydxJacA7bC5yUEW9TtEuVqBKBoqAWLmhQ')
    })
  })

  describe('POST /api/solana/redeem', () => {
    function signedRedeemPayload(opts?: {
      holder?: Keypair
      signerKey?: Keypair
      deadline?: bigint
      amounts?: [string, string, string, string]
      orderId?: string
    }) {
      const holder = opts?.holder ?? Keypair.generate()
      const signerKey = opts?.signerKey ?? holder
      const orderId = opts?.orderId ?? `0x${'ab'.repeat(32)}`
      const amountsStr: [string, string, string, string] = opts?.amounts ?? [
        '10000',
        '0',
        '25000',
        '0',
      ]
      const deadline = opts?.deadline ?? 2_000_000_000n
      const msg = buildRedeemAuthorizationMessage({
        programId: ASOL_SOLANA_PROGRAM_ID,
        clusterDomain: CLUSTER_DOMAIN,
        holder: holder.publicKey,
        orderId: Uint8Array.from(Buffer.from(orderId.slice(2), 'hex')),
        amounts: amountsStr.map(s => BigInt(s)),
        deadline,
      })
      const sig = bs58.encode(nacl.sign.detached(msg, signerKey.secretKey))
      return {
        holder,
        payload: {
          holder: holder.publicKey.toBase58(),
          orderId,
          amounts: amountsStr,
          deadline: deadline.toString(),
          signature: sig,
        },
      }
    }

    it('verifies Ed25519 signature and submits redeem_for_esms via sponsor signer', async () => {
      const sponsor = Keypair.generate().publicKey
      const redeemSpy = vi.fn(async () => '5mockRedeemSig11111111111111111111111111111111')
      const { payload } = signedRedeemPayload()

      const res = await handleSolanaRedeemPost(
        new Request('http://localhost/api/solana/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
        {
          nowMs: () => 1_900_000_000 * 1000,
          getSigner: () => ({
            publicKey: sponsor,
            signTransaction: async tx => tx,
            signAllTransactions: async txs => txs,
          }),
          createClient: () => ({
            programId: ASOL_SOLANA_PROGRAM_ID,
            fetchClusterDomain: async () => CLUSTER_DOMAIN,
            hasOrderReceipt: async () => false,
            readEsmsBalances: async () => [50_000n, 0n, 50_000n, 0n],
            redeemForEsms: redeemSpy,
          }),
        }
      )

      expect(res.status).toBe(200)
      const body = (await res.json()) as Record<string, any>
      expect(body.ok).toBe(true)
      expect(body.signature).toBe('5mockRedeemSig11111111111111111111111111111111')
      expect(body.clusterDomain).toBe(Buffer.from(CLUSTER_DOMAIN).toString('hex'))
      expect(redeemSpy).toHaveBeenCalledTimes(1)
    })

    it('rejects tampered or wrong-signer signatures with 401', async () => {
      const wrongSigner = Keypair.generate()
      const { payload } = signedRedeemPayload({ signerKey: wrongSigner })

      const res = await handleSolanaRedeemPost(
        new Request('http://localhost/api/solana/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
        {
          nowMs: () => 1_900_000_000 * 1000,
          getSigner: () => ({
            publicKey: Keypair.generate().publicKey,
            signTransaction: async tx => tx,
            signAllTransactions: async txs => txs,
          }),
          createClient: () => ({
            programId: ASOL_SOLANA_PROGRAM_ID,
            fetchClusterDomain: async () => CLUSTER_DOMAIN,
            hasOrderReceipt: async () => false,
            readEsmsBalances: async () => [50_000n, 0n, 50_000n, 0n],
            redeemForEsms: async () => 'sig',
          }),
        }
      )

      expect(res.status).toBe(401)
    })

    it('rejects expired deadlines with 400', async () => {
      const { payload } = signedRedeemPayload({ deadline: 1_800_000_000n })

      const res = await handleSolanaRedeemPost(
        new Request('http://localhost/api/solana/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
        { nowMs: () => 1_900_000_000 * 1000 }
      )

      expect(res.status).toBe(400)
      const body = (await res.json()) as Record<string, any>
      expect(body.code).toBe('authorization_expired')
    })

    it('returns insufficient_esms (400) when holder balance is below burn amounts', async () => {
      const { payload } = signedRedeemPayload({ amounts: ['100000', '0', '0', '0'] })

      const res = await handleSolanaRedeemPost(
        new Request('http://localhost/api/solana/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
        {
          nowMs: () => 1_900_000_000 * 1000,
          getSigner: () => ({
            publicKey: Keypair.generate().publicKey,
            signTransaction: async tx => tx,
            signAllTransactions: async txs => txs,
          }),
          createClient: () => ({
            programId: ASOL_SOLANA_PROGRAM_ID,
            fetchClusterDomain: async () => CLUSTER_DOMAIN,
            hasOrderReceipt: async () => false,
            readEsmsBalances: async () => [5_000n, 0n, 0n, 0n],
            redeemForEsms: async () => 'sig',
          }),
        }
      )

      expect(res.status).toBe(400)
      const body = (await res.json()) as Record<string, any>
      expect(body.code).toBe('insufficient_esms')
    })

    it('returns idempotent alreadyProcessed=true when OrderReceipt exists without re-submitting', async () => {
      const redeemSpy = vi.fn(async () => 'sig')
      const { payload } = signedRedeemPayload()

      const res = await handleSolanaRedeemPost(
        new Request('http://localhost/api/solana/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
        {
          nowMs: () => 1_900_000_000 * 1000,
          getSigner: () => ({
            publicKey: Keypair.generate().publicKey,
            signTransaction: async tx => tx,
            signAllTransactions: async txs => txs,
          }),
          createClient: () => ({
            programId: ASOL_SOLANA_PROGRAM_ID,
            fetchClusterDomain: async () => CLUSTER_DOMAIN,
            hasOrderReceipt: async () => true,
            readEsmsBalances: async () => [0n, 0n, 0n, 0n],
            redeemForEsms: redeemSpy,
          }),
        }
      )

      expect(res.status).toBe(200)
      const body = (await res.json()) as Record<string, any>
      expect(body.ok).toBe(true)
      expect(body.alreadyProcessed).toBe(true)
      expect(redeemSpy).not.toHaveBeenCalled()
    })
  })

  describe('POST /api/solana/claim-mint', () => {
    const validClaimPayload = () => ({
      claimId: `0x${'11'.repeat(32)}`,
      ledgerReferenceHash: `0x${'22'.repeat(32)}`,
      recipient: Keypair.generate().publicKey.toBase58(),
      amounts: ['10000', '20000', '0', '0'],
    })

    it('fails closed with 401 when internal API secret is missing or invalid', async () => {
      const res = await handleSolanaClaimMintPost(
        new Request('http://localhost/api/solana/claim-mint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validClaimPayload()),
        }),
        { isAuthorized: () => false }
      )

      expect(res.status).toBe(401)
    })

    it('submits claim_mint_esms when authorized and payload is valid', async () => {
      const authority = Keypair.generate().publicKey
      const claimSpy = vi.fn(async () => '4mockClaimMintSig2222222222222222222222222222222')

      const res = await handleSolanaClaimMintPost(
        new Request('http://localhost/api/solana/claim-mint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validClaimPayload()),
        }),
        {
          isAuthorized: () => true,
          getSigner: () => ({
            publicKey: authority,
            signTransaction: async tx => tx,
            signAllTransactions: async txs => txs,
          }),
          createClient: () => ({
            hasClaimReceipt: async () => false,
            claimMintEsms: claimSpy,
          }),
        }
      )

      expect(res.status).toBe(200)
      const body = (await res.json()) as Record<string, any>
      expect(body.ok).toBe(true)
      expect(body.signature).toBe('4mockClaimMintSig2222222222222222222222222222222')
      expect(claimSpy).toHaveBeenCalledTimes(1)
    })

    it('returns idempotent alreadyProcessed=true when ClaimReceipt exists', async () => {
      const claimSpy = vi.fn(async () => 'sig')

      const res = await handleSolanaClaimMintPost(
        new Request('http://localhost/api/solana/claim-mint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validClaimPayload()),
        }),
        {
          isAuthorized: () => true,
          getSigner: () => ({
            publicKey: Keypair.generate().publicKey,
            signTransaction: async tx => tx,
            signAllTransactions: async txs => txs,
          }),
          createClient: () => ({
            hasClaimReceipt: async () => true,
            claimMintEsms: claimSpy,
          }),
        }
      )

      expect(res.status).toBe(200)
      const body = (await res.json()) as Record<string, any>
      expect(body.ok).toBe(true)
      expect(body.alreadyProcessed).toBe(true)
      expect(claimSpy).not.toHaveBeenCalled()
    })

    it('rejects amounts exceeding MAX_LEDGER_ATOMS or JS number inputs with 400', async () => {
      const overMax = validClaimPayload()
      overMax.amounts = ['1000000000000', '0', '0', '0']

      const res1 = await handleSolanaClaimMintPost(
        new Request('http://localhost/api/solana/claim-mint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(overMax),
        }),
        { isAuthorized: () => true }
      )
      expect(res1.status).toBe(400)

      const jsNumberPayload = {
        ...validClaimPayload(),
        amounts: [10000, 0, 0, 0],
      }
      const res2 = await handleSolanaClaimMintPost(
        new Request('http://localhost/api/solana/claim-mint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(jsNumberPayload),
        }),
        { isAuthorized: () => true }
      )
      expect(res2.status).toBe(400)
    })
  })
})
