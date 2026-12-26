<agent_operating_protocol repo="alchm-agents-solana" engine="alchm-crucible" version="1.1.0" package="@alchm/crucible@0.1.1" source_commit="8dc783e">
<runtime_policy mandatory="true">
<package_manager>Bun-strict (`bun run ...`, `bunx ...`, `bun --bun run dev`). Never invoke `npm` or `npx`.</package_manager>
<port_hygiene>Check and clear ports `3000`, `8000`, and `8001` (`lsof -ti:3000 -ti:8000 -ti:8001`) before starting servers; terminate spawned dev servers and loopback SpacetimeDB instances before finishing.</port_hygiene>
<hardware_budget>Apple Silicon M5 / 16 GB unified memory. Avoid concurrent builds or browsers during full scans.</hardware_budget>
</runtime_policy>

<crucible_workflow mandatory="true">
<step order="1" name="boot_brief">Run `alchm brief --task &lt;ID&gt;` (&lt;1,200 tokens) instead of reading cold archives in `.alchm/history/completed-tracks.xml`.</step>
<step order="2" name="isolate_worktree">For heavy multi-file work, use a standalone clone under `~/alchm-work/alchm-agents-solana/` from current `origin/main`. Verify `alchm --version` reports `@alchm/crucible v0.1.1` (HackStation 8dc783e). The Git-backed file inventory excludes ignored generated files.</step>
<step order="3" name="fast_inner_loop">During edits, run `alchm check --agent` (docs-only fast path, diffGuard, changed-file eslint, incremental tsc, tree-hash receipt cache).</step>
<step order="4" name="risk_gated_crosscheck">Before sealing, run `alchm crosscheck --agent` (uses `$0.00` local verifier on low-risk diffs; escalates to external council on `.alchm/**`, `src/crucible/**`, `Anchor.toml`, `Cargo.toml`, `programs/**`, `lib/vessel/contract.ts`, `app/api/**`, `backend/**`, `**/*.sql`, `.env*`, or &gt;150 lines).</step>
<step order="5" name="atomic_seal">Close out with `alchm seal --agent` (enforces clean-tree HEAD receipt, monotonic ratchet, and cold-archiving XML `NEXT_SESSION_PROMPT.md` verification).</step>
<step order="6" name="pre_push_hook">Install the managed pre-push gate with `alchm hooks install`; keep the tracked `.husky/pre-push` available for regular checkouts. Run `ALCHM_AGENT=1 alchm verify --pre-push --agent` with Crucible v0.1.1 on PATH.</step>
<step order="7" name="clean_head_proof">After committing, run `alchm verify --no-cache --agent`, `alchm check --agent`, `ALCHM_AGENT=1 alchm verify --pre-push --agent`, and `alchm --agent`. Confirm the OS-cache receipt remains `tier: full`, `treeKind: clean_head`, that the pre-push verification hits it, and that `git status --porcelain` is empty with no `.alchm/cache/` in the repository.</step>
</crucible_workflow>

<toolchain_scope>
The v0.1.1 static inventory covers Git-tracked TypeScript sources and excludes ignored `.next/`, `.venv/`, `node_modules/`, and `__pycache__/`. Its full compiler pass follows the root tsconfig and its project references. Keep the separate `bun run typecheck:solana` and `bun run lint` checks alongside Crucible for the Solana tooling and all application directories. The retired Bun backend has its own `backend/tsconfig.json` and `bun run type-check` entrypoint (two existing missing service-import errors in `routes/alchemy.ts` and `routes/kinetics.ts`); the deployed FastAPI service uses Python Ruff and pytest in `backend/`. Do not use compiler-project changes or generated-output additions to make the baseline pass. The generic migration scanner does not count nested Prisma migration directories; retain the independent SQL prepare gate. Review `unvalidated_request_body` findings against actual runtime guards before changing routes.
</toolchain_scope>

<hard_invariants>
<invariant id="machine_owned_baseline" mandatory="true">Never hand-edit `.alchm/baselines/crucible-baseline.json` or `.alchm/history/completed-tracks.xml`. Lock improvements exclusively via `alchm seal --agent` or `alchm ratchet`.</invariant>
<invariant id="vessel_contract_stability" mandatory="true">Keep `lib/vessel/contract.ts` additive-only and preserve Vessel/Pentacles separation invariants (I1-I7: Pentacles balances live only in Pentacles SpacetimeDB; no Pentacles ledger in ASOL).</invariant>
<invariant id="high_risk_solana_escalation" mandatory="true">`.alchm/config.json` MUST force external council review on `Anchor.toml`, `Cargo.toml`, `programs/**`, `lib/vessel/contract.ts`, `app/api/**`, `backend/**`, `**/*.sql`, `.env*`, and `src/crucible/**`.</invariant>
<invariant id="cache_gitignore" mandatory="true">Ignore `.alchm/cache/`, `.alchm/runs/`, and `.alchm/workspaces.json`; commit `.alchm/baselines/`, `.alchm/history/`, and `.alchm/config.json`.</invariant>
<invariant id="secret_isolation" mandatory="true">Never expose provider API keys, `INTERNAL_API_SECRET`, `ALCHM_KITCHEN_SYNC_SECRET`, or signing secrets to client bundles or commit artifacts.</invariant>
<invariant id="thermodynamics_guards" mandatory="true">Keep `bun run check:no-fabricated-monica` and `bun run check:no-stray-kalchm` passing on every change touching alchemical/thermodynamic math.</invariant>
</hard_invariants>
</agent_operating_protocol>
