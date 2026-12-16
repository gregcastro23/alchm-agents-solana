# Next Session Prompt — Upgrade `alchm.kitchen` (`WhatToEatNext-master`) Profile Page & Cross-Site Birth Chart Sync

> **Target Repository:** `/Users/cookingwithcastro/Desktop/WhatToEatNext-master` (`https://alchm.kitchen`)
> **Sibling Repository:** `/Users/cookingwithcastro/Desktop/AlchmAgentsSolana` (`https://agents.alchm.kitchen`)

Copy and paste the XML prompt below into a new chat opened in `/Users/cookingwithcastro/Desktop/WhatToEatNext-master`:

```xml
<session_handoff id="alchm-kitchen-profile-chart-upgrade" version="1.0">
  <metadata>
    <target_repo>/Users/cookingwithcastro/Desktop/WhatToEatNext-master</target_repo>
    <live_domain>https://alchm.kitchen</live_domain>
    <sibling_repo>/Users/cookingwithcastro/Desktop/AlchmAgentsSolana</sibling_repo>
    <sibling_domain>https://agents.alchm.kitchen</sibling_domain>
    <runtime>Bun (bun --bun run dev) | Next.js App Router | NextAuth / Auth.js v5</runtime>
  </metadata>

  <boot_sequence mandatory="true">
    <step order="1">Verify workspace clean state and current branch (`git status`, `git log -n 5 --oneline`) inside `/Users/cookingwithcastro/Desktop/WhatToEatNext-master`.</step>
    <step order="2">Inspect the current `alchm.kitchen` profile and chart stack before editing:
      - `src/app/(alchm)/profile/page.tsx`
      - `src/app/(alchm)/profile/components/BirthDataScreen.tsx`
      - `src/app/(alchm)/profile/components/useProfileManagement.ts`
      - `src/app/(alchm)/profile/components/onboardingApi.ts`
      - `src/app/(alchm)/profile/components/ProfileSettingsPanel.tsx`
      - `src/app/(alchm)/profile/components/RegisteredDashboard.tsx`
      - `src/app/(alchm)/profile/birthchart/page.tsx`
      - `src/components/profile/ProfileHeroCard.tsx`
      - `src/app/api/onboarding/route.ts`
      - `src/app/api/user/profile/route.ts`
      - `src/services/geocodingService.ts`
      - `src/utils/astrology/birthTimezone.ts`
    </step>
    <step order="3">Read the sibling implementation on `agents.alchm.kitchen` for exact API contract parity:
      - `/Users/cookingwithcastro/Desktop/AlchmAgentsSolana/app/api/internal/profile-sync/route.ts`
      - `/Users/cookingwithcastro/Desktop/AlchmAgentsSolana/lib/wten-profile-sync.ts`
      - `/Users/cookingwithcastro/Desktop/AlchmAgentsSolana/components/profile/ProfileChartEditorModal.tsx`
      - `/Users/cookingwithcastro/Desktop/AlchmAgentsSolana/lib/astrology/birth-timezone.ts`
    </step>
    <step order="4">Execute `modern-web-guidance` search/retrieve for `dialog` and `forms` before authoring the modal editor.</step>
  </boot_sequence>

  <hard_invariants mandatory="true">
    <invariant id="process-hygiene" mandatory="true">
      Always use `bun` / `bun --bun` (never npm/yarn). Check `lsof -ti:3000` before starting any dev server and tear down background processes on completion.
    </invariant>
    <invariant id="no-fabricated-astrology" mandatory="true">
      Never invent fallback planetary positions, signs, degrees, or Monica/Kalchm numbers. Propagate missing birth fields honestly or surface a clear prompt to complete/recalibrate birth coordinates.
    </invariant>
    <invariant id="timezone-and-location-preservation" mandatory="true">
      Always store and display the human-readable birthplace (`birthData.location`) alongside `latitude`, `longitude`, `timezone`, and `utcInstant`. Never overwrite the city display label with `${timezone} (${lat}, ${lon})` and never render `natalChart.birthData.dateTime` formatted with `timeZone: "UTC"` when displaying local birth wall-clock time.
    </invariant>
    <invariant id="shared-sync-auth" mandatory="true">
      Authenticate all server-to-server calls on `/api/internal/profile-sync` using constant-time comparison against `ALCHM_KITCHEN_SYNC_SECRET || INTERNAL_API_SECRET` (accepting `X-Sync-Secret`, `X-Internal-Secret`, or `Authorization: Bearer`). Fail closed (401) if missing or invalid, and never re-trigger outbound sync inside the inbound sync handler (no echo loops).
    </invariant>
    <invariant id="modern-dialog-a11y" mandatory="true">
      Build `ProfileChartEditorModal` on a native `&lt;dialog&gt;` opened via `showModal()` (no `role="dialog"` or `aria-modal`, `aria-labelledby` pointing to modal heading, `overscroll-behavior: contain` on `dialog:modal` and `dialog::backdrop`, `overflow: hidden` on `::backdrop`, pointer-bounds fallback dismiss for Safari, `autoFocus` on first control).
    </invariant>
  </hard_invariants>

  <completed_state do_not_reaudit="true">
    <summary>
      The sibling `agents.alchm.kitchen` (`AlchmAgentsSolana`) profile upgrade is complete, tested, merged, and live in production:
      - Built in-place `ProfileChartEditorModal` (`components/profile/ProfileChartEditorModal.tsx`) with Date, Local Birth Time, Birth Time Rectifier hook, LocationSearch, searchable IANA Timezone + DST offset badge, live Sun/Moon/Rising blueprint preview, and Saved Charts switcher.
      - Fixed `PATCH /api/profile` so saving birth info without a display name still updates `profiles.birthInfo`, `user_profiles`, and the primary `user_natal_charts` record, and pushes best-effort updates to `${ALCHM_KITCHEN_SYNC_URL}/api/internal/profile-sync`.
      - Added `GET` &amp; `POST /api/internal/profile-sync` on `agents.alchm.kitchen` returning `{ ok, found, email, paUserId, name, birthInfo, birthData }` (`dateTime`, `utcInstant`, `latitude`, `longitude`, `location`, `timezone`) and accepting inbound updates from `alchm.kitchen`.
      - Fixed multi-country Nominatim geocoding timezone attribution so results in different countries/states receive their own canonical IANA timezone.
    </summary>
  </completed_state>

  <next_horizon_backlog>
    <objective order="1" priority="P0">
      Replace full-page edit takeover with an in-place `ProfileChartEditorModal` across `alchm.kitchen`:
      - Create `src/components/profile/ProfileChartEditorModal.tsx` (native `&lt;dialog&gt;`) allowing users to edit Display Name, Birth Date (`type="date"`), Local Birth Time (`type="time"`), Birth City (`LocationSearch`), and IANA Timezone (searchable datalist + "Auto-detect from location" + live DST-aware UTC offset badge), plus an instant client-side Big-3 &amp; Elemental Balance preview and a 1-click "Import Chart from Planetary Agents" button.
      - Wire `ProfileChartEditorModal` directly into:
        - `src/components/profile/ProfileHeroCard.tsx` ("Edit Birth Chart" / "Refine Codex" button)
        - `src/app/(alchm)/profile/components/ProfileSettingsPanel.tsx` ("Recalibrate" button)
        - `src/app/(alchm)/profile/birthchart/page.tsx` (add "Edit Birth Chart" button in the Celestial Blueprint header)
      - Fix `src/app/(alchm)/profile/components/useProfileManagement.ts`: preserve human-readable `bd.location` when prefilling `birthLocation.displayName` instead of formatting `${bd.timezone} (${lat}, ${lon})`, and refresh `profileData` seamlessly in place after modal save without forcing a full-step takeover (`setCurrentStep("birth-data")` only for initial onboarding when no chart exists).
    </objective>

    <objective order="2" priority="P0">
      Fix birth coordinate &amp; local wall-clock time display on `alchm.kitchen` profile surfaces:
      - Fix `src/app/(alchm)/profile/components/ProfileSettingsPanel.tsx` (lines 110–119 currently pass `timeZone: "UTC"` when formatting `natalChart.birthData.dateTime`, which misdisplays local birth time or mixes UTC/wall-clock): display exact local birth date/time + `birthData.location` + `birthData.timezone` + computed UTC offset label (e.g. `Jul 15, 1990 · 14:30 · Chicago, IL · America/Chicago (UTC-5)`).
      - Add a compact **Birth Coordinates Summary Strip** inside `src/components/profile/ProfileHeroCard.tsx` showing birth date, local time, city (or an inline warning button to set city if missing), and timezone/offset so users can immediately see whether their chart inputs are wrong.
    </objective>

    <objective order="3" priority="P0">
      Implement two-way cross-site birth chart synchronization with `agents.alchm.kitchen`:
      - Add `src/app/api/internal/profile-sync/route.ts` (gated by `ALCHM_KITCHEN_SYNC_SECRET || INTERNAL_API_SECRET`):
        - `GET ?email=...`: returns normalized `{ ok, found, email, name, birthData }` from the WTEN database.
        - `POST`: accepts `{ email, name?, birthData: { dateTime, utcInstant?, latitude, longitude, location?, timezone? } }`, resolves/enriches coordinates via `enrichBirthDataWithInstant`, recomputes the full natal chart &amp; ESMS balances (reusing the shared chart calculation logic from `src/app/api/onboarding/route.ts`), and persists to `userDatabase` without triggering outbound push.
      - Add outbound helper `src/lib/agents/pushProfileChartToAgents.ts` and call it best-effort (non-fatal, 2.5s timeout) from `POST /api/onboarding` and `PUT /api/user/profile` whenever `natalChart` / `birthData` is updated, targeting `${PLANETARY_AGENTS_URL || NEXT_PUBLIC_AGENTS_APP_URL || "https://agents.alchm.kitchen"}/api/internal/profile-sync`.
      - Add authenticated `POST /api/user/profile/sync-agents` so users can pull their latest birth chart from `agents.alchm.kitchen` (`GET ${PLANETARY_AGENTS_URL}/api/internal/profile-sync?email=...`) into `alchm.kitchen` with one click from `ProfileChartEditorModal` or `ProfileSettingsPanel`.
    </objective>

    <objective order="4" priority="P1">
      Harden geocoding per-result timezones &amp; `birthData.location` round-trip:
      - Audit `src/services/geocodingService.ts` so multi-country/multi-state Nominatim search results (e.g. `"Boston"` returning MA, UK, TX) never leak a fallback city's timezone onto results in another country or state.
      - Ensure `birthData.location` is preserved end-to-end across `OnboardingRequestSchema`, `UserProfileUpdateSchema`, `userDatabaseService.ts`, `userProfileWireParser.ts`, and `ServerProfileResponseSchema`.
    </objective>

    <objective order="5" priority="P1">
      Clean up stray duplicate files, add tests, and ship via PR:
      - Inspect and remove any accidental duplicate files (`src/app/(alchm)/profile/[userId]/AgentProfile 2.tsx`, `src/app/(alchm)/profile/[userId]/page 2.tsx`) if unused.
      - Add Vitest coverage for `ProfileChartEditorModal` / `ProfileSettingsPanel` timezone formatting, multi-country geocoding timezone attribution, and `GET`/`POST /api/internal/profile-sync` + `POST /api/user/profile/sync-agents`.
      - Commit on a feature branch, open a PR, verify all tests/lint/typecheck pass, and merge to `main`.
    </objective>
  </next_horizon_backlog>

  <verification_gates mandatory="true">
    <gate name="unit-and-integration-tests">Run Vitest suites covering `birthTimezone`, `geocodingService`, `userProfileRoundTrip`, and the new `profile-sync` + profile editor tests (0 failures).</gate>
    <gate name="lint-and-typecheck">Run `bun run lint` (or scoped eslint) and `bun run typecheck` (`tsc --noEmit`) with 0 errors.</gate>
    <gate name="live-cross-site-parity">After merging &amp; deploying to `alchm.kitchen`, verify `GET /profile`, `GET /profile/birthchart`, `GET /api/geocoding?q=Boston`, and confirm editing a chart on `alchm.kitchen` reflects on `agents.alchm.kitchen` (and vice versa).</gate>
  </verification_gates>
</session_handoff>
```
