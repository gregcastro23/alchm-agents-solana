'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlchemicalButton } from './AlchemicalButton'
import type { Erc8004Network } from '@/lib/erc8004/register-client'
import type {
  AnchorTargetLeg,
  OmnichainAnchorReceipt,
} from '@/lib/philosophers-stone/omnichain-anchor'

interface OmnichainSealPanelProps {
  agentId: string
  agentName: string
  autoStart?: boolean
  compact?: boolean
}

const EVM_NETWORKS: Array<{ value: Erc8004Network; label: string; badge: string }> = [
  { value: 'arcTestnet', label: 'Circle Arc Testnet', badge: 'USDC Gas · x402' },
  { value: 'baseSepolia', label: 'Base Sepolia', badge: 'Testnet L2' },
  { value: 'base', label: 'Base Mainnet', badge: 'Production L2' },
  { value: 'mainnet', label: 'Ethereum Mainnet', badge: 'BigQuery Indexed' },
]

const TARGET_LEGS: Array<{ id: AnchorTargetLeg; label: string; hint: string }> = [
  { id: 'solana', label: 'Solana Persona PDA', hint: 'asol_program commitment' },
  { id: 'evm', label: 'ERC-8004 Identity NFT', hint: 'Public projection URI' },
  { id: 'ens', label: 'ENS Subname', hint: '*.alchmagents.eth' },
  { id: 'walrus', label: 'Walrus Memory', hint: 'Persona snapshot blob' },
]

function hexToBytes32(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex
  const bytes = new Uint8Array(clean.length / 2)
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

function statusPillClass(status: 'submitted' | 'skipped' | 'failed' | undefined): string {
  switch (status) {
    case 'submitted':
      return 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
    case 'failed':
      return 'border-red-400/40 bg-red-500/15 text-red-200'
    default:
      return 'border-amber-400/30 bg-amber-500/10 text-amber-200'
  }
}

export function OmnichainSealPanel({
  agentId,
  agentName,
  autoStart = false,
  compact = false,
}: OmnichainSealPanelProps) {
  const [signingMode, setSigningMode] = useState<'relay' | 'wallet'>('relay')
  const [evmNetwork, setEvmNetwork] = useState<Erc8004Network>('arcTestnet')
  const [targets, setTargets] = useState<AnchorTargetLeg[]>(['solana', 'evm', 'ens', 'walrus'])
  const [loading, setLoading] = useState(false)
  const [statusNote, setStatusNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<Partial<OmnichainAnchorReceipt> | null>(null)

  const isMainnetEvmSelected =
    (evmNetwork === 'base' || evmNetwork === 'mainnet') && targets.includes('evm')
  const mainnetRelayBlocked = signingMode === 'relay' && isMainnetEvmSelected

  const incompleteRails = receipt
    ? targets.filter(leg => {
        const status = receipt[leg]?.status
        return status === 'failed' || status === 'skipped'
      })
    : []
  const hasAnySubmittedRail = Boolean(
    receipt &&
    (['solana', 'evm', 'ens', 'walrus'] as const).some(leg => receipt[leg]?.status === 'submitted')
  )
  const canRetryIncomplete = hasAnySubmittedRail && incompleteRails.length > 0

  const toggleTarget = (leg: AnchorTargetLeg) => {
    setTargets(prev =>
      prev.includes(leg) ? (prev.length > 1 ? prev.filter(t => t !== leg) : prev) : [...prev, leg]
    )
  }

  const checkExistingSeal = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/anchor-onchain`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success?: boolean
        onchain?: Partial<OmnichainAnchorReceipt> | null
        solana?: { persona_pda?: string; program_id?: string }
        error?: string
      }
      if (!res.ok || !json.success) {
        throw new Error(json.error || `Failed to inspect seal (${res.status})`)
      }
      if (json.onchain) {
        setReceipt(json.onchain)
      } else if (json.solana?.persona_pda) {
        setReceipt({
          agentId,
          solana: {
            status: 'skipped',
            cluster: 'devnet',
            programId: json.solana.program_id ?? '',
            personaPda: json.solana.persona_pda,
            reason: 'Ready to anchor',
          },
        })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check existing seal.')
    } finally {
      setLoading(false)
    }
  }, [agentId])

  const anchorRelay = useCallback(
    async (overrideTargets?: AnchorTargetLeg[]) => {
      const effectiveTargets = overrideTargets?.length ? overrideTargets : targets
      setLoading(true)
      setError(null)
      setStatusNote('Anchoring privacy-safe seal across selected networks...')
      try {
        const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/anchor-onchain`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'relay',
            evmNetwork,
            targets: effectiveTargets,
          }),
        })
        const json = (await res.json()) as {
          success?: boolean
          result?: OmnichainAnchorReceipt
          error?: string
        }
        if (!res.ok || !json.success || !json.result) {
          throw new Error(json.error || `Anchoring failed (${res.status})`)
        }
        setReceipt(prev =>
          prev
            ? {
                ...prev,
                ...json.result,
                solana: json.result?.solana ?? prev.solana,
                evm: json.result?.evm ?? prev.evm,
                walrus: json.result?.walrus ?? prev.walrus,
                ens: json.result?.ens ?? prev.ens,
              }
            : json.result!
        )
        setStatusNote('Omnichain seal anchored.')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to anchor vessel on-chain.')
        setStatusNote(null)
      } finally {
        setLoading(false)
      }
    },
    [agentId, evmNetwork, targets]
  )

  const anchorWithWallet = useCallback(
    async (overrideTargets?: AnchorTargetLeg[]) => {
      const effectiveTargets = overrideTargets?.length ? overrideTargets : targets
      setLoading(true)
      setError(null)
      setStatusNote('Preparing unsigned omnichain commitments...')
      try {
        const prepRes = await fetch(`/api/agents/${encodeURIComponent(agentId)}/anchor-onchain`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'prepare_wallet',
            evmNetwork,
            targets: effectiveTargets,
          }),
        })
        const prepJson = (await prepRes.json()) as {
          success?: boolean
          result?: OmnichainAnchorReceipt
          error?: string
        }
        if (!prepRes.ok || !prepJson.success || !prepJson.result?.prepared) {
          throw new Error(prepJson.error || `Could not prepare transactions (${prepRes.status})`)
        }

        const { evm: evmPrep, solana: solPrep } = prepJson.result.prepared
        let walletAddress: string | undefined
        let solanaWalletAddress: string | undefined
        let evmTxHash: string | undefined
        let solanaTxSignature: string | undefined

        if (evmPrep && effectiveTargets.includes('evm')) {
          const eth = (window as unknown as { ethereum?: any }).ethereum
          if (!eth) throw new Error('No EVM wallet (MetaMask / Coinbase / Rabby) detected.')
          setStatusNote(`Requesting EVM signature on ${evmPrep.chainName}...`)
          const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[]
          if (!accounts?.length) throw new Error('EVM wallet returned no account.')
          walletAddress = accounts[0]
          const targetChainHex = `0x${evmPrep.chainId.toString(16)}`
          try {
            await eth.request({
              method: 'wallet_switchEthereumChain',
              params: [{ chainId: targetChainHex }],
            })
          } catch (switchErr: any) {
            if (switchErr?.code === 4902 || switchErr?.code === -32603) {
              await eth.request({
                method: 'wallet_addEthereumChain',
                params: [
                  {
                    chainId: targetChainHex,
                    chainName: evmPrep.chainName,
                    nativeCurrency: evmPrep.nativeCurrency,
                    rpcUrls: [evmPrep.rpcUrl],
                    blockExplorerUrls: [evmPrep.explorerUrl],
                  },
                ],
              })
            } else {
              throw switchErr
            }
          }
          evmTxHash = (await eth.request({
            method: 'eth_sendTransaction',
            params: [
              {
                from: walletAddress,
                to: evmPrep.registry,
                data: evmPrep.data,
              },
            ],
          })) as string
        }

        if (solPrep && effectiveTargets.includes('solana')) {
          const win = window as unknown as { solana?: any; solflare?: any }
          const provider = win.solana ?? win.solflare
          if (!provider) throw new Error('No Solana wallet (Phantom / Solflare) detected.')
          setStatusNote('Requesting Solana Devnet signature for PersonaCommitment PDA...')
          const connected = await provider.connect()
          const pubkey = connected?.publicKey ?? provider.publicKey
          if (!pubkey) throw new Error('Solana wallet returned no public key.')
          const connectedSolAddress = String(pubkey.toBase58())
          solanaWalletAddress = connectedSolAddress

          const [{ PublicKey }, { AsolSolanaClient }] = await Promise.all([
            import('@solana/web3.js'),
            import('@/lib/solana/asol-solana-client'),
          ])
          const client = new AsolSolanaClient({
            wallet: {
              publicKey: new PublicKey(connectedSolAddress),
              signTransaction: tx => provider.signTransaction(tx),
              signAllTransactions: txs => provider.signAllTransactions(txs),
            },
          })
          solanaTxSignature = await client.recordPersonaCommitment({
            agentId: hexToBytes32(solPrep.agentIdHex),
            targetPersonaHash: hexToBytes32(solPrep.targetPersonaHashHex),
            epochHash: hexToBytes32(solPrep.epochHashHex),
          })
        }

        setStatusNote('Verifying on-chain receipts and syncing ENS / Walrus...')
        const confirmRes = await fetch(
          `/api/agents/${encodeURIComponent(agentId)}/anchor-onchain`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'confirm_wallet',
              evmNetwork,
              targets: effectiveTargets,
              ...(walletAddress ? { walletAddress } : {}),
              ...(solanaWalletAddress ? { solanaWalletAddress } : {}),
              ...(evmTxHash ? { evmTxHash } : {}),
              ...(solanaTxSignature ? { solanaTxSignature } : {}),
            }),
          }
        )
        const confirmJson = (await confirmRes.json()) as {
          success?: boolean
          result?: OmnichainAnchorReceipt
          error?: string
        }
        if (!confirmRes.ok || !confirmJson.success || !confirmJson.result) {
          throw new Error(confirmJson.error || `Confirmation failed (${confirmRes.status})`)
        }
        setReceipt(prev =>
          prev
            ? {
                ...prev,
                ...confirmJson.result,
                solana: confirmJson.result?.solana ?? prev.solana,
                evm: confirmJson.result?.evm ?? prev.evm,
                walrus: confirmJson.result?.walrus ?? prev.walrus,
                ens: confirmJson.result?.ens ?? prev.ens,
              }
            : confirmJson.result!
        )
        setStatusNote('Wallet-signed omnichain seal recorded.')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Wallet signing failed.')
        setStatusNote(null)
      } finally {
        setLoading(false)
      }
    },
    [agentId, evmNetwork, targets]
  )

  useEffect(() => {
    if (autoStart) {
      void anchorRelay()
    }
  }, [autoStart, anchorRelay])

  return (
    <section
      className={
        compact
          ? 'rounded-xl border border-border-gold/30 bg-[#12141f]/80 p-5 text-left space-y-4'
          : 'w-full max-w-2xl rounded-xl border border-st-primary/30 bg-black/45 p-6 text-left space-y-5 mt-8'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div>
          <p className="font-label-mono text-[11px] uppercase tracking-widest text-st-primary">
            Philosopher&apos;s Stone · Omnichain Seal
          </p>
          <h3 className="text-base font-semibold text-on-surface mt-0.5">
            Anchor {agentName} On-Chain (Privacy-Safe)
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void checkExistingSeal()}
          disabled={loading}
          className="font-label-mono text-[10px] uppercase tracking-wider px-3 py-1 rounded border border-white/15 text-on-surface-variant hover:text-white hover:border-white/30 transition"
        >
          Inspect Seal
        </button>
      </div>

      <p className="text-xs text-zinc-400">
        Birth coordinates, timestamps, and private chart degrees stay off-chain. Only public
        Sun-sign metadata, A2A endpoints, and SHA-256 persona commitments are published.
      </p>

      {/* Signing Mode & EVM Target */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <span className="font-label-mono text-[10px] uppercase tracking-wider text-zinc-400 block">
            Signing Mode
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSigningMode('relay')}
              className={`px-3 py-2 rounded-lg border text-xs font-medium transition ${
                signingMode === 'relay'
                  ? 'border-st-primary bg-st-primary/20 text-white'
                  : 'border-white/10 text-zinc-400 hover:border-white/25'
              }`}
            >
              Gasless Relay
            </button>
            <button
              type="button"
              onClick={() => setSigningMode('wallet')}
              className={`px-3 py-2 rounded-lg border text-xs font-medium transition ${
                signingMode === 'wallet'
                  ? 'border-st-primary bg-st-primary/20 text-white'
                  : 'border-white/10 text-zinc-400 hover:border-white/25'
              }`}
            >
              Sign with Wallet
            </button>
          </div>
        </div>

        <label className="space-y-1.5 block">
          <span className="font-label-mono text-[10px] uppercase tracking-wider text-zinc-400 block">
            ERC-8004 EVM Network
          </span>
          <select
            value={evmNetwork}
            onChange={e => setEvmNetwork(e.target.value as Erc8004Network)}
            className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-st-primary"
          >
            {EVM_NETWORKS.map(net => (
              <option key={net.value} value={net.value}>
                {net.label} ({net.badge})
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Target Legs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {TARGET_LEGS.map(leg => {
          const active = targets.includes(leg.id)
          return (
            <button
              key={leg.id}
              type="button"
              onClick={() => toggleTarget(leg.id)}
              className={`rounded-lg border p-2.5 text-left transition ${
                active
                  ? 'border-amber-400/45 bg-amber-500/10 text-amber-100'
                  : 'border-white/10 bg-black/25 text-zinc-500'
              }`}
            >
              <div className="text-xs font-semibold">{leg.label}</div>
              <div className="text-[10px] opacity-75 mt-0.5">{leg.hint}</div>
            </button>
          )
        })}
      </div>

      {mainnetRelayBlocked && (
        <div className="rounded-lg border border-amber-400/40 bg-amber-950/30 p-3 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            Mainnet ERC-8004 minting on{' '}
            {evmNetwork === 'base' ? 'Base Mainnet' : 'Ethereum Mainnet'} requires{' '}
            <strong>Sign with Wallet</strong> (gasless server relay is restricted to testnets).
          </span>
          <button
            type="button"
            onClick={() => setSigningMode('wallet')}
            className="px-2.5 py-1 rounded border border-amber-400/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30 transition font-medium"
          >
            Switch to Wallet Sign
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <AlchemicalButton
          size="sm"
          disabled={loading || mainnetRelayBlocked}
          onClick={() => void (signingMode === 'relay' ? anchorRelay() : anchorWithWallet())}
        >
          {loading
            ? 'Anchoring...'
            : signingMode === 'relay'
              ? 'Anchor Vessel On-Chain'
              : 'Sign & Mint On-Chain'}
        </AlchemicalButton>
        {canRetryIncomplete && (
          <button
            type="button"
            disabled={loading}
            onClick={() =>
              void (signingMode === 'relay'
                ? anchorRelay(incompleteRails)
                : anchorWithWallet(incompleteRails))
            }
            className="px-3 py-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 text-xs font-medium text-amber-100 hover:bg-amber-500/25 disabled:opacity-50 transition"
          >
            Retry Incomplete Rails ({incompleteRails.join(', ')})
          </button>
        )}
        {statusNote && <span className="text-xs text-zinc-300">{statusNote}</span>}
      </div>

      {error && (
        <div className="rounded-lg border border-red-400/40 bg-red-950/30 p-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {receipt && (
        <div className="space-y-2 rounded-lg border border-white/10 bg-black/40 p-3 text-xs">
          {receipt.solana && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] uppercase ${statusPillClass(receipt.solana.status)}`}
                >
                  Solana {receipt.solana.status}
                </span>
                <span className="font-mono text-[11px] text-zinc-300 truncate max-w-[260px]">
                  PDA: {receipt.solana.personaPda}
                </span>
              </div>
              {receipt.solana.explorerUrl ? (
                <a
                  href={receipt.solana.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-st-primary underline"
                >
                  Solana Explorer ↗
                </a>
              ) : (
                receipt.solana.reason && (
                  <span className="text-zinc-400">{receipt.solana.reason}</span>
                )
              )}
            </div>
          )}

          {receipt.evm && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] uppercase ${statusPillClass(receipt.evm.status)}`}
                >
                  ERC-8004 {receipt.evm.status}
                </span>
                {receipt.evm.globalId && (
                  <span className="font-mono text-[11px] text-zinc-300">
                    {receipt.evm.globalId}
                  </span>
                )}
              </div>
              {receipt.evm.explorerUrl ? (
                <a
                  href={receipt.evm.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-st-primary underline"
                >
                  View Tx ↗
                </a>
              ) : (
                receipt.evm.reason && <span className="text-zinc-400">{receipt.evm.reason}</span>
              )}
            </div>
          )}

          {receipt.ens && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] uppercase ${statusPillClass(receipt.ens.status)}`}
                >
                  ENS {receipt.ens.status}
                </span>
                {receipt.ens.ensName && (
                  <span className="font-mono text-[11px] text-zinc-300">{receipt.ens.ensName}</span>
                )}
              </div>
              {receipt.ens.reason && <span className="text-zinc-400">{receipt.ens.reason}</span>}
            </div>
          )}

          {receipt.walrus && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] uppercase ${statusPillClass(receipt.walrus.status)}`}
                >
                  Walrus {receipt.walrus.status}
                </span>
                {receipt.walrus.blobId && (
                  <span className="font-mono text-[11px] text-zinc-300 truncate max-w-[240px]">
                    Blob: {receipt.walrus.blobId}
                  </span>
                )}
              </div>
              {receipt.walrus.url ? (
                <a
                  href={receipt.walrus.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-st-primary underline"
                >
                  Walrus Blob ↗
                </a>
              ) : (
                receipt.walrus.reason && (
                  <span className="text-zinc-400">{receipt.walrus.reason}</span>
                )
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
