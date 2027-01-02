<session_handoff version="2.12.0" date="2027-01-01" engine="alchm-crucible">

  <metadata>
    <repository>alchm-agents-solana</repository>
    <base_branch commit="b08734703499b7936008c963eae24ff8170652d7">main</base_branch>
    <baseline_seal sha256="693867ff87ce26d1cf24d99cda1b0826e13d7dafa001cc9a980e94a27fb6939c" health="49" />
    <hardware_profile>Apple Silicon / 16 GB Unified Memory</hardware_profile>
    <runtime_policy>Bun-strict (bun run ..., bunx ..., bun --bun run dev). Never invoke npm or npx. CLI: @alchm/crucible@0.1.1 (HackStation 8dc783e). Ports monitored: 3000 8000 8001.</runtime_policy>
  </metadata>

  <boot_sequence mandatory="true">
<step order="1" name="process_hygiene">Inspect active listeners (lsof -ti:3000 -ti:8000 -ti:8001; exit 1 means clean) and check git status -sb, git branch --show-current, and git worktree list.</step>
<step order="2" name="isolated_worktree">Use a fresh standalone clone outside ~/Desktop under ~/alchm-work/alchm-agents-solana/ from latest origin/main. Confirm alchm --version reports @alchm/crucible v0.1.1. The Desktop checkout has a Git-local Crucible executable in .git/crucible-bin; add that directory to PATH when running Crucible commands there.</step>
<step order="3" name="boot_brief">Run alchm brief --task &lt;ID&gt; instead of reading cold archives in .alchm/history/completed-tracks.xml.</step>
<step order="4" name="no_reaudit_rule">Do NOT re-audit or rewrite settled modules recorded inside completed_state (including merged PRs #118–#128, the verified production consciousness API, and Desktop Gate 4 parity) unless broken by new work. Keep SpacetimeDB Maincloud verification deferred until credits are restored.</step>
<step order="5" name="teardown_listeners">Terminate any spawned dev server or loopback SpacetimeDB instance before finishing so zero background listeners remain.</step>
</boot_sequence>

  <hard_invariants>
    <invariant id="static_ratchets" mandatory="true" tscErrors="0" eslintErrors="0" eslintWarnings="0" asAnyProduction="1862" asUnknownAsProduction="51" singleAsProduction="1641" nonNullBangProduction="176" wireJsonCastsProduction="33" jsonParseCastsProduction="13" unvalidatedRequestBodies="52" deadModules="1" untrackedSourceFiles="0">
      Committed baseline .alchm/baselines/crucible-baseline.json is machine-owned truth (seal 693867ff87ce26d1...). Never hand-edit it; lock improvements exclusively via alchm crucible ratchet.
      Live baseline snapshot: health=49/100, tscErrors=0, eslintErrors=0, eslintWarnings=0, asAnyProd=1862, asUnknownAsProd=51, singleAsProd=1641, nonNullBangProd=176, wireJsonProd=33, jsonParseProd=13, unvalidatedReqBodies=52, deadModules=1, untrackedSource=0.
    </invariant>
    <invariant id="vessel_contract_stability" mandatory="true">Keep lib/vessel/contract.ts additive-only and preserve Vessel/Pentacles separation invariants (I1-I7: Pentacles balances live only in Pentacles SpacetimeDB; no Pentacles ledger in ASOL).</invariant>
    <invariant id="high_risk_solana_escalation" mandatory="true">.alchm/config.json forces external council review on `Anchor.toml`, `Cargo.toml`, `programs/**`, `lib/vessel/contract.ts`, `app/api/**`, `backend/**`, `**/*.sql`, `.env*`, and `src/crucible/**`.</invariant>
    <invariant id="cache_gitignore" mandatory="true">Ignore .alchm/cache/, .alchm/runs/, and .alchm/workspaces.json; commit .alchm/baselines/, .alchm/history/, and .alchm/config.json.</invariant>
    <invariant id="secret_isolation" mandatory="true">Never expose API keys, INTERNAL_API_SECRET, ALCHM_KITCHEN_SYNC_SECRET, or signing keys to client bundles or commit artifacts; admin proxy routes fail closed (503) when secrets are unset.</invariant>
    <invariant id="thermodynamics_guards" mandatory="true">Preserve bun run check:no-fabricated-monica and bun run check:no-stray-kalchm gates; never fabricate Monica constants or stray Kalchm formulas.</invariant>
  </hard_invariants>

  <completed_state do_not_reaudit="true">
    <cold_archive path=".alchm/history/completed-tracks.xml" track_count="10" sha256="5358fc051292859ca64455545a2fdaf5b13bcbe8cead8a9b86df5044eb38d2f3" />
    <track id="static-boundaries-notifications-rag-natal" name="Crucible Static Debt Slice 6: Notifications, RAG, LangChain and Natal Transit Client Boundaries">
<item>PR #127 merged into main at decc024 after all four CI jobs passed (run 53052402892); the feature branch was deleted.</item>
<item>Notifications validates type-specific metadata and single versus bulk read updates before persistence or outbound delivery, preserves explicit false and zero values and nested JSON, scopes updates to the authenticated user and escapes HTML email content.</item>
<item>RAG cache invalidation accepts an explicit agent or clear-all action, preserves mandatory audit and rejects invalid ChromaDB counters or a mismatched returned agent while preserving the successful in-memory result. Analytics and feedback validate required payload fields, database-compatible counts, nested JSON, nullable ratings and comments, source metadata and admin read filters (1–1000 records per page). Persisted feedback capability IDs are accepted only from a successful validated analytics response. Existing anonymous/session/service identity and operational redaction are preserved.</item>
<item>LangChain validates model, temperature, identifiers, nonblank queries and history before token spending or provider work. Natal-transits validates placements, coordinates, years and ISO dates, bounds an explicit range to at most 366 daily samples and the chart to 100 placements, uses the existing local solar approximation instead of a silent zero-degree fallback, labels its ephemeris source and preserves independent date snapshots. The recommendations widget validates scores, reasons, identifiers and response success, keeps genuine zeros, rejects stale requests and shows unavailable data on malformed refreshes.</item>
<item>Crucible measured unvalidated request bodies 72 to 66, response JSON casts 42 to 33, JSON.parse casts 14 to 13, production as-any assertions 1877 to 1870, chained assertions unchanged at 51, single assertions 1661 to 1653, and non-null assertions 177 to 176. Health remains 49/100, with zero new diff violations and zero TypeScript, ESLint, migration or untracked-source findings. The full inventory contains 3062 files.</item>
<item>All 129 focused tests passed; the full application suite passed 6230 tests (31 skipped), Solana unit tests passed 273 (1 skipped), and application and Solana TypeScript, ESLint, Monica and Kalchm checks passed. The final natal source and date-snapshot change passed the 60 route tests and both thermodynamic guards.</item>
<item>The local Crucible heuristic review returned PASS, risk=high, local-only, zero blockers. Authenticated external council review remains pending the operator-approved Google Cloud setup. Maincloud verification remains deferred until credits are restored.</item>
</track>
    <track id="static-boundaries-account-agent" name="Crucible Static Debt Slice 7: Account, Admin, Wallet and Agent Image Requests">
<item>PR #128 merged into main at b087347 after all four CI jobs passed (run 53069881287); the feature branch was deleted.</item>
<item>BYOK validates providers and printable credential tokens before provider calls, keeps masked storage summaries, and returns a generic network failure to avoid exposing a submitted key in fetch diagnostics. Privy validates access tokens, keeps verified DID and wallet resolution authoritative, and handles a concurrent unique-DID conflict with 409.</item>
<item>Admin user mutations validate the exact role and boolean fields and optional 500-character audit note, reject unknown fields and note-only requests, preserve explicit false and the mandatory audit and last-admin transaction checks.</item>
<item>Agent wallet transfers require the existing dedicated service secret, a canonical CDP slug of at most 58 characters, an EVM destination, a supported USDC or ETH token, and a positive amount represented exactly in base units. Decimal strings preserve precision beyond JavaScript's safe integer range; invalid precision, zero units, exponent strings, overflow and ambiguous identifiers are rejected before CDP account lookup. Tests exercise real base-unit conversion with mocked wallet transfers; no live funds moved.</item>
<item>Avatar generation validates safe path-segment agent IDs and verifies distinct identifiers resolve the same agent before generation. Failed writes cannot fall back to an unresolved or mismatched slug. Post-image validates text, options, provider, mode, image dimensions (1–4096 pixels), nested JSON and birth dates, including the legacy and Render month conventions, BCE dates and zero coordinates. An alchmize request requires a valid birth chart before external generation.</item>
<item>Crucible measured unvalidated request bodies 66 to 60 and single production assertions 1653 to 1642; response JSON casts remained 33, JSON.parse casts 13, production as-any assertions 1870, chained assertions 51 and non-null assertions 176. Health remains 49/100, with zero new diff violations and zero TypeScript, ESLint, migration or untracked-source findings. The full inventory contains 3063 files.</item>
<item>All 168 focused tests passed, the full application suite passed 6326 tests (31 skipped), Solana unit tests passed 273 (1 skipped), and application and Solana TypeScript, ESLint, Monica and Kalchm checks passed.</item>
<item>The local Crucible heuristic review returned PASS, risk=high, local-only, zero blockers. Authenticated external council review remains pending the operator-approved Google Cloud setup. Maincloud verification remains deferred until credits are restored.</item>
</track>
    <track id="static-boundaries-agent-feed" name="Crucible Static Debt Slice 8: Registration, Training, Chart, Unlock, Yield and Feed Requests">
<item>Direct agent creation uses the shared FastAPI creation schema. Direct creation and NameStone subname upserts require admin or internal-service authorization before backend work; subname labels, optional addresses, domains and text records are validated. Desktop training preserves the existing rate limit and CORS, rejects malformed or self-training identifiers and verifies both participants exist before awarding EVs or XP.</item>
<item>Custom context-card requests require real calendar dates, valid times and bounded coordinates, preserving BCE dates, legacy clock formats and zero coordinates. Elemental-info validates both supported coordinate formats, actual signs and date/time input, honors explicitly supplied signs even when they resemble the former sample, identifies domicile defaults and current local approximation, omits an unverified Ascendant and binds the alchemizer cache to the signs. The shared astronomical date helper avoids the Date.UTC year-zero-to-99 remapping.</item>
<item>Desktop unlock signing rejects ambiguous colon-delimited identifiers and names, invalid tiers and non-integer or expired timestamps, preserving the Rust verifier's HMAC format, the maximum fifteen-minute validity and subscriber entitlement checks. Yield claims validate historical wallet and sprite identities, canonical planetary and lunar degree ranges and require roster evidence for legacy reservoir aliases. Existing authorization, daily idempotency and settlement remain intact.</item>
<item>Feed ingestion validates canonical agentic email, extensible event names, timestamps, idempotency keys and used metadata types while preserving supplemental JSON. Zero confidence is carried through storage and rendering. The persisted key distinguishes matching retries from mismatched event identities; the filtered upsert handles both P2002 and P2025, and RAG ingestion uses the persisted event after replay. Real disposable PostgreSQL tests proved eight concurrent matching deliveries produce one row and competing identities or event types return 409 without modifying the winner. The existing SQL CI job runs this regression.</item>
<item>Crucible measured unvalidated request bodies 60 to 52, production as-any assertions 1870 to 1862 and single assertions 1642 to 1641; response JSON casts remained 33, JSON.parse casts 13, chained assertions 51 and non-null assertions 176. Health remains 49/100, with zero new diff violations and zero TypeScript, ESLint, migration or untracked-source findings. The full inventory contains 3068 files.</item>
<item>All 319 focused tests and both real PostgreSQL feed tests passed. The full application suite passed 6422 tests (33 skipped), Solana unit tests passed 273 (1 skipped), and application and Solana TypeScript, ESLint, Monica and Kalchm checks passed.</item>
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
        app/api/esms/claim/route.ts
        app/api/gallery-group-chat/route.ts
        app/api/generate-image/route.ts
        app/api/generate-recipe/route.ts
        app/api/group-chat/seed/route.ts
        app/api/internal/group-chat/route.ts
        app/api/mcp/route.ts
        app/api/moment-planetary-group-chat/route.ts
        app/api/moment-recommendations/route.ts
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
      <specification>Progress this work while Maincloud is deferred. The ratcheted scan starts at health=49, 3068 files, 2 blocker categories: 52 flagged request bodies and 46 unsafe JSON casts (33 response casts plus 13 JSON.parse casts). There are 1862 production as-any assertions, 51 chained assertions, 1641 single assertions, 176 non-null assertions, and one flagged orphan module. Register-subname, agents, desktop training, context-card, deep-link signing, claim-yield, elemental-info and feed request boundaries are completed, in addition to the previously sealed slices. Review ESMS claim, gallery group chat, generate-image, generate-recipe, group-chat seed, internal group chat, MCP, moment-planetary-group-chat and moment-recommendations against real runtime guards and caller contracts. Prioritize remaining unsafe casts in Monica training, planetary sync, temporal-grimoire and alchemy or council client response boundaries. Distinguish validated consciousness proxies and the hook's internally serialized request key from real wire risks; do not weaken or suppress the scanners. Preserve zero TypeScript, ESLint, migration, and untracked-source gates and keep the Vessel contract additive-only. Treat wallet, Solana and other economy mutations as high risk, preserving authentication, authorization and idempotency. The retired Bun backend has two existing missing-service imports in routes/alchemy.ts and routes/kinetics.ts; keep its compiler debt separate from the deployed FastAPI service. The requested portability audit is clear; 32 pre-existing historical documents and notebooks still contain local path references. Use alchm brief --fix boundaries, alchm check --agent and alchm seal --agent to ratchet improvements. For high-risk changes, obtain an authorized external council verifier when configured; the previous Gemini attempt returned ProjectIdError.</specification>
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
