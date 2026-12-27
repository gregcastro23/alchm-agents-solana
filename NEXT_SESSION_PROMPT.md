<session_handoff version="2.7.0" date="2026-12-27" engine="alchm-crucible">

  <metadata>
    <repository>alchm-agents-solana</repository>
    <base_branch commit="d3961f9f94491a6e3f8ab867a0605a06a1818b4e">main</base_branch>
    <baseline_seal sha256="de3ef144f175f458d4c2b6baa05b1a1a186ecd9fd07493fcc3cbe98089608fb3" health="49" />
    <hardware_profile>Apple Silicon / 16 GB Unified Memory</hardware_profile>
    <runtime_policy>Bun-strict (bun run ..., bunx ..., bun --bun run dev). Never invoke npm or npx. CLI: @alchm/crucible@0.1.1 (HackStation 8dc783e). Ports monitored: 3000 8000 8001.</runtime_policy>
  </metadata>

  <boot_sequence mandatory="true">
<step order="1" name="process_hygiene">Inspect active listeners (lsof -ti:3000 -ti:8000 -ti:8001; exit 1 means clean) and check git status -sb, git branch --show-current, and git worktree list.</step>
<step order="2" name="isolated_worktree">Use a fresh standalone clone outside ~/Desktop under ~/alchm-work/alchm-agents-solana/ from latest origin/main. Confirm alchm --version reports @alchm/crucible v0.1.1. The Desktop checkout has a Git-local Crucible executable in .git/crucible-bin; add that directory to PATH when running Crucible commands there.</step>
<step order="3" name="boot_brief">Run alchm brief --task &lt;ID&gt; instead of reading cold archives in .alchm/history/completed-tracks.xml.</step>
<step order="4" name="no_reaudit_rule">Do NOT re-audit or rewrite settled modules recorded inside completed_state (including merged PRs #118–#123, the verified production consciousness API, and Desktop Gate 4 parity) unless broken by new work. Keep SpacetimeDB Maincloud verification deferred until credits are restored.</step>
<step order="5" name="teardown_listeners">Terminate any spawned dev server or loopback SpacetimeDB instance before finishing so zero background listeners remain.</step>
</boot_sequence>

  <hard_invariants>
    <invariant id="static_ratchets" mandatory="true" tscErrors="0" eslintErrors="0" eslintWarnings="0" asAnyProduction="1898" asUnknownAsProduction="54" singleAsProduction="1681" nonNullBangProduction="179" wireJsonCastsProduction="59" jsonParseCastsProduction="14" unvalidatedRequestBodies="79" deadModules="1" untrackedSourceFiles="0">
      Committed baseline .alchm/baselines/crucible-baseline.json is machine-owned truth (seal de3ef144f175f458...). Never hand-edit it; lock improvements exclusively via alchm crucible ratchet.
      Live baseline snapshot: health=49/100, tscErrors=0, eslintErrors=0, eslintWarnings=0, asAnyProd=1898, asUnknownAsProd=54, singleAsProd=1681, nonNullBangProd=179, wireJsonProd=59, jsonParseProd=14, unvalidatedReqBodies=79, deadModules=1, untrackedSource=0.
    </invariant>
    <invariant id="vessel_contract_stability" mandatory="true">Keep lib/vessel/contract.ts additive-only and preserve Vessel/Pentacles separation invariants (I1-I7: Pentacles balances live only in Pentacles SpacetimeDB; no Pentacles ledger in ASOL).</invariant>
    <invariant id="high_risk_solana_escalation" mandatory="true">.alchm/config.json forces external council review on `Anchor.toml`, `Cargo.toml`, `programs/**`, `lib/vessel/contract.ts`, `app/api/**`, `backend/**`, `**/*.sql`, `.env*`, and `src/crucible/**`.</invariant>
    <invariant id="cache_gitignore" mandatory="true">Ignore .alchm/cache/, .alchm/runs/, and .alchm/workspaces.json; commit .alchm/baselines/, .alchm/history/, and .alchm/config.json.</invariant>
    <invariant id="secret_isolation" mandatory="true">Never expose API keys, INTERNAL_API_SECRET, ALCHM_KITCHEN_SYNC_SECRET, or signing keys to client bundles or commit artifacts; admin proxy routes fail closed (503) when secrets are unset.</invariant>
    <invariant id="thermodynamics_guards" mandatory="true">Preserve bun run check:no-fabricated-monica and bun run check:no-stray-kalchm gates; never fabricate Monica constants or stray Kalchm formulas.</invariant>
  </hard_invariants>

  <completed_state do_not_reaudit="true">
    <cold_archive path=".alchm/history/completed-tracks.xml" track_count="5" sha256="ce439d1883ccb0d356e76e5d8f8cbf24ba38f4a54ac60aa23e5a02e59ad3ab41" />
    <track id="static-boundaries-chart-council" name="Crucible Static Debt Slice 1: Chart Interpreter, Council and Saved Charts">
<item>PR #122 merged into main at 58fdffc after all four CI jobs passed (run 52165181268); the feature branch was deleted.</item>
<item>Added typed Zod wire contracts to the chart interpreter and planetary council routes. Invalid JSON, malformed planetary placements, invalid agent/session fields, and malformed chart imports are rejected before model calls. Valid current and previously stored numeric form values are normalized. The chart interpreter and council chat validate received response shapes, and the chart interpreter falls back safely when the council body is invalid.</item>
<item>Crucible measured unvalidated request bodies 89 to 87, response JSON casts 65 to 64, JSON.parse casts 16 to 14, production as-any assertions 1909 to 1905, and single production assertions 1697 to 1686. Health remains 49/100, with zero new diff violations and zero TypeScript, ESLint, migration or untracked-source findings. The full inventory contains 3037 files.</item>
<item>Regression tests reproduced 17 failures before the fixes. All 29 focused tests passed afterward; the full application suite passed 5877 tests (31 skipped), Solana unit tests passed 273 (1 skipped), and full TypeScript, ESLint, Monica and Kalchm checks passed.</item>
<item>The local Crucible heuristic review returned PASS, risk=high, local-only, zero blockers. Authenticated external review remains pending the operator-approved Google Cloud setup. Maincloud verification remains deferred until credits are restored.</item>
</track>
    <track id="static-boundaries-pentacles-api" name="Crucible Static Debt Slice 2: Pentacles War, Attachments and Personalized AI">
<item>PR #123 merged into main at d3961f9 after all four CI jobs passed (run 52174005407); the feature branch was deleted.</item>
<item>Pentacles War status, control, sweep evaluation, and preview responses are validated at the controller client. Malformed or unavailable responses mark the controller unavailable and disable its operations; stale polling responses cannot overwrite newer state. The administrative controller route shares the typed action contract.</item>
<item>Attachment creation and updates validate birth and moment dates, coordinates, rune values and costs, and permitted writable fields. Personalized AI updates and chat requests validate numeric, chart, message and context fields before database or provider calls. Previously supported numeric form strings, valid zero values, nullable fields, and partial updates remain supported.</item>
<item>Crucible measured unvalidated request bodies 87 to 83, response JSON casts 64 to 61, JSON.parse casts unchanged at 14, production as-any assertions 1905 to 1902, and single production assertions 1686 to 1684. Health remains 49/100, with zero new diff violations and zero TypeScript, ESLint, migration or untracked-source findings. The full inventory contains 3043 files.</item>
<item>Regression tests reproduced 36 failures before the fixes. All 79 focused tests passed afterward; the full application suite passed 5925 tests (31 skipped), Solana unit tests passed 273 (1 skipped), and application and Solana TypeScript, ESLint, Monica and Kalchm checks passed.</item>
<item>The local Crucible heuristic review returned PASS, risk=high, local-only, zero blockers. Authenticated external review remains pending the operator-approved Google Cloud setup. Maincloud verification remains deferred until credits are restored.</item>
</track>
    <track id="static-boundaries-yield-agents" name="Crucible Static Debt Slice 3: YieldHub, Shared Users, Dashboard and Evolution">
<item>YieldHub validates desktop session identity, modes, both site account snapshots, balance amounts, claim acknowledgements, and signed-link response shape. It clears unavailable balances and disables controls on failed refreshes, rejects stale refresh results, preserves genuine zero amounts and cooldown messages, and validates the existing session and signed-link producer outputs. The shared-users route validates the remote success envelope and every email, marking an invalid response degraded.</item>
<item>Dashboard performance updates accept only valid partial optimizer configurations, including positive integer concurrency. Evolution POST, PUT and PATCH validate action-specific inputs, nonblank messages, session IDs, lists of agent IDs and bounded coordinates before persistence or router work. Zero latitude and longitude are preserved. Bulk velocity and batch requests accept their required agent ID lists without a redundant singleton ID; existing full and named summary analyses remain supported.</item>
<item>Crucible measured unvalidated request bodies 83 to 79, response JSON casts 61 to 59, JSON.parse casts unchanged at 14, production as-any assertions 1902 to 1898, and single production assertions 1684 to 1681. Health remains 49/100, with zero new diff violations and zero TypeScript, ESLint, migration or untracked-source findings. The full inventory contains 3048 files.</item>
<item>Regression tests reproduced 52 failures before the fixes. All 99 focused tests passed afterward; the full application suite passed 5998 tests (31 skipped), Solana unit tests passed 273 (1 skipped), and application and Solana TypeScript, ESLint, Monica and Kalchm checks passed.</item>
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
        lib/planetary-api-client.ts
        app/desktop/page.tsx
        app/api/agents/scrabble-arena/route.ts
        app/api/agent-recommendations/route.ts
        app/api/agents/unified/route.ts
        lib/vessel/contract.ts
        app/api/
        components/
        hooks/useLiveConsciousness.ts
        src/handlers/agent-handler.ts
      </target_files>
      <worker_slice>static-debt-ratchet</worker_slice>
      <specification>Progress this work while Maincloud is deferred. The ratcheted scan starts at health=49, 3048 files, 2 blocker categories: 79 flagged request bodies and 73 unsafe JSON casts (59 response casts plus 14 JSON.parse casts). There are 1898 production as-any assertions, 54 chained assertions, 1681 single assertions, 179 non-null assertions, and one flagged orphan module. The chart interpreter, planetary council, saved chart, Pentacles War controller, attachment, personalized AI, YieldHub, shared-users, dashboard and evolution boundaries are completed. Start the next small verified slice by inspecting the planetary API client and desktop session response casts, and the Scrabble Arena, agent recommendations and unified agent request bodies, prioritizing runtime guards over scanner changes. Reuse the desktop yield contract where the desktop page consumes the same producer. Review the BYOK, Privy and admin user findings against their existing runtime guards and malformed-object handling. Distinguish validated consciousness proxies and the hook's internally serialized request key from real wire risks; do not weaken or suppress the scanners. Preserve zero TypeScript, ESLint, migration, and untracked-source gates and keep the Vessel contract additive-only. The retired Bun backend has two existing missing-service imports in routes/alchemy.ts and routes/kinetics.ts; keep its compiler debt separate from the deployed FastAPI service. The requested portability audit is clear; 32 pre-existing historical documents and notebooks still contain local path references. Use alchm brief --fix boundaries, alchm check --agent and alchm seal --agent to ratchet improvements. For high-risk changes, obtain an authorized external council verifier when configured; the previous Gemini attempt returned ProjectIdError.</specification>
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
