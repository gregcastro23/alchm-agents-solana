<session_handoff version="2.2.0" date="2026-12-22" engine="alchm-crucible">

  <metadata>
    <repository>alchm-agents-solana</repository>
    <base_branch commit="745e9a4ff6ba612ca7d7163844b763e6c6991853">main</base_branch>
    <baseline_seal sha256="721cd5581ff8dfe07ea26acfe2a168a95354d1979d2a64a0069a0eeb93d0d9b0" health="49" />
    <hardware_profile>Apple Silicon M5 / 16 GB Unified Memory</hardware_profile>
    <runtime_policy>Bun-strict (bun run ..., bunx ..., bun --bun run dev). Never invoke npm or npx. Global CLI: alchm (PATH-resolved). Ports monitored: 3000 8000 8001.</runtime_policy>
  </metadata>

<boot_sequence mandatory="true">
<step order="1" name="process_hygiene">Inspect active listeners (lsof -ti:3000 -ti:8000 -ti:8001; exit 1 means clean) and check git status -sb, git branch --show-current, and git worktree list.</step>
<step order="2" name="isolated_worktree">Place heavy feature worktrees outside ~/Desktop under ~/alchm-work/AlchmAgentsSolana/ via alchm worktree create &lt;slug&gt; --base origin/main.</step>
<step order="3" name="boot_brief">Run alchm brief --task &lt;ID&gt; instead of reading cold archives in .alchm/history/completed-tracks.xml.</step>
<step order="4" name="no_reaudit_rule">Do NOT re-audit or rewrite settled modules recorded inside completed_state (including merged PR #118 at 05fa10ac) unless broken by new work; keep SpacetimeDB Maincloud verification deferred until credits are restored.</step>
<step order="5" name="teardown_listeners">Terminate any spawned dev server or loopback SpacetimeDB instance before finishing so zero background listeners remain.</step>
</boot_sequence>

<hard_invariants>
<invariant id="static_ratchets" mandatory="true" tscErrors="0" eslintErrors="0" eslintWarnings="0" asAnyProduction="1910" asUnknownAsProduction="54" singleAsProduction="1696" nonNullBangProduction="179" wireJsonCastsProduction="65" jsonParseCastsProduction="15" unvalidatedRequestBodies="89" deadModules="1" untrackedSourceFiles="0">
Committed baseline .alchm/baselines/crucible-baseline.json is machine-owned truth (seal 721cd5581ff8dfe0...). Never hand-edit it; lock improvements exclusively via alchm crucible ratchet.
Live baseline snapshot: health=49/100, tscErrors=0, eslintErrors=0, eslintWarnings=0, asAnyProd=1910, asUnknownAsProd=54, singleAsProd=1696, nonNullBangProd=179, wireJsonProd=65, jsonParseProd=15, unvalidatedReqBodies=89, deadModules=1, untrackedSource=0.
</invariant>
<invariant id="vessel_contract_stability" mandatory="true">Keep lib/vessel/contract.ts additive-only and preserve Vessel/Pentacles separation invariants (I1-I7: Pentacles balances live only in Pentacles SpacetimeDB; no Pentacles ledger in ASOL).</invariant>
<invariant id="high_risk_solana_escalation" mandatory="true">.alchm/config.json forces external council review on `Anchor.toml`, `Cargo.toml`, `programs/**`, `lib/vessel/contract.ts`, `app/api/**`, `backend/**`, `**/*.sql`, `.env*`, and `src/crucible/**`.</invariant>
<invariant id="cache_gitignore" mandatory="true">Ignore .alchm/cache/, .alchm/runs/, and .alchm/workspaces.json; commit .alchm/baselines/, .alchm/history/, and .alchm/config.json.</invariant>
<invariant id="secret_isolation" mandatory="true">Never expose API keys, INTERNAL_API_SECRET, ALCHM_KITCHEN_SYNC_SECRET, or signing keys to client bundles or commit artifacts; admin proxy routes fail closed (503) when secrets are unset.</invariant>
<invariant id="thermodynamics_guards" mandatory="true">Preserve bun run check:no-fabricated-monica and bun run check:no-stray-kalchm gates; never fabricate Monica constants or stray Kalchm formulas.</invariant>
</hard_invariants>

<completed_state do_not_reaudit="true">
<cold_archive path=".alchm/history/completed-tracks.xml" track_count="1" sha256="dcd559cdcf023452de804e966297824cbfecb51981895a1d2262abe462618a7c" />
<track id="pr-118-historical-profiles-3d" name="PR #118: Historical Agent Profiles and Inline 3D Court Previews">
<item>Squash-merged to main at 05fa10ac1a4d9dddc8e34e2ce5d374c3f556770b (Dec 19, 2026) with all four CI jobs passing.</item>
<item>Delivered historical bios, conversation starters populating editable drafts, expandable 2D portraits/cameos, on-demand inline 3D Court previews for all 71 Court agents (`public/avatars/court/*.glb`, 30s timeout + portrait fallback + retry), Pentacles map live seated/queued agents and expandable zone rosters, permanent SpacetimeDB identities (Identity::from_claims("pentacles:agent", agentId)) for all 71 Court agents + greg-castro-1991, Monica gauge null-vs-zero rendering fix, and 309 focused tests passing.</item>

</track>
    <track id="dec-22-production-checkpoint" name="Dec 22 Production Checkpoint &amp; Loopback Verification">
<item>Production deployment dpl_CmNUrtgAmMSeuDg9m5cniBPgQb2T verified READY on https://agents.alchm.kitchen (HTTP 200 for /, /gallery, /agent/nikola-tesla-1856, /pentacles, Tesla GLB; /api/agents returning 72 canonical historical agents; Leonardo search, portrait, and GLB preview verified).</item>
<item>Fallback loopback SpacetimeDB 2.10.0 verification passed 72/72 permanent identities, 11 seated records across 10 zones, impostor isolation, and rename resilience.</item>
<item>SpacetimeDB Maincloud (https://maincloud.spacetimedb.com/v1/database/cookingwithcastrollc/sql) returned HTTP 503 (database is paused); live Maincloud verification explicitly deferred until credits are restored.</item>
</track>
    <track id="asol-crucible-rollout" name="Alchm Crucible v1.1.1 Rollout">
<item>Rolled out Alchm Crucible v1.1.1 in isolated worktree: updated .gitignore (unignored AGENTS.md; ignored .alchm/cache/, .alchm/runs/, .alchm/workspaces.json), added .alchm/config.json high-risk policy, initialized sealed portable .alchm/baselines/crucible-baseline.json, upgraded NEXT_SESSION_PROMPT.md to verified portable XML with cold archive .alchm/history/completed-tracks.xml, added XML AGENTS.md, prepended Crucible v1.1 protocol to CLAUDE.md, and installed managed pre-push hook via alchm hooks install.</item>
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
<specification>Deferred until SpacetimeDB Maincloud credits are restored. Verify live wss://maincloud.spacetimedb.com (cookingwithcastrollc) WebSocket feed across /, /gallery, /pentacles, and /agent/&lt;id&gt;, confirming permanent identity binding, zone badges, and on-demand 3D previews.</specification>
<acceptance_command>bunx vitest run test/pentacles/</acceptance_command>
</objective>

    <objective id="ASOL-MAINNET-GATE4" priority="P1" order="2" name="Execute Gate 4 Arweave Upload &amp; Mainnet Gates 8-9">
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

    <objective id="ASOL-STATIC-RATCHET" priority="P2" order="3" name="Burn Down Baselined Static Debt Monotonically">
      <target_files>
        lib/vessel/contract.ts
        app/api/
        components/
      </target_files>
      <worker_slice>static-debt-ratchet</worker_slice>
      <specification>Burn down baselined TypeScript, ESLint, unsafe cast (asAnyProduction=1910, asUnknownAsProduction=54), and wire-boundary debt (wireJsonCastsProduction=65, jsonParseCastsProduction=15, unvalidatedRequestBodies=89) monotonically via alchm check --agent and alchm seal --agent.</specification>
      <acceptance_command>alchm seal --agent</acceptance_command>
    </objective>

</next_horizon_backlog>

<verification_gates mandatory_before_commit="true">
<gate order="1" name="handoff_verify">alchm handoff verify</gate>
<gate order="2" name="crucible_check">alchm check --agent</gate>
<gate order="3" name="crucible_seal">alchm seal --agent</gate>
<gate order="4" name="pre_push_verify">alchm verify --pre-push --agent</gate>
</verification_gates>

</session_handoff>
