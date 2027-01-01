/**
 * Autonomous on-chain actions for an agent's CDP wallet (send/transfer USDC).
 *
 * CDP-only (no DB import) so it stays usable from scripts and server routes.
 * Amounts are HUMAN units (e.g. 1.5 = 1.5 USDC); we convert to base units with
 * viem's `parseUnits` to avoid float precision loss. Never throws — failures are
 * logged and returned as null.
 *
 * ⚠️ Moving an agent's funds is privileged. Callers (see the transfer route) must
 * authorize the request; this module does not.
 */

import { parseUnits, formatUnits, isAddress, maxUint256 } from 'viem'
import { getCdpAccount, isCdpConfigured, CDP_NETWORK_ID } from './cdp'

export type TransferToken = 'usdc' | 'eth'

const DECIMALS: Record<TransferToken, number> = { usdc: 6, eth: 18 }

// CDP's account-name normalization would otherwise alias different input slugs
// or silently truncate them. The alchm- prefix occupies six of the 64 bytes.
export function isTransferAgentSlug(slug: string): boolean {
  return (
    typeof slug === 'string' && slug.length <= 58 && /^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/.test(slug)
  )
}

export function parseTransferAmount(
  amount: string | number,
  token: TransferToken
): { amount: string; baseUnits: bigint } | null {
  if (token !== 'usdc' && token !== 'eth') return null
  const decimals = DECIMALS[token]
  let decimal: string
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount) || amount <= 0 || amount > Number.MAX_SAFE_INTEGER) return null
    decimal = String(amount)
    // JS stringifies small numeric values using exponents. Expand only a
    // representable positive fractional value before converting to base units.
    const [coefficient, exponent] = decimal.split('e-')
    if (exponent !== undefined) {
      const places = Number(exponent)
      if (places > decimals) return null
      decimal = '0.' + '0'.repeat(places - 1) + coefficient.replace('.', '')
    }
  } else if (typeof amount === 'string') {
    decimal = amount.trim()
  } else {
    return null
  }

  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(decimal)) return null
  const [whole, fraction = ''] = decimal.split('.')
  const wholeDigits = whole.replace(/^0+/, '') || '0'
  const fractionalDigits = fraction.replace(/0+$/, '')
  if (wholeDigits.length > 78) return null
  // viem rounds excess fractional precision, which is unsafe for transfers.
  if (fractionalDigits.length > decimals) return null
  const normalized = fractionalDigits ? `${wholeDigits}.${fractionalDigits}` : wholeDigits
  const baseUnits = parseUnits(normalized, decimals)
  if (baseUnits <= 0n || baseUnits > maxUint256) return null
  return { amount: formatUnits(baseUnits, decimals), baseUnits }
}

export interface TransferResult {
  transactionHash: string
  from: string
  to: string
  amount: string
  token: TransferToken
  network: string
}

/**
 * Transfer `amount` (human units) of `token` from an agent's CDP wallet to `to`.
 * Returns null when CDP is unconfigured, the agent has no wallet, inputs are
 * invalid, or the transfer fails.
 */
export async function transferFromAgent(
  agentId: string,
  to: string,
  amount: number | string,
  token: TransferToken = 'usdc'
): Promise<TransferResult | null> {
  if (!isCdpConfigured()) return null
  if (!isAddress(to)) {
    console.error('[agentkit] transfer: invalid recipient address', to)
    return null
  }
  if (!isTransferAgentSlug(agentId)) return null

  const parsed = parseTransferAmount(amount, token)
  if (!parsed) {
    console.error('[agentkit] transfer: invalid amount or token precision')
    return null
  }

  const account = await getCdpAccount(agentId)
  if (!account) return null

  try {
    const { transactionHash } = await account.transfer({
      to,
      amount: parsed.baseUnits,
      token,
      network: CDP_NETWORK_ID as Parameters<typeof account.transfer>[0]['network'],
    })
    return {
      transactionHash,
      from: account.address,
      to,
      amount: parsed.amount,
      token,
      network: CDP_NETWORK_ID,
    }
  } catch (err) {
    console.error('[agentkit] transfer failed', { agentId, to, amount, token }, err)
    return null
  }
}
