<agent_operating_protocol repo="AlchmAgentsSolana" engine="alchm-crucible" version="1.1.0">
<runtime_policy mandatory="true">
<package_manager>Bun-strict (`bun run ...`, `bunx ...`, `bun --bun run dev`). Never invoke `npm` or `npx`.</package_manager>
<port_hygiene>Check and clear ports `3000`, `8000`, and `8001` (`lsof -ti:3000 -ti:8000 -ti:8001`) before starting servers; terminate spawned dev servers and loopback SpacetimeDB instances before finishing.</port_hygiene>
<hardware_budget>Apple Silicon M5 / 16 GB unified memory. Avoid concurrent builds or browsers during full scans.</hardware_budget>
</runtime_policy>

<crucible_workflow mandatory="true">
<step order="1" name="boot_brief">Run `alchm brief --task &lt;ID&gt;` (&lt;1,200 tokens) instead of reading cold archives in `.alchm/history/completed-tracks.xml`.</step>
<step order="2" name="isolate_worktree">For heavy multi-file work, run `alchm worktree create &lt;slug&gt; --base origin/main` (places worktree under `~/alchm-work/AlchmAgentsSolana/`, outside iCloud `~/Desktop`).</step>
<step order="3" name="fast_inner_loop">During edits, run `alchm check --agent` (docs-only fast path, diffGuard, changed-file eslint, incremental tsc, tree-hash receipt cache).</step>
<step order="4" name="risk_gated_crosscheck">Before sealing, run `alchm crosscheck --agent` (uses `$0.00` local verifier on low-risk diffs; escalates to external council on `.alchm/**`, `src/crucible/**`, `Anchor.toml`, `Cargo.toml`, `programs/**`, `lib/vessel/contract.ts`, `app/api/**`, `backend/**`, `**/*.sql`, `.env*`, or &gt;150 lines).</step>
<step order="5" name="atomic_seal">Close out with `alchm seal --agent` (enforces clean-tree HEAD receipt, monotonic ratchet, and cold-archiving XML `NEXT_SESSION_PROMPT.md` verification).</step>
<step order="6" name="pre_push_hook">Keep `.husky/pre-push` managed via `alchm hooks install` so non-interactive clients include `$HOME/.bun/bin` and run `ALCHM_AGENT=1 alchm verify --pre-push --agent`.</step>
</crucible_workflow>

<hard_invariants>
<invariant id="machine_owned_baseline" mandatory="true">Never hand-edit `.alchm/baselines/crucible-baseline.json` or `.alchm/history/completed-tracks.xml`. Lock improvements exclusively via `alchm seal --agent` or `alchm ratchet`.</invariant>
<invariant id="vessel_contract_stability" mandatory="true">Keep `lib/vessel/contract.ts` additive-only and preserve Vessel/Pentacles separation invariants (I1-I7: Pentacles balances live only in Pentacles SpacetimeDB; no Pentacles ledger in ASOL).</invariant>
<invariant id="high_risk_solana_escalation" mandatory="true">`.alchm/config.json` MUST force external council review on `Anchor.toml`, `Cargo.toml`, `programs/**`, `lib/vessel/contract.ts`, `app/api/**`, `backend/**`, `**/*.sql`, `.env*`, and `src/crucible/**`.</invariant>
<invariant id="cache_gitignore" mandatory="true">Ignore `.alchm/cache/`, `.alchm/runs/`, and `.alchm/workspaces.json`; commit `.alchm/baselines/`, `.alchm/history/`, and `.alchm/config.json`.</invariant>
<invariant id="secret_isolation" mandatory="true">Never expose provider API keys, `INTERNAL_API_SECRET`, `ALCHM_KITCHEN_SYNC_SECRET`, or signing secrets to client bundles or commit artifacts.</invariant>
<invariant id="thermodynamics_guards" mandatory="true">Keep `bun run check:no-fabricated-monica` and `bun run check:no-stray-kalchm` passing on every change touching alchemical/thermodynamic math.</invariant>
</hard_invariants>
</agent_operating_protocol>
