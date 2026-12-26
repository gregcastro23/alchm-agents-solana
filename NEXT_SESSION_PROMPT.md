<session_handoff version="2.3.0" date="2026-12-26" engine="alchm-crucible">

  <metadata>
    <repository>alchm-agents-solana</repository>
    <base_branch commit="6fcab33ef60eb4536b9c63850adf40aa79adbdcd">main</base_branch>
    <baseline_seal sha256="a6f002d7448dc1038bfb7b69316cdf8d6155ace0da8ab66e57481d43e8c250bd" health="49" />
    <hardware_profile>Apple Silicon / 16 GB Unified Memory</hardware_profile>
    <runtime_policy>Bun-strict (bun run ..., bunx ..., bun --bun run dev). Never invoke npm or npx. CLI: @alchm/crucible@0.1.1 (HackStation 8dc783e). Ports monitored: 3000 8000 8001.</runtime_policy>
  </metadata>

  <boot_sequence mandatory="true">
<step order="1" name="process_hygiene">Inspect active listeners (lsof -ti:3000 -ti:8000 -ti:8001; exit 1 means clean) and check git status -sb, git branch --show-current, and git worktree list.</step>
<step order="2" name="isolated_worktree">Use a fresh standalone clone outside ~/Desktop under ~/alchm-work/alchm-agents-solana/ from latest origin/main. Confirm alchm --version reports @alchm/crucible v0.1.1.</step>
<step order="3" name="boot_brief">Run alchm brief --task &lt;ID&gt; instead of reading cold archives in .alchm/history/completed-tracks.xml.</step>
<step order="4" name="no_reaudit_rule">Do NOT re-audit or rewrite settled modules recorded inside completed_state (including merged PR #118 at 05fa10ac) unless broken by new work; keep SpacetimeDB Maincloud verification deferred until credits are restored.</step>
<step order="5" name="teardown_listeners">Terminate any spawned dev server or loopback SpacetimeDB instance before finishing so zero background listeners remain.</step>
</boot_sequence>

  <hard_invariants>
    <invariant id="static_ratchets" mandatory="true" tscErrors="0" eslintErrors="0" eslintWarnings="0" asAnyProduction="1909" asUnknownAsProduction="54" singleAsProduction="1697" nonNullBangProduction="179" wireJsonCastsProduction="65" jsonParseCastsProduction="16" unvalidatedRequestBodies="89" deadModules="1" untrackedSourceFiles="0">
      Committed baseline .alchm/baselines/crucible-baseline.json is machine-owned truth (seal a6f002d7448dc103...). Never hand-edit it; lock improvements exclusively via alchm crucible ratchet.
      Live baseline snapshot: health=49/100, tscErrors=0, eslintErrors=0, eslintWarnings=0, asAnyProd=1909, asUnknownAsProd=54, singleAsProd=1697, nonNullBangProd=179, wireJsonProd=65, jsonParseProd=16, unvalidatedReqBodies=89, deadModules=1, untrackedSource=0.
    </invariant>
    <invariant id="vessel_contract_stability" mandatory="true">Keep lib/vessel/contract.ts additive-only and preserve Vessel/Pentacles separation invariants (I1-I7: Pentacles balances live only in Pentacles SpacetimeDB; no Pentacles ledger in ASOL).</invariant>
    <invariant id="high_risk_solana_escalation" mandatory="true">.alchm/config.json forces external council review on `Anchor.toml`, `Cargo.toml`, `programs/**`, `lib/vessel/contract.ts`, `app/api/**`, `backend/**`, `**/*.sql`, `.env*`, and `src/crucible/**`.</invariant>
    <invariant id="cache_gitignore" mandatory="true">Ignore .alchm/cache/, .alchm/runs/, and .alchm/workspaces.json; commit .alchm/baselines/, .alchm/history/, and .alchm/config.json.</invariant>
    <invariant id="secret_isolation" mandatory="true">Never expose API keys, INTERNAL_API_SECRET, ALCHM_KITCHEN_SYNC_SECRET, or signing keys to client bundles or commit artifacts; admin proxy routes fail closed (503) when secrets are unset.</invariant>
    <invariant id="thermodynamics_guards" mandatory="true">Preserve bun run check:no-fabricated-monica and bun run check:no-stray-kalchm gates; never fabricate Monica constants or stray Kalchm formulas.</invariant>
  </hard_invariants>

  <completed_state do_not_reaudit="true">
    <cold_archive path=".alchm/history/completed-tracks.xml" track_count="2" sha256="2235dc831506ed2faba72b264b7d311e3240167b103e628ebee56e2584847eda" />
    <track id="dec-22-production-checkpoint" name="Dec 22 Production Checkpoint &amp; Loopback Verification">
<item>Production deployment dpl_CmNUrtgAmMSeuDg9m5cniBPgQb2T verified READY on https://agents.alchm.kitchen (HTTP 200 for /, /gallery, /agent/nikola-tesla-1856, /pentacles, Tesla GLB; /api/agents returning 72 canonical historical agents; Leonardo search, portrait, and GLB preview verified).</item>
<item>Fallback loopback SpacetimeDB 2.10.0 verification passed 72/72 permanent identities, 11 seated records across 10 zones, impostor isolation, and rename resilience.</item>
<item>SpacetimeDB Maincloud (https://maincloud.spacetimedb.com/v1/database/cookingwithcastrollc/sql) returned HTTP 503 (database is paused); live Maincloud verification explicitly deferred until credits are restored.</item>
</track>
    <track id="asol-crucible-rollout" name="Alchm Crucible v1.1.1 Rollout">
<item>Rolled out Alchm Crucible v1.1.1 in isolated worktree: updated .gitignore (unignored AGENTS.md; ignored .alchm/cache/, .alchm/runs/, .alchm/workspaces.json), added .alchm/config.json high-risk policy, initialized sealed portable .alchm/baselines/crucible-baseline.json, upgraded NEXT_SESSION_PROMPT.md to verified portable XML with cold archive .alchm/history/completed-tracks.xml, added XML AGENTS.md, prepended Crucible v1.1 protocol to CLAUDE.md, and installed managed pre-push hook via alchm hooks install.</item>
</track>
    <track id="pr-120-dev-consciousness" name="PR #120: Stabilize Next.js Development and Restore Consciousness API">
<item>PR #120 merged into main at 6fcab33. The real Node 22 and Turbopack development launcher uses a 4 GiB V8 heap and 3 GiB Turbopack memory target, preserving production Webpack. The actual local browser workload navigated homepage, Pentacles, profiles, conversation starters, gallery and on-demand GLB previews without recycling the server. Cold homepage navigation took 15.5 seconds and warm navigation 0.35 seconds.</item>
<item>FastAPI implements POST /api/consciousness/live and /api/consciousness/batch using Swiss Ephemeris and the canonical Kalchm and Monica engine. All 55 verified birth charts compute; 17 unverified charts remain unavailable. The 364 focused frontend tests, 36 Python consciousness and ephemeris tests, and all four CI jobs passed on 7f644db (run 51191807901).</item>
<item>Production verification remains pending against the Railway planetary agents deployment and SpacetimeDB Maincloud remains deferred until credits are restored.</item>
</track>
  </completed_state>

  <next_horizon_backlog priority_ordered="true">
    <objective id="ASOL-RAILWAY-CONSCIOUSNESS" priority="P0" order="1" name="Verify Production Consciousness Batch API">
<target_files>
backend/consciousness_live.py
backend/main.py
lib/consciousness/agent-birth-chart.ts
</target_files>
<worker_slice>railway-consciousness-verify</worker_slice>
<specification>Confirm Railway project passionate-vibrancy, service planetary agents, root backend, has deployed main at 6fcab33 or a descendant. Test production https://api.agents.alchm.kitchen/api/consciousness/batch with a documented UTC birth chart and verify the gallery metrics on https://agents.alchm.kitchen/gallery. Preserve accurate unavailable states for unverified charts. Maincloud placement remains deferred.</specification>
<acceptance_command>cd backend &amp;&amp; python -m pytest tests/test_consciousness_routes.py</acceptance_command>
</objective>

    <objective id="ASOL-MAINCLOUD-VERIFY" priority="P0" order="2" name="Verify Live SpacetimeDB Maincloud Feed (Deferred)">
<target_files>
lib/spacetime/config.ts
lib/pentacles/agent-identity.ts
lib/pentacles/agent-map-zones.ts
app/(app)/pentacles/pentacles-client.tsx
</target_files>
<worker_slice>maincloud-live-verify</worker_slice>
<specification>Deferred until SpacetimeDB Maincloud credits are restored. Verify live wss://maincloud.spacetimedb.com (cookingwithcastrollc) WebSocket feed across /, /gallery, /pentacles, and /agent/&lt;id&gt;, confirming permanent identity binding, zone badges, and on-demand 3D previews.</specification>
<acceptance_command>bunx vitest run test/pentacles/</acceptance_command>
</objective>

    <objective id="ASOL-MAINNET-GATE4" priority="P1" order="3" name="Execute Gate 4 Arweave Upload &amp; Mainnet Gates 8-9">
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

    <objective id="ASOL-STATIC-RATCHET" priority="P2" order="4" name="Burn Down Baselined Static Debt Monotonically">
      <target_files>
        lib/vessel/contract.ts
        app/api/
        components/
      </target_files>
      <worker_slice>static-debt-ratchet</worker_slice>
      <specification>Burn down baselined TypeScript, ESLint, unsafe cast (asAnyProduction=1909, asUnknownAsProduction=54), and wire-boundary debt (wireJsonCastsProduction=65, jsonParseCastsProduction=16, unvalidatedRequestBodies=89) monotonically via alchm check --agent and alchm seal --agent. Distinguish validated proxy bodies (including consciousness batch/live, where FastAPI validates the data) and explicit runtime guards from genuinely unvalidated inputs before modifying routes.</specification>
      <acceptance_command>alchm seal --agent</acceptance_command>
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
