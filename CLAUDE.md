<claude_operating_protocol repo="alchm-agents-solana" engine="alchm-crucible" version="1.1.0" package="@alchm/crucible@0.1.1" source_commit="8dc783e">
<delegation>Follow `AGENTS.md` in the repository root as the canonical operating contract for Alchm Crucible v1.1.</delegation>
<quick_commands>
<cmd order="1">`alchm brief --task &lt;ID&gt;` — Compact &lt;1,200-token session brief with live hygiene, hard invariants, and symbol snippets.</cmd>
<cmd order="2">`alchm check --agent` — Fast change-aware inner loop with tree-hash receipts.</cmd>
<cmd order="3">`alchm crosscheck --agent` — Risk-gated blind adversarial verification.</cmd>
<cmd order="4">`alchm seal --agent` — Atomic full verify + monotonic ratchet + XML handoff compile + clean HEAD receipt.</cmd>
<cmd order="5">`alchm hooks install` — Installs the managed pre-push gate. Ensure PATH resolves the Crucible package (`alchm --version` reports `@alchm/crucible v0.1.1`).</cmd>
<cmd order="6">`alchm verify --no-cache --agent`, `alchm check --agent`, `ALCHM_AGENT=1 alchm verify --pre-push --agent`, `alchm --agent` — Prove a full clean-HEAD receipt, warm pre-push reuse, and a clean Git tree with no in-tree cache.</cmd>
</quick_commands>
<verify_gates>`alchm handoff verify`, `alchm check --agent`, `alchm seal --agent`, `alchm verify --no-cache --agent`, `alchm verify --pre-push --agent`. Also run the full application lint, Solana TypeScript check, and backend Ruff/pytest for the polyglot boundaries described in AGENTS.md.</verify_gates>
</claude_operating_protocol>

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Package manager

**Use `bun` for everything — installs, scripts, dev server.** Yarn fails with a Corepack mismatch on this machine; npm triggers strict-peer warnings. The repo's `packageManager` field pins `bun@1.3.13`. `bunx tsx` is currently broken in this env — use `bun run scripts/foo.ts` instead.

## Commands

### Frontend (Next.js)

```bash
bun dev          # Start dev server (NODE_OPTIONS max-old-space-size=4096)
bun run build    # Production build
bun run lint     # ESLint across .js/.jsx/.ts/.tsx
bun run lint:fix # ESLint with autofix
bun run format   # Prettier write
bunx tsc --noEmit  # tsc --noEmit (0 errors on the typed surface; the build enforces it)
bun run check    # lint + format:check + typecheck combined
```

### Testing

```bash
# Integration & unit tests (vitest, jsdom) — the default config runs test/
bunx vitest run test/                                # All tests in test/
bunx vitest run test/monica.spec.ts                  # Single spec file
bunx vitest run --config vitest.storybook.config.ts  # Storybook browser tests (chromium)

# Chat system test aliases
bun run test:chat              # All chat-system tests
bun run test:chat:unit         # Unit only
bun run test:chat:integration  # Integration only

# Persona smoke test (verify voice differentiation across 5 reference agents)
bun run scripts/smoke-test-persona.ts

# Backend (Python)
cd backend && pytest                   # All backend tests
cd backend && ruff check .             # Lint
```

### Database & Data Sync

```bash
bunx prisma studio                        # Prisma DB browser
bun run prisma:generate                   # Generate Prisma client (with query engine — frontend talks to Neon directly)
bunx prisma db push                       # Apply schema to a DB (the de-facto deploy mechanism — see warning below)
bun run scripts/seed-historical-agents.ts # Seed agent data
bun run sync:all                          # Sync DB + ChromaDB
bun run sync:chromadb                     # Ingest agents into ChromaDB
bun run verify-db                         # Verify Prisma connection
```

⚠️ **Schema deploys via `db push`, and `prisma/migrations/` is FAR BEHIND `schema.prisma`** — the live databases were never migrate-managed. Consequences: `migrate deploy` will NOT reproduce the real schema; new migration files are written by hand for the record (see `20260719120000_add_agent_wallets`). **NEVER pass a real database URL as `--shadow-database-url`** — Prisma RESETS the shadow database (drops everything); this wiped the tramway dev DB on 2026-07-19. To diff a live DB, use the read-only form: `prisma migrate diff --from-url <db> --to-schema-datamodel prisma/schema.prisma --script`.

### Backend (Python FastAPI)

```bash
cd backend && uvicorn main:app --reload --port 8000
cd backend && pip install -r requirements.txt
```

### Solana program (Anchor)

```bash
bun run solana:build        # BPF build + IDL. NEVER call `anchor build` directly — see below
bun run solana:idl:sync     # Copy target/idl + target/types into lib/solana/idl (what the app imports)
bun run test:solana         # typecheck:solana + TS unit suite + cargo (incl. the litesvm runtime suite)
bun run test:solana:runtime # Rebuild, then the litesvm suite alone with compute-unit output
bun run test:solana:unit    # TypeScript only
bun run typecheck:solana    # tsc -p tsconfig.solana.json — the root tsconfig excludes this surface
bun run test:solana:devnet  # Devnet integration (needs a funded wallet)

RUSTUP_TOOLCHAIN=1.79.0 cargo test -p asol_program --lib   # Rust only; needs target/deploy/*.so
```

The toolchain is pinned: Anchor 0.30.1, solana 1.18.17, rustc 1.79.0
(`rust-toolchain.toml`). The runtime suite executes the **compiled `.so`**, so
`solana:build` has to run first — `cargo test` alone will fail with a clear message
rather than silently skipping.

### Storybook

```bash
bun run storybook        # Dev on port 6006
bun run build-storybook  # Static build
```

## Architecture Overview

### On-Chain & Agent-Economy Layer (ENS · A2A · x402/Arc · World · Walrus · ERC-8004)

A bounty-driven layer that puts agents on-chain. **Canonical doc + diagrams + demo steps: [`INTEGRATIONS.md`](INTEGRATIONS.md).** In brief:

- **A2A server** — `backend/a2a_server.py` (`register_a2a_routes`) exposes each agent at `/a2a/{id}/.well-known/agent-card.json` with `message/send` + incremental `message/stream` (SSE), wrapping in-process `/api/chat`. Wired + x402-gated in `backend/main.py` (tail).
- **x402 payments** — `backend/x402_middleware.py` gates `/a2a/`; **dual settlement**: external facilitator (Base Sepolia) OR self-settle on **Circle Arc** via `backend/arc_facilitator.py` (`X402_SELF_SETTLE=true`, EIP-3009).
- **ENS via NameStone** — `lib/namestone.ts` issues gasless `*.alchmagents.eth` subnames; `lib/erc8004/ensip.ts` writes ENSIP-25/26 records (`agent-endpoint[a2a/mcp/web]`, `agent-registration`, `agent-memory`, `human-verified`, `agent-wallet[x402]`). Hooked into `app/api/agents/unified/route.ts` create.
- **ERC-8004** — `lib/erc8004/` (registry ABIs, BigQuery indexer + SQL generator) + `app/erc8004/page.tsx` (reputation leaderboard); register on Arc via `lib/erc8004/register-client.ts`.
- **Walrus/MemWal memory** — `lib/walrus/` (encrypted persona snapshots + recall; HTTP fallback needs no wallet).
- **World ID + AgentKit** — `lib/worldid/` (proof-of-personhood verify + `human-verified` badge; AgentKit proof-of-human).
- **Onramp / privacy / distribution** — 1inch (`lib/onramp/`), Unlink ZK (`lib/unlink/`), Tool Router (`lib/toolrouter/`).

Env vars for this layer are in `.env` (placeholders) — the full table is in `INTEGRATIONS.md`. Most are independently optional with code defaults.

### The WTEN (alchm.kitchen) contract

Every call in either direction is tabulated, with file:line, in [`docs/integrations/WTEN_CONTRACT.md`](docs/integrations/WTEN_CONTRACT.md). Three rules hold it together:

- **Outbound calls to WTEN go through `lib/wten/delivery.ts` (`deliverToWten`)** — it owns timeouts, the shared retry policy and the `Idempotency-Key` header. Every call needs a **stable event ID derived from the source event**, never a per-attempt random one. WTEN dedupes on `Idempotency-Key` across routes; `feed` and `internal/agent-recipes` retry all transient errors, while `sync-event` only retries failures that never reached the handler because WTEN's `reportEvent` is not atomic.
- **Secrets are compared with `lib/security/secure-compare.ts`** (`safeEqual` / `bearerMatches`; Python `backend/secure_compare.py`; Bun `backend/src/utils/secure-compare.ts`) — never `===`/`!==`/`==`. `test/security/secret-compare-scan.spec.ts` fails the build otherwise. Cron routes use `authorizeCron` (`lib/security/cron-auth.ts`), whose only bypass is a bare local `next dev` with no `CRON_SECRET`.
- **Crons are staggered** off each other and off WTEN's minutes; `test/ops/cron-schedule.spec.ts` holds WTEN's minute list with its source.

⚠️ **`api.agents.alchm.kitchen` builds from this repo's `main`** (Railway `planetary agents`, root `backend`, `/backend/Dockerfile`) — since 2026-09-23; before that it built from `gregcastro23/alchm-agents-app`. A merge that touches `backend/` therefore deploys the Python API too.

### Pentacles brain & OIDC issuer

`api.agents.alchm.kitchen` is also the brain and the sign-in issuer for the **Pentacles** game: `POST /api/agents/{oracle,jing,word-duel}` and `/oidc/*` + `/.well-known/*`. They are public, rate limited, and were once lost to a force-push in the repo they came from — the contract, the history and the traps are in [`docs/integrations/PENTACLES_BRAIN.md`](docs/integrations/PENTACLES_BRAIN.md). The one rule that matters: **when a brain cannot answer it must answer non-2xx**, because the feeder treats a `200` as the answer and shows it to the player.

### Pentacle Vessel Rating

The Pentacles rating **contract** is `lib/agents/rating-contract.ts` (types, tiers Copper/Silver/Gold/Astral/Celestial, gates, multipliers, roster baselines, OVR, archetype titles, `evaluateSealTier`, `evaluateSurgeState`) plus `lib/agents/vessel-appearance-manifest.ts`; both were ratified in #65 and are the source of truth for what a rating means. `GET/POST /api/agents/rating` and `GET /api/agents/[slug]/ratings` (both through `ratedPayload` in `lib/agents/rating/rating-resolver.server.ts`; server layer in `lib/agents/rating/`) feed that contract live inputs — Sacred 7 stats, the ESMS ledger (WTEN's for a roster agent when the local ledger has nothing), the live sky, natal charts — and return its `RatedAgentPayload` (with progression fields from `computeAgentProgression`) plus `scale`, `esmsSource`, `sealProgress`, `sky`, `zoneSynergies`, `bestZoneId`, `degraded`; `pentacles` and the UI read it. Re-pinning the contract's roster baselines is **not** a one-file change: Pentacles holds a hand-synced copy and recomputes archetypes and Seal tiers locally (see the doc's "Known limits"). Contract, tiers and limits: [`docs/integrations/PENTACLE_VESSEL_RATING.md`](docs/integrations/PENTACLE_VESSEL_RATING.md). The rules that matter:

- **Call the contract, never copy it.** A gate, multiplier, baseline, boost, title or Monica tolerance written into `lib/agents/rating/` is a second definition that will drift; `test/agents/rating-contract-parity.spec.ts` fails if a result differs from the contract's own function. The retired fourth tier name must not reappear (`test/agents/ip-cleanse.spec.ts`).
- **A person's wallet is private; the route is public.** A vessel someone forged reads _their_ `token_balances` row, so an anonymous `GET` gets the baseline (`degraded.esms: "owner wallet is private"`) — the wallet is read only for `Authorization: Bearer $INTERNAL_API_SECRET` or the signed-in creator. Roster agents' wallets are agentic users' and public. Never pass `creatorWallet: 'allow'` from a public path.
- **The anonymous feed stream carries only `streamableRating`'s answer** (`rating-resolver.server.ts`): a roster vessel read under `'deny'`, with a real sky and no `degraded` part — never a forged vessel, an entitled caller's payload, or a baseline/no-sky rating. Both rating routes read through `readRatedVessel` and draw on the same `withinCallerBudget` / `withinSharedBudget` buckets; do not add a third path that computes the wallet policy or publishes on its own.
- **`esms-balance-resolver.ts` and the barrel must stay client-importable and must not mention `@/lib/db`, even lazily** (Next compiles client components in the SSR layer, where a `typeof window` guard folds away). The Prisma store is `esms-ledger-store.server.ts`; `test/agents/rating-client-safe.spec.ts` walks the import graph.
- **`degraded.*` text is a fixed vocabulary** — it reaches anonymous callers. Error class and code go to `onDegraded` and the server log, never into a response. `surge` is `null` (with `degraded.sky`) when the live sky is unavailable: a calm-looking surge built from no sky would impersonate a real one.
- A chart is rated only if every degree is within its sign and the ascendant within the zodiac; `monicaConstant` is clamped to 0–10. The writers (`philosophers-stone/create`) store client-supplied charts.

### Two-Layer Backend

The app has two distinct backends that must stay in sync:

1. **Next.js API routes** (`app/api/`) — the frontend's server layer. Most routes are thin proxies to the Railway backend, but some contain local logic (auth, Galileo logging, consciousness calculations). Chat and streaming endpoints live here.

2. **FastAPI Python backend** (`backend/`) — deployed on Railway. Owns chat orchestration with RAG and planetary position calculations. The `lib/backend.ts` client is the single point of contact from Next.js server code.

`lib/backend.ts` splits traffic across the **two** backends by env var:

- `agentRequest` → **`NEXT_PUBLIC_BACKEND_URL`** (falls back to `BACKEND_URL`), the PA agents backend — default `https://api.agents.alchm.kitchen`. Serves agents / chat / moment-recommendations / RAG / MCP.
- plain `request` → **`NEXT_PUBLIC_WTEN_BACKEND_URL`**, the WTEN culinary backend — default `https://whattoeatnext-production.up.railway.app`. Serves cuisines / ingredients / recipes / user / groups.

⚠️ `api.alchm.kitchen` does **not** resolve publicly — never use it as a backend URL. Both vars default correctly when unset, so prod works without them set; set them only to override per environment.

When touching agent data or chat logic, check both layers to understand which one is authoritative.

⚠️ **The Python API serves the same `historical_agents` table as Next, so a person's forged vessel is private there too.** `backend/agent_privacy.py` holds the rule: `is_user_created` is the same predicate as `isUserCreated` in `app/api/agents/route.ts` (`historicalEra` `user_created`/`MONICA_SPECIAL` or `craftedBy` `philosopher-stone-user`), and `schemas.PublicAgent` is the allow-list a caller **without** `INTERNAL_API_SECRET` gets for such a row (birth date/time/coordinates/year, natal chart, aura and the owner's free text are not declared, so they cannot appear; only `birthLocation.name` survives). The secret is accepted in `INTERNAL_API_SECRET` (what `lib/backend.ts` sends), `X-Internal-Secret` or `Authorization: Bearer`, via `main.caller_is_service`; the secret holder gets the full record, exactly as before. `POST`/`PUT`/`DELETE /api/agents` are **service-only** (503 when the secret is unset, 401 when wrong), `/api/rag/search` serves no chunks of a user-created or unknown agent to anyone else, `/api/admin/mcp-status` is gated like `mcp-summary`, and anything an anonymous response says about a failure is a code from `backend/public_errors.py`, never an exception string. Any new route returning a `historical_agents` row must go through `agent_privacy.agent_view`; `backend/tests/test_agents_privacy.py` pins the key set. Next routes that forward the secret-holder's full row to the public (`/api/agents/unified`) must redact it themselves.

### Agent System

Three agent types are unified through `lib/unified-agent-types.ts` and `lib/unified-agent-factory.ts`:

- **Historical agents** — real historical figures. Canonical source is **the in-memory `HISTORICAL_AGENTS` array** built from individual per-agent files at `lib/agents/historical/*.ts` (~70 agents, ~12K lines). Mirrored into the `historical_agents` Prisma table via `scripts/seed-historical-agents.ts`, and into ChromaDB for RAG.
- **Planetary agents** — synthetic agents tied to current planetary positions (Sun, Moon, Mercury, etc.). Configs in `lib/demo-agents.ts`.
- **Monica** — the onboarding/guide agent. Streaming endpoint at `app/api/monica-agent/stream/route.ts`; non-streaming at `app/api/monica-agent/route.ts`. Has its own hardcoded prompt in `backend/prompts.py` (not yet unified under the persona builder).

Conversations, evolution states, attachments, and consciousness snapshots all relate to `historical_agents.agentId` as the foreign key.

### Historical Agent Chat — Persona-First Pipeline

The chat flow for historical agents was rectified in commit `0608fc0a` to fix October-era voice quality after RAG made personas feel flat. **Persona is canonical, RAG augments, models are tiered for cost.**

**Flow:**

1. `app/api/agents/unified/route.ts` receives `{action: 'chat', agentId, message}`.
2. Calls `buildAgentContext(agentId)` from `lib/agents/persona/build-agent-context.ts`, which returns:
   - `personaBlock` — rich Markdown-structured prompt rendering every field of the agent's `CraftedAgent` (essence/expression/emotion, beliefs, traits, gifts, shadows, challenges, abilities, consciousness signature, top quotes, Sacred 7 Stats-derived communication style, creation story).
   - `cacheKey` — stable SHA-256 hash for Anthropic prompt-cache breakpoints.
3. Forwards to Railway `/api/chat` with `systemPromptOverride: personaBlock` + `personaCacheKey` + `modelTier`.
4. **Backend** (`backend/main.py`):
   - Uses the override verbatim when present; falls back to enriched `backend/prompts.py:get_agent_system_prompt` otherwise.
   - Queries ChromaDB for top-3 RAG chunks, wraps them in `<reference_material>` with voice-preserving instructions.
   - Resolves model from tier (default `free` → Groq Llama 3.3 70b — Anthropic credits are reserved for development).
   - When tier is Anthropic-based, calls with `cache_control: ephemeral` on the persona block (~85–95% cach - Walks the provider chain on quota/billing errors: Anthropic → Groq → Cerebras → Gemini → OpenRouter → OpenAI (paid last-ditch). Each transition emits a `fallback_event` log line; OpenAI catches emit `alert_event reason=paid_fallback`. This fallback chain has been verified robust against real-world 401/429 errors.
   - Returns metadata: `{tier, provider, model, cache, persona_source, rag_used}`.

**Key files:**

| File                                          | Purpose                                                     |
| --------------------------------------------- | ----------------------------------------------------------- |
| `lib/agents/persona/build-agent-context.ts`   | Lookup + cache, returns `{personaBlock, cacheKey, agent}`   |
| `lib/agents/persona/format-persona-block.ts`  | Pure formatter — `CraftedAgent` → structured prompt         |
| `lib/agents/persona/derive-sacred-stats.ts`   | Sync Sacred 7 derivation from natal chart                   |
| `lib/agents/persona/voiced-generation.ts`     | Free-tier (Groq) helper for autonomous voice-aware text     |
| `lib/agents/sacred-stats-prompt-generator.ts` | Maps Sacred 7 values → communication-style trait phrases    |
| `backend/prompts.py:get_agent_system_prompt`  | Python-side fallback prompt (mirrors the TS shape)          |
| `backend/main.py:/api/chat`                   | Tiered chat orchestration with caching + fallbacks          |
| `backend/improve_moon_degree_agents.py`       | Seeding script to enrich 360 moon degree agents with phases |

**Sacred 7 Stats** (power, resonance, wisdom, charisma, intuition, adaptability, vitality) inform **how** an agent speaks. They are NEVER named in responses — the closing rule in the persona block forbids referencing them, the Monica Constant, or any modern system terminology.

The actions system (`lib/agents/feed-activation-engine.ts`) also calls `buildAgentContext` via `generateVoicedText` so autonomous feed posts carry agent-specific voice.

### Planetary Calculations

Planetary positions flow through a fallback hierarchy:

1. Railway backend API (`/api/planetary/rectify`)
2. `lib/enhanced-astronomical-calculator.ts` — a **labelled Keplerian approximation**
3. Basic transit calculations
4. Static fallback positions

The central Next.js API endpoint is `app/api/planetary-positions/route.ts`. The React hook `hooks/useUnifiedPlanetaryPositions.ts` is the preferred frontend interface.

⚠️ **`lib/enhanced-astronomical-calculator.ts` is NOT VSOP87 and NOT ±0.1°**, whatever older comments said. It is JPL's low-precision Keplerian element set (Standish Table 1, fitted 1800–2050) with no perturbation terms; its own header carries a **measured** accuracy table. Until 2026-07-27 it was far worse than that: it returned **heliocentric** longitudes as geocentric (Mercury reached 179.9° elongation against a 28° physical ceiling), never precessed J2000 to the equinox of date, had the Sun's mean anomaly 180° out of phase, and computed `atan2(−cos θ, +X)` for the ascendant — **returning the descendant for every chart it ever produced**. All fixed; `test/astronomy/chart-engine-physical-bounds.spec.ts` pins the physics, which needs no reference ephemeris.

Every position and chart now carries a required `source: 'swiss-ephemeris' | 'vsop87-approximation'`, so a caller cannot mistake the approximation for a measurement, and the approximation **withholds** a body that violates its plausibility bounds rather than returning a wrong number.

**Both backends now compute with Swiss Ephemeris.** The Python FastAPI app (`NEXT_PUBLIC_BACKEND_URL`) serves `/api/planetary/positions`, `/planetary/current` and the bulk endpoint from `pyswisseph` (Moshier mode, no data files) through `backend/ephemeris_service.py`, stamped `source: "swiss-ephemeris"`, agreeing with an independent VSOP87 ephemeris to 0.0025° (`backend/tests/test_planetary_positions.py`). Until 2026-10 those endpoints were a circular-orbit model with arbitrary phase offsets and `isRetrograde` hardcoded `False` — on 2026-10-15 it put the Sun at 11° Aquarius when it stood at 22° Libra, and the Pentacles Oracle injected that into every question. If Swiss Ephemeris is unavailable they answer **503**, never an approximation. The Bun/TypeScript service (`backend/package.json`, `backend/src/`) also declares `swisseph` and mounts it at `/api/planets`; `lib/swiss-ephemeris-service.ts` talks to that one via `NEXT_PUBLIC_EPHEMERIS_BACKEND_URL` and stamps Swiss provenance only on a payload that validates.

**Dates:** use `utcDateFromParts` from the calculator, never `Date.UTC(year, …)` or `new Date(year, …)` — both remap years 0–99 to 1900–1999 silently, per spec (Cleopatra, stored as `0069-01-01`, was computed as 1969). Julian-day conversion is **proleptic Gregorian at every epoch, in both directions**; the convention and how to reverse it are stated in the calculator.

**Natal charts declare provenance** (`computed | authored | placeholder | unattributed`, `lib/agent-types.ts`). `HistoricalCraftedAgent` makes it a compile-time requirement, so a new historical agent cannot be added without classifying its chart. `computed` means a verified external ephemeris and a `provenanceNote` naming tool, version and UT instant; `test/agents/natal-chart-provenance.spec.ts` enforces the physical bounds on those and ratchets the placeholder count downward. Do not produce a `computed` chart from the local approximation.

### Thermodynamics & Kalchm Engine

Heat, entropy, reactivity, Greg's Energy, Kalchm and Monica **should** have exactly one definition per runtime, across **three runtimes that must stay in lockstep**. That is the invariant being worked toward, not a description of today: two non-canonical sites are known and still open — see the warning at the end of this section.

| Runtime    | Canonical module                       | Exports                                                              |
| ---------- | -------------------------------------- | -------------------------------------------------------------------- |
| TypeScript | `lib/thermodynamics/kalchm.ts`         | `calculateThermodynamics` / `calculateKalchm` / `calculateMonica`    |
| Python     | `backend/thermodynamics.py`            | `calculate_thermodynamics` / `calculate_kalchm` / `calculate_monica` |
| Rust       | `pa-rust-backend/src/astro/alchemy.rs` | in-module                                                            |

Both TS and Python engines own **all four** thermodynamic quantities, not just two. Everything else **delegates** — `lib/alchemizer.ts`, `lib/agents/derived-stats.ts`, `lib/spacetime/hooks/useLiveEphemeris.ts` and `backend/utils.py` all call in rather than re-deriving. Do not transcribe a formula at a call site: every denominator is a parenthesised sum that is _then_ squared, and writing it as `num / term + other²` silently moves a term out of the denominator. That exact slip shipped in the Python and Rust reactivity for a while and only agrees with the correct form at isolated points, so it survives tests that happen to sit on the coincidence.

- **Zero-denominator convention:** a zero denominator falls back to **1**. This is AAE's convention, deliberately _not_ WTEN's `THERMO_DEN_FLOOR` of 0.01 — the two differ by 100x. It is load-bearing; never change it in one runtime alone.
- **Monica ABSENT is `null` / `None`**, never a sentinel number. Rust returns `Option<f64>`, which serialises as JSON `null`. Exact Kalchm equilibrium returns `MONICA_EQUILIBRIUM = 1.618` in all three runtimes.
- **No near-equilibrium band is applied**, because this engine's |ln K| population is a continuum rather than the bimodal gap a band would have to be derived from — the measurement is written out in the `calculateMonica` docstring in `lib/thermodynamics/kalchm.ts`. Near-singular Monica is reachable only from _partial_ charts, so those are rejected at the boundary instead: `backend/main.py:_require_complete_chart` raises **422** naming the missing bodies when `customPlanets` omits any of the 10 required ones. It never fills defaults.

**Gate:** `bun run check:no-stray-kalchm` is the gate and covers **four** runtimes — TS/JS by AST, Rust (`pa-rust-backend/**/*.rs`) and notebooks (`notebooks/**/*.ipynb`) by controlled text scan, and Python by delegating to `scripts/check_no_stray_kalchm_formula.py`. CI (`.github/workflows/ci.yml`) also runs the Python half as its **own step**, so a TypeScript failure cannot stop the Python runtime from being policed. A new top-level TypeScript tree is invisible to the gate until it is added to `SOURCE_ROOTS`.

⚠️ **`lib/monica/monica-constant.ts` and `lib/monica/monica-constant-validator.ts` are NOT this Monica.** They implement an unrelated φ-based quantity under the same name, so the `monicaConstant` column in `prisma/schema.prisma` is not necessarily the thermodynamic Monica — check which one a call site means before touching it. The φ-based quantity has since been renamed **Phi Axis Index** in those two modules so the two can no longer be confused in code, but the DB column is still called `monicaConstant` — renaming it needs the migration below. `server.ts:calculateConsensusQuantities` used to define its own unsquared-denominator set and now delegates to the canonical engine.

**Still open:** `kalchmConstant`/`monicaConstant` are `NOT NULL` in `prisma/schema.prisma`, so ABSENT is unrepresentable at the DB layer. `backend/crud.py` no longer copies a fabricated Monica into `kalchmConstant`, but a placeholder is still written because the column cannot be null. The migration is **planned, not executed** — see the plan in `docs/`.

**Removed 2026-07-28:** `desktop-shell/src/localAstrologyMetrics.ts` computed heat/entropy/reactivity from **sine waves of the calendar date and clock hour** — the planets appeared nowhere in it — and the shell swapped it in when `GET /api/astrology/consensus` failed, setting `status = 'ready'` and clearing `lastError`, so a failed fetch was indistinguishable from a successful one. The module, its local snapshot builder and its test are deleted; the astrology tab now surfaces the real error, matching `refreshAlchmPhysics`. **A fallback must not be able to impersonate the thing it replaces** — if the desktop shell needs a degraded mode, it has to announce itself as one.

### Solana Program & Client (`asol_program`)

Program ID `5QheuqaicKvPPRFEoEXwaE5xaFp7gauvJCfsjpQv8WzD` on devnet/mainnet.
Rust in `programs/asol_program/src/`, client in `lib/solana/`, generated IDL in
`lib/solana/idl/`. Phase history and rationale live in
`docs/SOLANA_MAINNET_MIGRATION_ROADMAP.md`; the design constraints that produced
the current shape are in `docs/WEB3_SOLANA_STACK.md`.

Surfaces: ESMS Token-2022 mints + claim/redeem (`esms.rs`), persona commitments
(`persona.rs`), StarVault staking (`staking/`), and the Constellation AMM
(`amm/`). `instructions/ed25519.rs` is the **one** precompile verifier — `esms.rs`
and `staking/` delegate to it; do not add a third copy.

⚠️ **`anchor build` exits 0 when the SBF linker reports a stack-frame overflow**,
writes a `.so` anyway, and the program then faults at runtime with
`Access violation in unknown section at address 0x0` on every call to the affected
instruction. Nothing else catches it — not `cargo test`, not the TypeScript suite,
not `tsc`, not the IDL build. This shipped in Phase 6 (`AddLiquidity` and
`WithdrawLiquidity`, 64 and 200 bytes over the 4 KiB frame). **Always build via
`bun run solana:build`**, which wraps anchor in `scripts/build-solana-program.mjs`
and fails on that message. The fix is to `Box<...>` the accounts in the offending
`#[derive(Accounts)]` struct, moving them to the 32 KiB heap; `esms.rs` and `amm/`
already do this throughout.

⚠️ **A `node:` import anywhere in a client-reachable module fails the production
build.** webpack cannot bundle the `node:` scheme, and `next.config.mjs`'s
`resolve.fallback` maps bare `fs`/`os`/`path` — not `node:fs`, and no `crypto` at
all. One such import in a `'use client'` component's transitive graph breaks
`next build` (and therefore every Vercel deploy) with `UnhandledSchemeError`. This
has happened twice: `useSolanaShop` → `solana-minter.ts` (`node:fs`/`node:os`), and
`constellation-amm.ts` (`node:crypto`). Use `@noble/hashes` for sha256 in anything a
browser might import. `test/solana/no-node-builtins.spec.ts` walks the import graph
of the client-safe entry points and fails in ~1 ms instead; server-only modules
(`amm-attestor.ts`, `solana-minter.ts`) deliberately **keep** their `node:` imports,
because that is what makes them fail loudly if bundled.

⚠️ **The IDL exists twice.** `target/idl/` is generated; `lib/solana/idl/` is what
the app and scripts import, and it must be committed because Vercel ships a bundle,
not the repo. Nothing keeps them in sync automatically — the committed copy had
drifted to 8 instructions while the generated one had 20, missing two entire
phases. Run `bun run solana:idl:sync` after any instruction change.

⚠️ **The root `tsconfig.json` and `eslint.config.js` both excluded `lib/solana/**`**,
so this surface went unchecked for five phases. `tsconfig.solana.json`+`bun run typecheck:solana`cover it now, and`lib/solana/**`/`app/api/solana/**`are un-ignored for lint. Un-ignoring in`eslint.config.js` requires the **full
ancestor chain** or it is silently inert — the file's own note explains the form.

**Testing is three-layered, and only one layer is load-bearing on its own.** The
Rust unit tests cover pure math; the TypeScript suite is a re-implementation checked
against itself _plus_ the generated IDL (every instruction's discriminator and full
ordered account list, so a reordered Rust account fails locally); and
`instructions/amm/runtime_tests.rs` executes the real `.so` in **litesvm** against
the **real Token-2022 binary**. Prefer adding to the runtime suite — Phase 5 finding
**S10** and the stack overflow above are both cases where nothing else would have
noticed.

- litesvm is pinned `=0.2.1`, the last line built on solana ~1.18.
- litesvm bundles `spl_token_2022-1.0.0.so`, which predates **Permissioned Burn**,
  so every ESMS burn would fail against it. The devnet binary is vendored at
  `programs/asol_program/tests/fixtures/spl_token_2022.so` and loaded over it; see
  that directory's README before replacing it.
- litesvm registers no Ed25519 precompile account, so its loader rejects any
  transaction containing one. The harness plants an executable at that address; the
  runtime still does the real cryptography via `verify_precompiles`.
- Compute limits in `lib/solana/priority-fee.ts` are **measured**, not estimated:
  `profiles_compute_units` fails if an instruction outgrows the published limit.

⚠️ **`Cargo.lock` pins `proc-macro2 = 1.0.86` and this is load-bearing.**
`anchor build`'s IDL pass sets `RUSTFLAGS=--cfg procmacro2_semver_exempt`, which
1.0.107 no longer satisfies for `proc-macro-error` — reached unavoidably via
`anchor-lang-idl → borsh 1.5 → borsh-derive → syn_derive`, and every `borsh-derive`
1.x depends on `syn_derive`. A `cargo update` that un-pins it breaks the IDL step.
Four further pins (`idna_adapter`, `jobserver`, `async-compression`,
`enum-iterator-derive`) keep the litesvm dev-dependency tree on rustc 1.79.

**Attestations are Ed25519, not EIP-712.** `ASOL_ESMS_REDEEM_V1`,
`ASOL_STAR_YIELD_V1` and `ASOL_AMM_VISIBILITY_V1` are byte strings signed by
`ProgramConfig.attestor` and verified through the Ed25519 precompile, which must sit
at exactly `current_index - 1`. `ARC_ATTESTOR_PRIVATE_KEY` is **secp256k1** and
cannot sign for Solana — the Solana path needs `SOLANA_ATTESTOR_KEYPAIR`. Every
preimage is pinned as a hex vector in `programs/asol_program/src/vectors.rs` and
asserted byte-identical from TypeScript; `lib/solana/vectors.ts` owns the layout on
that side and `constellation-amm.ts` wraps rather than re-serialises it.

⚠️ **`ProgramConfig` is live on devnet at exactly `8 + INIT_SPACE = 140` bytes with
no slack.** Adding a field EOFs borsh on the existing account and bricks
`claim_mint_esms` / `redeem_esms` / `claim_star_yield`. This is why AMM pause is
per-pool (`ConstellationPool.paused`) rather than global.

**Constellation AMM LP positions are not transferable.** Arc's `ConstellationDeed`
is a transferable ERC-721; the Solana position is an owner-seeded `DeedPosition`
PDA (`seeds = [b"deed", pool_id, owner]`) that no instruction can move. One position
per `(owner, pool)`; it closes and refunds its rent at zero shares. Reserves are
virtual — ESMS is soulbound, so input is burned and output minted, and the pool
custodies nothing.

### Database

PostgreSQL via **Prisma Accelerate** (connection pooling). Schema at `prisma/schema.prisma`. Key tables: `historical_agents`, `created_agents`, `user_natal_charts`, `consciousness_snapshots`, `agent_consciousness`, `collaborative_time_sessions`.

There is also a legacy SQLite schema at `prisma/sqlite-schema.prisma` (dev only).

### AI Model Configuration

All model IDs are centralized in `lib/models/registry.ts`. Use `CLAUDE`, `OPENAI`, `MODEL_TIERS`, and `HISTORICAL_AGENT_TIERS` exports from there — **never hardcode model strings elsewhere**.

```ts
import {
  CLAUDE,
  MODEL_TIERS,
  HISTORICAL_AGENT_TIERS,
  resolveClaudeModel,
} from '@/lib/models/registry'
```

**Current default models (May 2026, Claude 4.x family):**

- `CLAUDE.OPUS` → `claude-opus-4-7` (rare, reflective/extended-thinking turns)
- `CLAUDE.SONNET` → `claude-sonnet-4-6` (substantive chat, opt-in)
- `CLAUDE.HAIKU` → `claude-haiku-4-5-20251001` (**default for historical agent chat**)
- OpenAI default: `gpt-4o-mini` (Monica + last-ditch fallback)
- Free tier: `llama-3.3-70b-versatile` via Groq (quota fallback + bulk actions)

**Cost tiers for historical agent chat** (resolved server-side by `backend/main.py`):

| Tier         | First-choice model             | When                                                                |
| ------------ | ------------------------------ | ------------------------------------------------------------------- |
| `free`       | `groq/llama-3.3-70b-versatile` | **Default** — skips Anthropic and starts the free chain             |
| `cheap_fast` | `claude-haiku-4-5`             | Opt-in; cheap Anthropic with strong persona-following + cache reuse |
| `primary`    | `claude-sonnet-4-6`            | Opt-in via `modelTier` request param                                |
| `reflective` | `claude-opus-4-7`              | Rare; explicit only                                                 |

Tier is selectable per request and capped by env var `HISTORICAL_AGENT_MAX_TIER`. **Free chain order:** Groq → Cerebras (`gpt-oss-120b`) → Gemini (`gemini-flash-latest`) → OpenRouter (`deepseek/deepseek-v4-flash:free`) → OpenAI `gpt-4o-mini` (paid last-ditch). Skip happens automatically per missing env var. `GET /api/providers/health` pings every configured provider with a 1-token "hi" for debug visibility.

### Observability (Galileo & Admin Telemetry)

All AI interactions are logged through `lib/galileo-unified.ts` (`UnifiedGalileoService`). Configure with env vars `GALILEO_API_KEY`, `GALILEO_PROJECT`, `GALILEO_LOG_STREAM`. Set `GALILEO_FAIL_SILENTLY=true` to suppress errors when not configured.

The chat endpoint returns `metadata.cache.{read, write}` token counts so prompt-cache hit rate can be measured.

**Admin chats telemetry:** conversations are logged to the shared `"AgentConversation"` table. `/admin/chats` (`/api/admin/chats`, `lib/admin/chats.ts`) shows calls, failures and p50/p95 latency per model over 24 h and 7 d, and the latest 30 exchanges in full. A chat counts as failed when its response is empty or is the backend's `[All providers unavailable]` sentinel — the only failures that table records.

### Admin (`/admin/*`)

One route-level page per subsystem under `app/(admin)/admin/`, grouped in the sidebar as **Pulse / Agents / Economy & chain / Build / System** (`lib/admin/nav.ts`; `test/admin/admin-nav.spec.ts` fails if a page and its nav entry drift apart). The old single-page `AdminOperatorConsole.tsx` was split into these pages in 2026-09. Each page is backed by an admin-gated route that **owns the judgement about its own numbers**: routes return their payload _and_ an `AdminAlert[]`, and `/api/admin/alerts` fans out over HTTP (forwarding the caller's cookies) and merges those arrays into one ranked digest on the Overview. Never re-derive "is this bad?" in the UI — add the rule to the route that owns the number. Alerts may link with `tab:<id>`; `adminHref()` maps the id to its page.

| Route                        | Page                                                         | Covers                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `/api/admin/alerts`          | `/admin` (Overview)                                          | Merged digest, DB liveness, provider chain, fail-closed secrets                                                                      |
| `/api/admin/dashboard`       | Overview, Councils, Arenas, MCP, Infrastructure, Deployments | Shared sectioned read: users, roster, activity, Jing, MCP, councils, DB and backend liveness                                         |
| `/api/admin/users[/:id]`     | `/admin/users`                                               | Searchable directory with holdings; PATCH `role`/`verified`/`isAgentic` only                                                         |
| `/api/admin/onboarding`      | `/admin/onboarding`                                          | Signup → profile → chart → balance → chat → wallet funnel, per-user completion                                                       |
| `/api/admin/agents`          | `/admin/agents`                                              | Code roster vs `historical_agents`, chart provenance, agentic users linked to alchm.kitchen, wallets, 24h/7d activity                |
| `/api/admin/chats`           | `/admin/chats`                                               | Per-model calls, failures, p50/p95 (24h, 7d); recent chats                                                                           |
| `/api/admin/economy`         | `/admin/economy`                                             | ESMS supply/flow, faucet vs sink, **claim reconciliation**, subscriptions, Solana rail, sink pricing                                 |
| `/api/admin/solana`          | `/admin/solana`                                              | `asol_program` on devnet read live: upgrade authority, ProgramConfig, mints, AMM pools, Squads, deployer, workers, mainnet readiness |
| `/api/admin/planetary`       | `/admin/planetary`                                           | Measured ephemeris provenance, sprite roster, transit jobs, activation engine                                                        |
| `/api/admin/build`           | `/admin/build`                                               | GitHub: latest CI per workflow on main, open PRs with CI, deployment's distance behind main                                          |
| `/api/admin/codebase-health` | `/admin/build`                                               | Repo gates, natal-chart provenance debt, route test coverage, type escapes, unfinished-work markers                                  |
| `/api/admin/jobs`            | `/admin/jobs`                                                | Every Vercel cron from `cron_runs` heartbeats: WTEN's late/failing/retrying rules, misses, p95 vs limit                              |
| `/api/admin/wten-link`       | `/admin/wten`                                                | ASOL → WTEN delivery health per endpoint (`wten_deliveries`) and shared-secret match probes                                          |
| `/api/admin/recipe-latency`  | `/admin/recipes`                                             | `/api/generate-recipe` p50/p95/error rate from the Python backend's per-process window, vs WTEN's 45 s                               |

Load-bearing conventions in this surface:

- **A degraded read must never look like a healthy empty one.** Newer routes read each part with `readSection` (`lib/admin/section.ts`) into `{ ok: true, value } | { ok: false, reason }`, and the page renders "—" plus the reason; older routes yield `null`, list it in `degraded[]`, and raise an alert. Either way a failed read is never a 0 or an empty list.
- **Ephemeris provenance is measured, not assumed.** `/api/admin/planetary` asks the Swiss backend; on failure it reports what the _approximation_ would serve, stamped `vsop87-approximation`, and raises a critical alert. It never labels approximated output as Swiss.
- **Cron liveness is measured on `/admin/jobs`** from `cron_runs`: every scheduled route runs through `runCronJob` (`lib/cron/heartbeat.ts`), which records success / failure / timeout, gives the job a deadline (300 s project default − 15 s reserve), and answers 504 before Vercel would kill it. The older `/api/admin/planetary` panel still infers liveness from side effects. ⚠️ `cron_runs` and `wten_deliveries` need `bunx prisma db push` per environment; until then both pages say "not provisioned" rather than showing zeros.
- **Route-level admin pages** (`app/(admin)/admin/*`, `components/admin/pages/`) validate their payload with zod in `lib/admin/page-schemas.ts`, where each schema carries a compile-time drift guard against the server type; a failed read renders "—" plus the reason. The five older subsystem payloads (pulse, economy, planetary, codebase, onboarding) are validated at the envelope only (`LegacyEnvelopeSchema`). `test/admin/admin-route-guard.spec.ts` fails if any `app/api/admin/**` handler stops reaching an admin guard.
- **Serialisation:** `lib/admin/serialize.ts`. Prisma `Decimal` → `Number` (safe at `Decimal(12,4)`); Solana `BigInt` slots → **string**, never `Number`.
- **Mutations are narrow and audited.** Only `role`, `verified`, `isAgentic` are writable; balances are ledger-backed and deliberately not editable. Every mutation records to `admin_audit_log` before its side effect and fails closed when the audit write is unavailable. ⚠️ The table needs `bunx prisma db push` per environment; until then mutations are refused rather than applied un-recorded.
- **Codebase health is a build-time manifest**, `lib/admin/codebase-health-manifest.json`, regenerated with `bun run generate:codebase-health` (add `:full` for a `tsc` census). It is imported statically because Vercel ships a bundle, not the repo — an `fs` scan at request time would report a clean codebase precisely where it matters. The manifest reports its own age; a skipped census is reported as **unknown**, not zero.

Tests: `test/admin/` (`operator-console-routes.test.ts` for the older routes). Lint: `lib/admin/**` and `app/api/admin/**` are un-ignored in `eslint.config.js` — note that un-ignoring requires the **full ancestor directory chain** plus the subtree, or the negation is silently inert (several older entries in that list are inert for exactly this reason).

### RAG (Retrieval-Augmented Generation)

Agent knowledge is stored in ChromaDB (optional, Docker: `docker run -p 8000:8000 chromadb/chroma`). Ingestion pipeline at `lib/llamaindex/ingestion-pipeline.ts`. The semantic search endpoint is `app/api/agents/semantic-search/route.ts`. RAG analytics are tracked in `RAGQuery`/`RAGSource`/`RAGFeedback` Prisma tables.

**RAG augments persona, never replaces it.** In `backend/main.py:/api/chat`, retrieved chunks are wrapped as `<reference_material>` blocks placed after the persona, with explicit instructions that the agent should speak in their own voice and not quote excerpts verbatim. A minimum-similarity threshold (`RAG_MIN_SIMILARITY`) drops weak matches silently. ChromaDB outage degrades gracefully — chat works on persona alone.

### Feature Flags (env vars)

| Variable                                                                | Effect                                                                          |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_KINETICS_BACKEND`                                          | Use Railway for kinetics calculations (vs. local)                               |
| `NEXT_PUBLIC_PLANETARY_HOURS_BACKEND`                                   | Use Railway for planetary hour calculations                                     |
| `NEXT_PUBLIC_THERMODYNAMICS_BACKEND`                                    | Use Railway for thermodynamics engine                                           |
| `CROSS_BACKEND_SYNC_ENABLED`                                            | Sync planetary positions across backends                                        |
| `AI_GATEWAY_ENABLED`                                                    | Route Anthropic calls through an AI Gateway                                     |
| `HISTORICAL_AGENT_DEFAULT_TIER`                                         | Default tier for historical chat (`free` if unset)                              |
| `HISTORICAL_AGENT_MAX_TIER`                                             | Ceiling tier (`primary` if unset) — caps requested tier                         |
| `RAG_MIN_SIMILARITY`                                                    | 0.0–1.0 threshold below which RAG chunks are dropped (0.0 default)              |
| `GROQ_API_KEY` `CEREBRAS_API_KEY` `GEMINI_API_KEY` `OPENROUTER_API_KEY` | Free-chain providers — each is independently optional; missing keys are skipped |
| `ALLOW_SQLITE_FALLBACK`                                                 | One-time bridge: tolerate SQLite when DIRECT_URL is unset (Railway)             |
| `ALCHM_MCP_ENABLED`                                                     | Enable the FastAPI bridge to the Alchm data MCP server (`true` by default)      |
| `ALCHM_MCP_SERVER_PATH`                                                 | Path to the sibling `mcp-server/src/index.ts` data server                       |
| `ALCHM_MCP_DATABASE_URL`                                                | Optional DB URL passed only to the Alchm MCP subprocess                         |
| `ALCHM_MCP_HYDRATE_CHAT`                                                | Add live sky / ingredient / recipe MCP context to `/api/chat` (`true` default)  |
| `COSMIC_RECIPE_USE_MCP_CATALOG`                                         | Seed `/api/generate-recipe` with deterministic catalog candidates               |
| `PLANETARY_AGENTS_BACKEND_URL`                                          | Backend URL used by `backend/planetary_agents_mcp_server.py`                    |
| `PLANETARY_AGENTS_FRONTEND_URL`                                         | Frontend URL used by the Planetary Agents MCP feed tool                         |

### MCP Architecture

Planetary Agents now participates in a two-layer MCP network:

- **Alchm data MCP server** — sibling WTEN Bun server exposing `get_live_sky_transits`, `alchemize_ingredients`, and `generate_cosmic_recipe`.
- **Planetary Agents MCP server** — `cd backend && python3 planetary_agents_mcp_server.py`, exposing `chat_with_planetary_agent`, `get_agent_feed_discussion`, and `synthesize_culinary_debate`.

FastAPI consumes the Alchm server through `backend/alchm_mcp.py`, appending deterministic tool output to the chat reference block after RAG. External MCP clients can launch the Planetary Agents server directly for persona/cognitive tools.

**MCP telemetry.** The backend exposes operator telemetry at `/api/admin/mcp-summary`, `/api/admin/mcp-status`, and `/api/admin/alchm-mcp-errors` (all gated by `INTERNAL_API_SECRET`). Consumed by WTEN's external admin panel AND by this repo's `/admin` console: secret-gated proxy routes exist under `app/api/admin/{mcp-summary,mcp-status,alchm-mcp-errors}` and `McpInvocationsPanel` renders them under the admin "MCP Invocations" tab. The proxies fail closed (503) when `INTERNAL_API_SECRET` is unset — there is deliberately no fallback value in code; set the same value on Vercel and Railway.

### TypeScript Errors

`next.config.mjs` sets `typescript: { ignoreBuildErrors: true }` — production builds succeed despite TS errors. The repo has a tracked linting campaign (`bun run linting-campaign:*` scripts) for gradual resolution. Do not let this become an excuse to introduce new type errors.

### Path Aliases

`@` resolves to the project root. Use `@/lib/...`, `@/components/...`, `@/app/...`, `@/hooks/...`.

### Husky / Pre-commit

Pre-commit runs `lint-staged` (ESLint + Prettier) on staged `.js/.jsx/.ts/.tsx` and `.json/.md` files. Prettier will reformat your changes — don't fight it.
