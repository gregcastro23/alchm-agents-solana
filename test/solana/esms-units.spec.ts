// @vitest-environment node

import { describe, expect, it } from 'vitest'

import {
  assertU128,
  assertU64,
  fromSolanaAtomsToLedger18,
  LEDGER_18_PER_SOLANA_ATOM,
  MAX_U128,
  MAX_U64,
  splitLedger18ForSolana,
  toBigIntStrict,
  toSolanaAtomsExact,
} from '@/lib/solana/esms'

describe('Lossless 18-dp Ledger ↔ 4-dp Solana ESMS Unit Boundary', () => {
  it('converts between 18-dp ledger and 4-dp Solana atoms without precision loss', () => {
    const oneWhole18 = 10n ** 18n
    expect(toSolanaAtomsExact(oneWhole18)).toBe(10_000n)
    expect(fromSolanaAtomsToLedger18(10_000n)).toBe(oneWhole18)

    const minSolanaAtomIn18 = LEDGER_18_PER_SOLANA_ATOM // 10^14 wei = 0.0001 ESMS
    expect(toSolanaAtomsExact(minSolanaAtomIn18)).toBe(1n)
    expect(fromSolanaAtomsToLedger18(1n)).toBe(minSolanaAtomIn18)
  })

  it('splits 18-dp amounts into atoms and unrepresentable dust so no remainder is silently dropped', () => {
    const ledger = 123_4567n * LEDGER_18_PER_SOLANA_ATOM + 987654321n
    const { atoms, dust } = splitLedger18ForSolana(ledger)
    expect(atoms).toBe(123_4567n)
    expect(dust).toBe(987654321n)
    expect(atoms * LEDGER_18_PER_SOLANA_ATOM + dust).toBe(ledger)
  })

  it('refuses non-exact narrowing in toSolanaAtomsExact', () => {
    expect(() => toSolanaAtomsExact(LEDGER_18_PER_SOLANA_ATOM + 1n)).toThrow(
      /is not representable at 4 decimals/
    )
  })

  it('explicitly rejects JS numbers even when safe integers', () => {
    expect(() => toBigIntStrict(42 as unknown)).toThrow(/not a JS number/)
    expect(() => assertU64(100 as unknown)).toThrow(/not a JS number/)
    expect(() => assertU128(100 as unknown)).toThrow(/not a JS number/)
  })

  it('enforces u64 and u128 integer bounds', () => {
    expect(assertU64('0')).toBe(0n)
    expect(assertU64(MAX_U64)).toBe(MAX_U64)
    expect(() => assertU64(MAX_U64 + 1n)).toThrow(/exceeds the Token-2022 u64 range/)
    expect(() => assertU64(-1n)).toThrow(/must not be negative/)

    expect(assertU128(MAX_U128)).toBe(MAX_U128)
    expect(() => assertU128(MAX_U128 + 1n)).toThrow(/exceeds the ledger u128 range/)
  })
})
