# Web3 Reckoning & Integration: Pentacles ↔ AlchmAgentsSolana (ASOL)

Canonical reconciliation of all Web3 subsystems between **AlchmAgentsSolana (ASOL)** (`5QheuqaicKvPPRFEoEXwaE5xaFp7gauvJCfsjpQv8WzD`) and **Pentacles** (`7MPHZUmxFcLQiqmhnfvgVtTsMRu7jHdmGzjZbKbECE5R`).

---

## 12-Subsystem Web3 Reckoning Matrix

| # | Subsystem | Pentacles | ASOL (Prior) | Canonical Chosen Option | ASOL Files Updated |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | **ESMS Issuance & Scale** | Retired on Solana; 18-dp ledger w/ lossless `BigInt` boundary (`src/web3/esms-units.js`) | Sole issuer (`asol_program`, 4-dp Token-2022) + `poolUnitsToAtoms` | **ASOL sole issuer (4-dp Token-2022)** + ported Pentacles lossless 18↔4 `BigInt` boundary | [`lib/solana/esms.ts`](../lib/solana/esms.ts) |
| 2 | **StarVault Yield Cap & Rate Updates** | Forward-only `yield_index` accumulator (`ACCUMULATOR_SCALE = 10^12`), infallible saturating checkpoint | Infallible saturating checkpoint, but global rate overwrite applied retroactively | **Pentacles forward-only `yield_index` + `index_snapshot`**; default mainnet cap `500` atoms (`0.05` ESMS/USDC/day) | [`programs/asol_program/src/constants.rs`](../programs/asol_program/src/constants.rs), [`state/staking.rs`](../programs/asol_program/src/state/staking.rs), [`instructions/staking/mod.rs`](../programs/asol_program/src/instructions/staking/mod.rs) |
| 3 | **StarVault Shares & Withdrawals** | 1:1 shares, unconditional `unstake_star_usdc(star_id, amount)` w/ `pool_delta`, `close_stake_position` | Pro-rata share math (`shares: u64`), no `close_stake_position` | **1:1 shares + `unstake_star(star_id, amount)`** + `close_stake_position` | [`programs/asol_program/src/instructions/staking/mod.rs`](../programs/asol_program/src/instructions/staking/mod.rs), [`lib.rs`](../programs/asol_program/src/lib.rs) |
| 4 | **StarVault Yield Claims & Events** | Accrues `accrued_cap`, no `claim_star_yield`; emits `StarActivated`, `StarStaked`, `StarUnstaked` | Has Ed25519 `claim_star_yield`, emitted no StarVault events, software `sha3` Merkle | **ASOL `claim_star_yield` + Pentacles `sol_keccak256` syscall + matching `#[event]`s** (`StarActivated`, `StarStaked`, `StarUnstaked`, `StarYieldClaimed`) | [`programs/asol_program/src/vectors.rs`](../programs/asol_program/src/vectors.rs), [`instructions/staking/mod.rs`](../programs/asol_program/src/instructions/staking/mod.rs) |
| 5 | **StarVault Admin & Authority** | `set_game_authority` rotation | Duplicate `StarVaultState.admin` (non-rotatable) vs `ProgramConfig.admin` (2-step) | **Unified on `ProgramConfig.admin`** (inherits 2-step `propose_admin` / `accept_admin`) | [`programs/asol_program/src/state/staking.rs`](../programs/asol_program/src/state/staking.rs), [`instructions/staking/mod.rs`](../programs/asol_program/src/instructions/staking/mod.rs) |
| 6 | **StarVault TypeScript Client & Vectors** | Sync `StarVault` builders (`src/web3/solana.js`), pinned JS/Rust leaf | Missing instruction builders (`S10`), no hex vector pin for yield (`S9`) | **Full browser-safe builders + pinned 143-byte `ASOL_STAR_YIELD_V1` vector** | [`lib/solana/star-vault.ts`](../lib/solana/star-vault.ts), [`lib/solana/vectors.ts`](../lib/solana/vectors.ts) |
| 7 | **Cross-App ESMS Relayers** | Blocked on `claim_mint_esms` + `VITE_SOLANA_RELAYER_URL` | Only internal `/api/shop/purchase` and `/api/esms/claim` | **Expose `/api/solana/redeem` (public Ed25519) & `/api/solana/claim-mint` (`hasInternalApiSecret`)** | [`lib/solana/redeem-relayer-handler.ts`](../lib/solana/redeem-relayer-handler.ts), [`app/api/solana/redeem/route.ts`](../app/api/solana/redeem/route.ts), [`lib/solana/claim-mint-relayer-handler.ts`](../lib/solana/claim-mint-relayer-handler.ts), [`app/api/solana/claim-mint/route.ts`](../app/api/solana/claim-mint/route.ts) |
| 8 | **Constellation AMM** | Simulated `dex-sim.js` (`src/web3/dex.js`) + Base Sepolia only | Live 6-pair Solana virtual-reserve AMM + server ephemeris + Lean 4 proofs | **ASOL Solana Constellation AMM** (`0..=5`, `/api/solana/amm-quote`, `/api/solana/amm-attestation`) | Existing ASOL AMM stack (canonical) |
| 9 | **KMS Signer & Mainnet Guards** | Refuses local keys if `caip2 === 'solana:mainnet-beta'` OR `NODE_ENV === 'production'`; errors if v0 signer missing | Refused only on `NODE_ENV === 'production'`; silent index-0 fallback on v0 | **Cluster-aware mainnet refusal + explicit missing-signer throw** | [`lib/solana/kms-signer.ts`](../lib/solana/kms-signer.ts) |
| 10 | **Cluster Registry & Genesis** | CAIP-2 IDs, published mainnet `cluster_domain`, devnet domain `null` | Checked genesis only on `mainnet-beta`; devnet domain unpublished in `network-config.ts` | **CAIP-2 + strict devnet & mainnet genesis assertions + published `ASOL_CLUSTER_DOMAINS`** | [`lib/solana/network-config.ts`](../lib/solana/network-config.ts) |
| 11 | **Compute Budget & Priority Fees** | `withComputeBudget`, `CU_LIMITS` incl. StarVault | Profiled `PROFILED_CU_LIMITS` for AMM/ESMS/persona | **Combined `PROFILED_CU_LIMITS` + `withComputeBudget`** | [`lib/solana/priority-fee.ts`](../lib/solana/priority-fee.ts) |
| 12 | **Squads v4 Governance & IDL** | `...52pcf` typo in `chains.js`; stale `src/idl/asol_program.json` | `...52pcf` typo in 3 files; pre-PR2 `asol_program.{json,ts}` | **Canonical `SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf` + synchronized IDL** | [`deployments/solana-mainnet.json`](../deployments/solana-mainnet.json), [`lib/solana/idl/asol_program.json`](../lib/solana/idl/asol_program.json), [`lib/solana/idl/asol_program.ts`](../lib/solana/idl/asol_program.ts) |

---

## Live Cross-App Relayer Contracts

### 1. `GET /api/solana/redeem`
Discovery endpoint (`Cache-Control: no-store`) returning:
```json
{
  "programId": "5QheuqaicKvPPRFEoEXwaE5xaFp7gauvJCfsjpQv8WzD",
  "cluster": "devnet | mainnet-beta | localnet",
  "caip2": "solana:devnet | solana:mainnet-beta | solana:localnet",
  "clusterDomain": "<64-char hex ProgramConfig.cluster_domain>",
  "esmsMints": {
    "spirit": "K5kwwomtWYydxJacA7bC5yUEW9TtEuVqBKBoqAWLmhQ",
    "essence": "3FcpToU7bj4sLD687uecbesEjzjxBfqYn2EcBXJKPaCf",
    "matter": "7naJZozLrknDF3dguAdEWn7Z4MviUkXitjhaAt57Vkb4",
    "substance": "6RY6ZG1eJQ2uEvpyA6XK74WyF1MpTYbw97hdhELqDUsa"
  },
  "squadsProgramId": "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf",
  "defaultStarVaultMaxRateAtomsPerUsdcDay": "500"
}
```

### 2. `POST /api/solana/redeem`
Public detached-signature relayer for `asol_program::redeem_for_esms`.
- **Body:** `{ holder: string, orderId: string (32-byte hex), amounts: [string, string, string, string], deadline: string, signature: string (base58 or 64-byte hex) }`
- **Checks:** Verifies Ed25519 signature over `ASOL_ESMS_REDEEM_V1 || programId || clusterDomain || holder || orderId || amounts[4] || deadline` against `ProgramConfig.cluster_domain`, enforces `deadline > now`, idempotently returns `200 { ok: true, orderId, alreadyProcessed: true }` if `OrderReceipt` exists, checks 4-dp Token-2022 balances, and sponsors `redeem_for_esms`.

### 3. `POST /api/solana/claim-mint`
Server-to-server `claim_mint_esms` relayer (`Authorization: Bearer <INTERNAL_API_SECRET | ALCHM_KITCHEN_SYNC_SECRET>` or `X-Internal-Secret` / `X-Sync-Secret`).
- **Body:** `{ claimId: string (32-byte hex), ledgerReferenceHash: string (32-byte hex), recipient: string (base58), amounts: [string, string, string, string] }`
- **Behavior:** Fails closed (`401`) without matching internal secret, checks `ClaimReceipt` idempotency (`200 { ok: true, claimId, alreadyProcessed: true }`), and mints 4-dp ESMS via ASOL's Cloud KMS signer.

---

## Pentacles Integration Handoff (XML)

```xml
<session_handoff target="Spacetimedbhackathon/Pentacles">
  <metadata>
    <source_repo>AlchmAgentsSolana</source_repo>
    <program_id>5QheuqaicKvPPRFEoEXwaE5xaFp7gauvJCfsjpQv8WzD</program_id>
    <squads_v4_program_id>SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf</squads_v4_program_id>
    <devnet_cluster_domain>8c7b9d1e2ddac483a34b84b67bc4e8982967f9a773061a5e6d72347149257899</devnet_cluster_domain>
    <mainnet_cluster_domain>992d8961206c925c44c003870eac1b9def922ccf52c5032f6c6d02b3bf9ad105</mainnet_cluster_domain>
    <default_star_vault_max_rate_atoms_per_usdc_day>500</default_star_vault_max_rate_atoms_per_usdc_day>
  </metadata>

  <completed_state do_not_reaudit="true">
    <item>ASOL StarVault upgraded to Pentacles forward-only yield_index, 1:1 shares, unstake_star(star_id, amount), close_stake_position, sol_keccak256 syscall, ProgramConfig.admin unification, and matching Anchor #[event] layouts.</item>
    <item>ASOL exposes GET/POST /api/solana/redeem and POST /api/solana/claim-mint relayer endpoints, plus updated lib/solana/idl/asol_program.{json,ts}.</item>
  </completed_state>

  <hard_invariants mandatory="true">
    <invariant>ASOL remains the sole ESMS issuer on Solana (4 decimals). Pentacles ledger stays 18 decimals; cross only via src/web3/esms-units.js.</invariant>
    <invariant>Mainnet StarVault operational cap: max_rate_atoms_per_usdc_day = 500 (0.0500 ESMS/USDC/day), matching Arc StarVault 5e16.</invariant>
    <invariant>Do not change GET /api/solana/health schema without bumping SOLANA_HEALTH_SCHEMA_VERSION across WTEN and ASOL.</invariant>
  </hard_invariants>

  <next_horizon_backlog>
    <task priority="P0" order="1" file="src/web3/wallet.js">
      Fix line 80 bug: replace `SOLANA_CHAIN.includes('mainnet')` (SOLANA_CHAIN is an object in src/web3/solana.js) with `SOLANA_CAIP2.includes('mainnet')`.
    </task>
    <task priority="P0" order="2" file="src/web3/chains.js">
      Fix SQUADS_V4_PROGRAM_ID typo `...52pcf` -> `SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf` (line 122), and set `ASOL_CLUSTER_DOMAINS[CAIP2.solanaDevnet] = '8c7b9d1e2ddac483a34b84b67bc4e8982967f9a773061a5e6d72347149257899'` (line 155).
    </task>
    <task priority="P1" order="3" file="feeder/bridge-service.ts">
      Wire `mintSolanaDestination` to POST `${ASOL_BASE_URL}/api/solana/claim-mint` with `Authorization: Bearer ${INTERNAL_API_SECRET || ALCHM_KITCHEN_SYNC_SECRET}` and body `{ claimId, ledgerReferenceHash, recipient, amounts }`.
    </task>
    <task priority="P1" order="4" file="src/web3/solana.js">
      Point `VITE_SOLANA_RELAYER_URL` at ASOL's `${ASOL_BASE_URL}/api/solana/redeem` (GET for clusterDomain/mints discovery, POST for detached Ed25519 redeem_for_esms settlement).
    </task>
    <task priority="P1" order="5" file="src/idl/asol_program.json">
      Copy updated IDL from `AlchmAgentsSolana/lib/solana/idl/asol_program.json`.
    </task>
    <task priority="P2" order="6" file="src/web3/dex.js">
      Replace `dex-sim.js` calls with ASOL Constellation AMM (6 canonical pairs 0..=5) via ASOL's `/api/solana/amm-quote` and `/api/solana/amm-attestation`.
    </task>
    <task priority="P2" order="7" file="programs/pentacles-solana/src/lib.rs">
      Initialize mainnet StarVault with `max_rate_atoms_per_usdc_day = 500` and hand upgrade/game authority to Squads v4 Vault (`SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf`, vaultIndex=1, 2-of-3 quorum).
    </task>
  </next_horizon_backlog>

  <verification_gates mandatory="true">
    <gate command="bun test tests/" />
    <gate command="bun run test:solana" />
  </verification_gates>
</session_handoff>
```
