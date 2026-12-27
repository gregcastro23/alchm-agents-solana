<session_handoff version="2.5.0" date="2026-12-27" engine="alchm-crucible">

  <metadata>
    <repository>alchm-agents-solana</repository>
    <base_branch commit="20834f7cc1db641d2d0fd447d528047d63b45ebb">main</base_branch>
    <baseline_seal sha256="1004b40ccb7aad12364a5be56b161f9c8f7a61cec13060a2b1d0520aa8cbb744" health="49" />
    <hardware_profile>Apple Silicon / 16 GB Unified Memory</hardware_profile>
    <runtime_policy>Bun-strict (bun run ..., bunx ..., bun --bun run dev). Never invoke npm or npx. CLI: @alchm/crucible@0.1.1 (HackStation 8dc783e). Ports monitored: 3000 8000 8001.</runtime_policy>
  </metadata>

  <boot_sequence mandatory="true">
<step order="1" name="process_hygiene">Inspect active listeners (lsof -ti:3000 -ti:8000 -ti:8001; exit 1 means clean) and check git status -sb, git branch --show-current, and git worktree list.</step>
<step order="2" name="isolated_worktree">Use a fresh standalone clone outside ~/Desktop under ~/alchm-work/alchm-agents-solana/ from latest origin/main. Confirm alchm --version reports @alchm/crucible v0.1.1. The Desktop checkout has a Git-local Crucible executable in .git/crucible-bin; add that directory to PATH when running Crucible commands there.</step>
<step order="3" name="boot_brief">Run alchm brief --task &lt;ID&gt; instead of reading cold archives in .alchm/history/completed-tracks.xml.</step>
<step order="4" name="no_reaudit_rule">Do NOT re-audit or rewrite settled modules recorded inside completed_state (including merged PRs #118–#121, the verified production consciousness API, and Desktop Gate 4 parity) unless broken by new work. Keep SpacetimeDB Maincloud verification deferred until credits are restored.</step>
<step order="5" name="teardown_listeners">Terminate any spawned dev server or loopback SpacetimeDB instance before finishing so zero background listeners remain.</step>
</boot_sequence>

  <hard_invariants>
    <invariant id="static_ratchets" mandatory="true" tscErrors="0" eslintErrors="0" eslintWarnings="0" asAnyProduction="1905" asUnknownAsProduction="54" singleAsProduction="1686" nonNullBangProduction="179" wireJsonCastsProduction="64" jsonParseCastsProduction="14" unvalidatedRequestBodies="87" deadModules="1" untrackedSourceFiles="0">
      Committed baseline .alchm/baselines/crucible-baseline.json is machine-owned truth (seal 1004b40ccb7aad12...). Never hand-edit it; lock improvements exclusively via alchm crucible ratchet.
      Live baseline snapshot: health=49/100, tscErrors=0, eslintErrors=0, eslintWarnings=0, asAnyProd=1905, asUnknownAsProd=54, singleAsProd=1686, nonNullBangProd=179, wireJsonProd=64, jsonParseProd=14, unvalidatedReqBodies=87, deadModules=1, untrackedSource=0.
    </invariant>
    <invariant id="vessel_contract_stability" mandatory="true">Keep lib/vessel/contract.ts additive-only and preserve Vessel/Pentacles separation invariants (I1-I7: Pentacles balances live only in Pentacles SpacetimeDB; no Pentacles ledger in ASOL).</invariant>
    <invariant id="high_risk_solana_escalation" mandatory="true">.alchm/config.json forces external council review on `Anchor.toml`, `Cargo.toml`, `programs/**`, `lib/vessel/contract.ts`, `app/api/**`, `backend/**`, `**/*.sql`, `.env*`, and `src/crucible/**`.</invariant>
    <invariant id="cache_gitignore" mandatory="true">Ignore .alchm/cache/, .alchm/runs/, and .alchm/workspaces.json; commit .alchm/baselines/, .alchm/history/, and .alchm/config.json.</invariant>
    <invariant id="secret_isolation" mandatory="true">Never expose API keys, INTERNAL_API_SECRET, ALCHM_KITCHEN_SYNC_SECRET, or signing keys to client bundles or commit artifacts; admin proxy routes fail closed (503) when secrets are unset.</invariant>
    <invariant id="thermodynamics_guards" mandatory="true">Preserve bun run check:no-fabricated-monica and bun run check:no-stray-kalchm gates; never fabricate Monica constants or stray Kalchm formulas.</invariant>
  </hard_invariants>

  <completed_state do_not_reaudit="true">
    <cold_archive path=".alchm/history/completed-tracks.xml" track_count="3" sha256="5ea1e52491169afc29b473c4653319e17b0f14b0df078ad217805cc87efef71b" />
    <track id="asol-crucible-rollout" name="PRs #119 and #121: Crucible v1.1 Workflow and Desktop Gate 4 Parity">
<item>PR #119 merged at 64f0b88 and introduced the Crucible baseline, XML operating protocol, archived handoff, high-risk policy, cache exclusions, and managed pre-push gate.</item>
<item>PR #121 merged into main at 20834f7 after all four CI jobs passed (run 52014426154). Refreshed the sealed baseline with @alchm/crucible@0.1.1 from AlchmHackStation 8dc783e, including the Git-backed file inventory fix. The seal was captured after PR #120 at 6fcab33. Removed nine tracked Python bytecode files and verified the specified portability audit returned zero matches. The remote rollout branch and standalone rollout clone were deleted after merge.</item>
<item>Desktop main fast-forwarded to 20834f7 and matches origin/main. Removed the three authorized iCloud Git duplicate files, materialized remaining .git placeholders, and reran git fsck --no-dangling successfully. An iCloud-dataless tracked report was restored from its exact HEAD blob, with no content change. The requested duplicate audit is clear.</item>
<item>Desktop Gate 4 parity passed on Crucible v0.1.1: cold full verify 9995ms, incremental check 59ms, warm pre-push 57ms, scan health=49, files=3032, blockers=2, deps=ok. The OS-cache receipt stayed tier=full and treeKind=clean_head with seal a6f002d7448dc1038bfb7b69316cdf8d6155ace0da8ab66e57481d43e8c250bd. Git status was empty and no in-tree .alchm/cache existed.</item>
<item>External council review was authorized and attempted with Google Gemini CLI but returned ProjectIdError (auth-error, ESCALATE). The deterministic fallback passed the local gates with zero blocking findings. External review remains pending a configured, authorized Google Cloud project; the operator approved proceeding with local verification.</item>
<item>Previous Desktop working changes (one modified prompt and seven untracked files) are preserved byte-for-byte in local stash ecb7d9a8c788402b07093c8aaf3ec09bedafde6b on codex/fix-dev-consciousness. Keep the stash until its contents are intentionally needed.</item>
</track>
    <track id="pr-120-dev-consciousness" name="PR #120: Stabilize Next.js Development and Restore Consciousness API">
<item>PR #120 merged into main at 6fcab33. The real Node 22 and Turbopack development launcher uses a 4 GiB V8 heap and 3 GiB Turbopack memory target, preserving production Webpack. The actual local browser workload navigated homepage, Pentacles, profiles, conversation starters, gallery and on-demand GLB previews without recycling the server. Cold homepage navigation took 15.5 seconds and warm navigation 0.35 seconds.</item>
<item>FastAPI implements POST /api/consciousness/live and /api/consciousness/batch using Swiss Ephemeris and the canonical Kalchm and Monica engine. All 55 verified birth charts compute; 17 unverified charts remain unavailable. The 364 focused frontend tests, 36 Python consciousness and ephemeris tests, and all four CI jobs passed on 7f644db (run 51191807901).</item>
<item>Production Consciousness API verified on 2026-12-26 at 22:52 UTC: https://api.agents.alchm.kitchen/health returned HTTP 200 (healthy, planetary-agents-core) and POST /api/consciousness/batch returned HTTP 200 for Nikola Tesla and Albert Einstein. Both documented UTC natal charts returned finite birth/live Monica measurements with source swiss-ephemeris, physicsVersion esms-v2.0, and a shared batch timestamp; agentCount=2 and calculationTime=3ms. The production endpoint from PR #120 is available. The Railway connector required reauthentication, so the production deployment SHA was unavailable; the API itself was verified directly. Production gallery metric rendering remains a separate follow-up.</item>
<item>Maincloud live agent placement verification remains deferred until credits are restored.</item>
</track>
    <track id="static-boundaries-chart-council" name="Crucible Static Debt Slice 1: Chart Interpreter, Council and Saved Charts">
<item>Added typed Zod wire contracts to the chart interpreter and planetary council routes. Invalid JSON, malformed planetary placements, invalid agent/session fields, and malformed chart imports are rejected before model calls. Valid current and previously stored numeric form values are normalized. The chart interpreter and council chat validate received response shapes, and the chart interpreter falls back safely when the council body is invalid.</item>
<item>Crucible measured unvalidated request bodies 89 to 87, response JSON casts 65 to 64, JSON.parse casts 16 to 14, production as-any assertions 1909 to 1905, and single production assertions 1697 to 1686. Health remains 49/100, with zero new diff violations and zero TypeScript, ESLint, migration or untracked-source findings. The full inventory contains 3037 files.</item>
<item>Regression tests reproduced 17 failures before the fixes. All 29 focused tests passed afterward; the full application suite passed 5877 tests (31 skipped), Solana unit tests passed 273 (1 skipped), and full TypeScript, ESLint, Monica and Kalchm checks passed.</item>
<item>The local Crucible heuristic review returned PASS, risk=high, local-only, zero blockers. Authenticated external review remains pending the operator-approved Google Cloud setup. Maincloud verification remains deferred until credits are restored.</item>
</track>
  </completed_state>

  <next_horizon_backlog priority_ordered="true">
    <objective id="ASOL-MAINCLOUD-VERIFY" priority="P0" order="1" name="Verify Live SpacetimeDB Maincloud Feed (Deferred)">
<target_files>
lib/spacetime/config.ts
lib/pentacles/agent-identity.ts
lib/pentacles/agent-map-zones.ts
app/(app)/pentacles/pentacles-client.tsx
</target_files>
<worker_slice>maincloud-live-verify</worker_slice>
<specification>Deferred until SpacetimeDB Maincloud credits are restored. Once the database resumes, verify the real wss://maincloud.spacetimedb.com (cookingwithcastrollc) WebSocket feed and SQL identity/occupancy data across /, /gallery, /pentacles, and /agent/&lt;id&gt;. Confirm permanent identity binding for all 72 canonical identities, actual zone names and occupancy, clickable portraits that open the correct profiles, matching live zone badges, and on-demand 2D/3D previews. Preserve unavailable and disconnected states without inventing placements. Use the previously verified local loopback as a regression reference.</specification>
<acceptance_command>bunx vitest run test/pentacles/ test/agents/agent-preview-models.spec.ts test/agents/agent-profile-privacy.spec.ts</acceptance_command>
</objective>

    <objective id="ASOL-STATIC-RATCHET" priority="P1" order="2" name="Burn Down Crucible Static Debt Monotonically">
      <target_files>
        app/(app)/pentacles/war/pentacles-war-client.tsx
        app/api/personalized-ai/[id]/route.ts
        app/api/agent-attachments/route.ts
        lib/vessel/contract.ts
        app/api/
        components/
        hooks/useLiveConsciousness.ts
        src/handlers/agent-handler.ts
      </target_files>
      <worker_slice>static-debt-ratchet</worker_slice>
      <specification>Progress this work while Maincloud is deferred. The ratcheted scan starts at health=49, 3037 files, 2 blocker categories: 87 flagged request bodies and 78 unsafe JSON casts (64 response casts plus 14 JSON.parse casts). There are 1905 production as-any assertions, 54 chained assertions, 1686 single assertions, 179 non-null assertions, and one flagged orphan module. The chart interpreter, planetary council, and saved chart boundaries are completed. Start the next small verified slice by inspecting the Pentacles War controller response casts and genuinely unvalidated API bodies, prioritizing runtime guards over scanner changes. Distinguish validated consciousness proxies and the hook's internally serialized request key from real wire risks; do not weaken or suppress the scanners. Preserve zero TypeScript, ESLint, migration, and untracked-source gates and keep the Vessel contract additive-only. The retired Bun backend has two existing missing-service imports in routes/alchemy.ts and routes/kinetics.ts; keep its compiler debt separate from the deployed FastAPI service. The requested portability audit is clear; 32 pre-existing historical documents and notebooks still contain local path references. Use alchm brief --fix boundaries, alchm check --agent and alchm seal --agent to ratchet improvements. For high-risk changes, obtain an authorized external council verifier when configured; the previous Gemini attempt returned ProjectIdError.</specification>
      <acceptance_command>alchm check --agent &amp;&amp; alchm seal --agent &amp;&amp; bun run check:no-fabricated-monica &amp;&amp; bun run check:no-stray-kalchm</acceptance_command>
    </objective>

    <objective id="ASOL-RAILWAY-CONSCIOUSNESS" priority="P1" order="3" name="Production Gallery Consciousness Metrics Follow-up">
      <target_files>
        app/(app)/gallery/page.tsx
        hooks/useLiveConsciousness.ts
        lib/consciousness/agent-birth-chart.ts
      </target_files>
      <worker_slice>railway-consciousness-verify</worker_slice>
      <specification>The direct Railway batch API is verified and needs no repeat unless a regression appears. Verify the production gallery at https://agents.alchm.kitchen/gallery displays measured metrics for eligible verified charts and accurate unavailable states for the 17 unverified charts. If Railway access is restored, confirm the planetary agents service deployment SHA is 6fcab33 or a descendant. Keep Maincloud placement separate until its credits are restored.</specification>
      <acceptance_command>bunx vitest run test/thermodynamics/live-consciousness-hook.spec.tsx test/agents/consciousness-birth-chart.spec.ts</acceptance_command>
    </objective>

    <objective id="ASOL-MAINNET-GATE4" priority="P1" order="4" name="Execute Gate 4 Arweave Upload &amp; Mainnet Gates 8-9">
      <target_files>
        programs/asol_program/src/constants.rs
        scripts/metadata/upload-arweave-metadata.ts
        scripts/deploy/deploy-mainnet.sh
        scripts/deploy/init-mainnet.ts
        deployments/solana-mainnet.json
      </target_files>
      <worker_slice>solana-mainnet-gates</worker_slice>
      <specification>Execute Gate 4 live Arweave metadata upload, pin URIs in programs/asol_program/src/constants.rs, run Devnet dress rehearsal, and execute Gates 8 &amp; 9 Mainnet deployment (5QheuqaicKvPPRFEoEXwaE5xaFp7gauvJCfsjpQv8WzD), Squads v4 handoff, and remote bytecode verification.</specification>
      <acceptance_command>bun run test:solana</acceptance_command>
    </objective>
  </next_horizon_backlog>

  <verification_gates mandatory_before_commit="true">
<gate order="1" name="handoff_verify">alchm handoff verify</gate>
<gate order="2" name="crucible_check">alchm check --agent</gate>
<gate order="3" name="crucible_seal">alchm seal --agent</gate>
<gate order="4" name="cold_full_verify">alchm verify --no-cache --agent</gate>
<gate order="5" name="fast_check">alchm check --agent</gate>
<gate order="6" name="pre_push_verify">ALCHM_AGENT=1 alchm verify --pre-push --agent</gate>
<gate order="7" name="scan">alchm --agent</gate>
</verification_gates>

</session_handoff>
