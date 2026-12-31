<session_handoff version="2.10.0" date="2026-12-31" engine="alchm-crucible">

  <metadata>
    <repository>alchm-agents-solana</repository>
    <base_branch commit="5b5b95f0b81e0cff66a68b3cef9fb8d2a32a36cc">main</base_branch>
    <baseline_seal sha256="7c680171d8c11eafce03d92d952052747829e62002639c9b0d9df99a413b1a96" health="49" />
    <hardware_profile>Apple Silicon / 16 GB Unified Memory</hardware_profile>
    <runtime_policy>Bun-strict (bun run ..., bunx ..., bun --bun run dev). Never invoke npm or npx. CLI: @alchm/crucible@0.1.1 (HackStation 8dc783e). Ports monitored: 3000 8000 8001.</runtime_policy>
  </metadata>

  <boot_sequence mandatory="true">
<step order="1" name="process_hygiene">Inspect active listeners (lsof -ti:3000 -ti:8000 -ti:8001; exit 1 means clean) and check git status -sb, git branch --show-current, and git worktree list.</step>
<step order="2" name="isolated_worktree">Use a fresh standalone clone outside ~/Desktop under ~/alchm-work/alchm-agents-solana/ from latest origin/main. Confirm alchm --version reports @alchm/crucible v0.1.1. The Desktop checkout has a Git-local Crucible executable in .git/crucible-bin; add that directory to PATH when running Crucible commands there.</step>
<step order="3" name="boot_brief">Run alchm brief --task &lt;ID&gt; instead of reading cold archives in .alchm/history/completed-tracks.xml.</step>
<step order="4" name="no_reaudit_rule">Do NOT re-audit or rewrite settled modules recorded inside completed_state (including merged PRs #118–#126, the verified production consciousness API, and Desktop Gate 4 parity) unless broken by new work. Keep SpacetimeDB Maincloud verification deferred until credits are restored.</step>
<step order="5" name="teardown_listeners">Terminate any spawned dev server or loopback SpacetimeDB instance before finishing so zero background listeners remain.</step>
</boot_sequence>

  <hard_invariants>
    <invariant id="static_ratchets" mandatory="true" tscErrors="0" eslintErrors="0" eslintWarnings="0" asAnyProduction="1870" asUnknownAsProduction="51" singleAsProduction="1653" nonNullBangProduction="176" wireJsonCastsProduction="33" jsonParseCastsProduction="13" unvalidatedRequestBodies="66" deadModules="1" untrackedSourceFiles="0">
      Committed baseline .alchm/baselines/crucible-baseline.json is machine-owned truth (seal 7c680171d8c11eaf...). Never hand-edit it; lock improvements exclusively via alchm crucible ratchet.
      Live baseline snapshot: health=49/100, tscErrors=0, eslintErrors=0, eslintWarnings=0, asAnyProd=1870, asUnknownAsProd=51, singleAsProd=1653, nonNullBangProd=176, wireJsonProd=33, jsonParseProd=13, unvalidatedReqBodies=66, deadModules=1, untrackedSource=0.
    </invariant>
    <invariant id="vessel_contract_stability" mandatory="true">Keep lib/vessel/contract.ts additive-only and preserve Vessel/Pentacles separation invariants (I1-I7: Pentacles balances live only in Pentacles SpacetimeDB; no Pentacles ledger in ASOL).</invariant>
    <invariant id="high_risk_solana_escalation" mandatory="true">.alchm/config.json forces external council review on `Anchor.toml`, `Cargo.toml`, `programs/**`, `lib/vessel/contract.ts`, `app/api/**`, `backend/**`, `**/*.sql`, `.env*`, and `src/crucible/**`.</invariant>
    <invariant id="cache_gitignore" mandatory="true">Ignore .alchm/cache/, .alchm/runs/, and .alchm/workspaces.json; commit .alchm/baselines/, .alchm/history/, and .alchm/config.json.</invariant>
    <invariant id="secret_isolation" mandatory="true">Never expose API keys, INTERNAL_API_SECRET, ALCHM_KITCHEN_SYNC_SECRET, or signing keys to client bundles or commit artifacts; admin proxy routes fail closed (503) when secrets are unset.</invariant>
    <invariant id="thermodynamics_guards" mandatory="true">Preserve bun run check:no-fabricated-monica and bun run check:no-stray-kalchm gates; never fabricate Monica constants or stray Kalchm formulas.</invariant>
  </hard_invariants>

  <completed_state do_not_reaudit="true">
    <cold_archive path=".alchm/history/completed-tracks.xml" track_count="8" sha256="1efd0022fb664664c2e0142ceb8d2843962bee061c56aab0b5396429fce538a4" />
    <track id="static-boundaries-planetary-desktop-agents" name="Crucible Static Debt Slice 4: Planetary Client, Desktop and Unified Agent APIs">
<item>PR #125 merged into main at 5303e7e after all four CI jobs passed (run 52386253028); the feature branch was deleted.</item>
<item>All five planetary API client data responses now have Zod runtime parsers; single positions use the existing /api/planets/positions raw Swiss Ephemeris envelope. Batch positions must match the original ordered timestamps and requested planets, preserving nullable unsupported positions. The client validates finite ephemeris, houses, consciousness and available planet values. Local FastAPI TestClient requests returned HTTP 200 from all five actual ephemeris producers; the TypeScript client parsed all five captured bodies successfully using the real Swiss Ephemeris outputs.</item>
<item>Desktop reuses the shared yield-session schema, accepts the actual nullable web session token, removes the fabricated credential and balances on errors, marks missing sessions unavailable and gates premium unlocks pending validated balances. Hardware telemetry, model catalog trust fields and model verification are validated, and stale telemetry cannot overwrite newer samples.</item>
<item>Scrabble Arena validates distinct agent IDs, rounds within 1–20 and a safe integer seed, preserving zero and CORS on errors. Recommendation feedback accepts a nonblank message or nonempty structured object with a valid agent ID. Unified actions validate the actual FastAPI CRUD request shapes and chat inputs, preserve nested and legacy root precedence, verified identity, idempotency and existing admin/service authorization, and return 400 for bad requests before debits or provider calls.</item>
<item>Crucible measured unvalidated request bodies 79 to 76, response JSON casts 59 to 49, JSON.parse casts unchanged at 14, production as-any assertions 1898 to 1892, chained production assertions 54 to 53, and single production assertions 1681 to 1672. Health remains 49/100, with zero new diff violations and zero TypeScript, ESLint, migration or untracked-source findings. The full inventory contains 3054 files.</item>
<item>Regression tests reproduced 59 planetary and agent API failures and four desktop failures before the fixes. All 174 focused tests passed afterward; the full application suite passed 6075 tests (31 skipped), Solana unit tests passed 273 (1 skipped), and application and Solana TypeScript, ESLint, Monica and Kalchm checks passed.</item>
<item>The local Crucible heuristic review returned PASS, risk=high, local-only, zero blockers. Authenticated external council review remains pending operator-approved Google Cloud setup. Maincloud verification remains deferred until credits are restored.</item>
</track>
    <track id="static-boundaries-seal-feedback" name="Crucible Static Debt Slice 5: Omnichain Seal, Survey, Feed Cast, Feedback and Password Change">
<item>PR #126 merged into main at 5b5b95f after all four CI jobs passed (run 52393472942); the feature branch was deleted.</item>
<item>OmnichainSealPanel validates inspection, relay, wallet preparation and confirmation envelopes and rail receipts. Wallet preparation verifies the selected EVM network, canonical registry, exact register calldata, registration metadata binding and Solana PDA and commitment bytes before requesting signatures. The panel validates wallet account and transaction results and confirms transaction hashes match the signed proofs, preserves valid partial receipts and correctly labels incomplete rail outcomes. A real server-produced preparation passes the client validator with no external transaction calls.</item>
<item>Consciousness survey requests validate birth information, known question IDs, response types/options/ranges, duplicates, confidence, time spent and horoscope structures, including safe object keys. Partial valid surveys and zero time remain supported. The downstream birth-chart calculation requires planetary data, so missing or malformed horoscope data now returns 400 before any database writes; the actual local generated horoscope passes the parser.</item>
<item>Feed cast validates distinct agent IDs, known Jing moves, nonempty event IDs and boolean broadcast before SSE or provider work. Feedback accepts both the categorized modal and Monica route forms, maps zero-star input to unrated, validates category, message, metadata and URL, and attributes feedback to the authenticated session when available. Password changes validate literal strings and reject new passwords exceeding bcrypt's 72 UTF-8 byte capacity before database or hashing work, preserving valid whitespace and the existing identity gate.</item>
<item>Crucible measured unvalidated request bodies 76 to 72, response JSON casts 49 to 42, JSON.parse casts unchanged at 14, production as-any assertions 1892 to 1877, chained assertions 53 to 51, single assertions 1672 to 1661, and non-null assertions 179 to 177. Health remains 49/100, with zero new diff violations and zero TypeScript, ESLint, migration or untracked-source findings. The full inventory contains 3058 files.</item>
<item>Regression tests reproduced 37 API failures and 14 seal panel failures before the fixes. All 162 focused tests passed afterward; the full application suite passed 6152 tests (31 skipped), Solana unit tests passed 273 (1 skipped), and application and Solana TypeScript, ESLint, Monica and Kalchm checks passed.</item>
<item>The local Crucible heuristic review returned PASS, risk=high, local-only, zero blockers. Authenticated external council review remains pending the operator-approved Google Cloud setup. Maincloud verification remains deferred until credits are restored.</item>
</track>
    <track id="static-boundaries-notifications-rag-natal" name="Crucible Static Debt Slice 6: Notifications, RAG, LangChain and Natal Transit Client Boundaries">
<item>Notifications validates type-specific metadata and single versus bulk read updates before persistence or outbound delivery, preserves explicit false and zero values and nested JSON, scopes updates to the authenticated user and escapes HTML email content.</item>
<item>RAG cache invalidation accepts an explicit agent or clear-all action, preserves mandatory audit and rejects invalid ChromaDB counters or a mismatched returned agent while preserving the successful in-memory result. Analytics and feedback validate required payload fields, database-compatible counts, nested JSON, nullable ratings and comments, source metadata and admin read filters (1–1000 records per page). Persisted feedback capability IDs are accepted only from a successful validated analytics response. Existing anonymous/session/service identity and operational redaction are preserved.</item>
<item>LangChain validates model, temperature, identifiers, nonblank queries and history before token spending or provider work. Natal-transits validates placements, coordinates, years and ISO dates, bounds an explicit range to at most 366 daily samples and the chart to 100 placements, uses the existing local solar approximation instead of a silent zero-degree fallback, labels its ephemeris source and preserves independent date snapshots. The recommendations widget validates scores, reasons, identifiers and response success, keeps genuine zeros, rejects stale requests and shows unavailable data on malformed refreshes.</item>
<item>Crucible measured unvalidated request bodies 72 to 66, response JSON casts 42 to 33, JSON.parse casts 14 to 13, production as-any assertions 1877 to 1870, chained assertions unchanged at 51, single assertions 1661 to 1653, and non-null assertions 177 to 176. Health remains 49/100, with zero new diff violations and zero TypeScript, ESLint, migration or untracked-source findings. The full inventory contains 3062 files.</item>
<item>All 129 focused tests passed; the full application suite passed 6230 tests (31 skipped), Solana unit tests passed 273 (1 skipped), and application and Solana TypeScript, ESLint, Monica and Kalchm checks passed. The final natal source and date-snapshot change passed the 60 route tests and both thermodynamic guards.</item>
<item>The local Crucible heuristic review returned PASS, risk=high, local-only, zero blockers. Authenticated external council review remains pending the operator-approved Google Cloud setup. Maincloud verification remains deferred until credits are restored.</item>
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
        app/api/account/byok/route.ts
        app/api/account/privy/route.ts
        app/api/admin/users/[userId]/route.ts
        app/api/agents/[slug]/wallet/transfer/route.ts
        app/api/agents/generate-avatar/route.ts
        app/api/agents/post-image/route.ts
        app/api/monica-agent/train-alchemical/route.ts
        app/api/planetary-sync/route.ts
        app/api/temporal-grimoire/route.ts
        components/alchemy/DuelChat.tsx
        components/alchemy/SynastryAssembly.tsx
        components/cosmic-agents/council-feed-client.tsx
        lib/vessel/contract.ts
        app/api/
        components/
        hooks/useLiveConsciousness.ts
        src/handlers/agent-handler.ts
      </target_files>
      <worker_slice>static-debt-ratchet</worker_slice>
      <specification>Progress this work while Maincloud is deferred. The ratcheted scan starts at health=49, 3062 files, 2 blocker categories: 66 flagged request bodies and 46 unsafe JSON casts (33 response casts plus 13 JSON.parse casts). There are 1870 production as-any assertions, 51 chained assertions, 1653 single assertions, 176 non-null assertions, and one flagged orphan module. Notifications, RAG cache, analytics and feedback, LangChain agent, natal-transits and the recommendations widget are now completed, in addition to the previously sealed slices. Review flagged BYOK, Privy, admin user, agent wallet transfer, avatar generation and post-image request bodies against their existing runtime guards and malformed-object handling. Prioritize the remaining unsafe casts in Monica training, planetary sync, temporal-grimoire and the alchemy or council client response boundaries. Distinguish validated consciousness proxies and the hook's internally serialized request key from real wire risks; do not weaken or suppress the scanners. Preserve zero TypeScript, ESLint, migration, and untracked-source gates and keep the Vessel contract additive-only. Treat wallet, Solana and other economy mutations as high risk, preserving authentication, authorization and idempotency. The retired Bun backend has two existing missing-service imports in routes/alchemy.ts and routes/kinetics.ts; keep its compiler debt separate from the deployed FastAPI service. The requested portability audit is clear; 32 pre-existing historical documents and notebooks still contain local path references. Use alchm brief --fix boundaries, alchm check --agent and alchm seal --agent to ratchet improvements. For high-risk changes, obtain an authorized external council verifier when configured; the previous Gemini attempt returned ProjectIdError.</specification>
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
