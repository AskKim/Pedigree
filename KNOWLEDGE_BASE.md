# The Free Pedigree Project — Knowledge Base

<!-- GENERATED FILE: do not edit by hand. The prose lives in docs/knowledge/*.md and the facts are read from the tree. Regenerate with `npm run knowledge:write`; `npm run verify:knowledge-base` fails when this file is stale. -->

This is the single map of the repository at version `0.1.0-alpha.3`: what the product is, how every layer works, which dependencies it carries, how the offline build and the native shells are produced, which invariants the gates defend, and which bugs taught those lessons. It is written for two readers at once — a person new to the project and an assistant about to change it — and every chapter therefore opens with a plain-English half before the technical half.

Read it top to bottom once; afterwards use the table of contents and the generated tables as the index. Nothing here replaces the binding rule files (`AGENTS.md`, `prompts/master_system_prompt.md`, `GEMINI.md`), the folder READMEs, `MODULES.md` (every source file, classified) or `docs/decisions/decisions.json` (every settled decision). It is the explanation those documents assume you already have.

## Contents

- 01 — The system at a glance
- 02 — The front end
- 03 — Data, storage and recovery
- 04 — The livestock domain
- 05 — Engine, features and the composition root
- 06 — Build, offline shell, native wrappers and delivery
- 07 — The engineering system
- 08 — History and hard lessons
- 09 — Evaluation and review
- 10 — The live repository and the dev repository

---

## 01 — The system at a glance

The Free Pedigree Project is a free, offline-first record book for livestock breeders: animals,
pedigrees, breedings, chores, feed, weights, sales, shows and the money around them. It is a single
React + Vite + TypeScript progressive web app with no account, no server and no upload. The database
is a real SQLite file that lives on the device, which is what makes the same records usable at
cage-side with no signal and portable to another device as a file.

### PART 1 — FOR HUMANS

**What it does.** You name your barn once, pick the species you keep, and the app gives each species
its own workspace: a herd list with an animal page, a breeding lab that predicts due dates and coat
colours, a pedigree explorer, a chore board that fills itself in when you log a breeding, a feed
ledger, a show record, a simple client list for buyers, a journal, and reports you can print.

**Where your data lives.** On your device. In a browser the app runs SQLite inside the page and keeps
the database file in the browser's own storage. In the Android app the same file is handed to the
native side so it survives the browser clearing its cache. There is no login, so there is nothing to
recover from a server: the app instead offers backups (a file you keep anywhere), a vault of rolling
copies, and a plain warning when a browser might clear storage.

**What it can and cannot do offline.** Everything works offline, including printing and exports. The
few things that ever touch the network are optional and off until asked for: a short weather strip on
the breeding calendar, the one-time download of the OCR engine the first time you scan a paper
pedigree (from the app's own address, then cached), and Google Calendar when the owner connects it.
Device-to-device sync works over your local network or a cloud folder you already own.

**Offline-first is not offline-only.** The promise is that no feature *needs* the network, not that the
app refuses it. The calendar is the clearest example: chores export to an `.ics` file with no
connection at all, and the same chores can be sent to Google Calendar — or read back — by pressing a
button, which is the only thing that opens Google's consent screen. Nothing on that path runs on
launch, on a reload, or in the background, so a device with no signal never leaves the page, and a
user who never connects still has every calendar feature through the file. When a feature does reach
the internet, it says what leaves the device before it does, and it acts as the account holder's own
Google account rather than through a server of ours, because there is none.

**What ships.** The live app is the GitHub Pages PWA; an Android APK is built from the same bundle by
a thin Kotlin WebView shell. The Apple (iOS/macOS) and desktop folders are contracts and blueprints,
not released apps — they exist so the storage and print bridges can be implemented without changing
the web app.

**What is deliberately not built.** There is no account, no telemetry, no analytics and no AI service.
Sending a whole herd phone-to-phone by scanning a QR code is planned, not implemented. Genetics output
is labelled a prediction because it is not signed off by a breed expert.

**Who it serves & how it grows (`PRODUCT_CHARTER.md`, `SPECIES_AND_SHARING_SPEC.md`).** Built for 4-H/FFA
youth, homesteaders, and small breeders in plain English (zero tech jargon in user-facing copy) under
`AGPL-3.0-or-later` with inbound `Apache-2.0` dual-licensing. Development is **rabbitry-first** (other
species slots exist so imports never drop records, without leading public copy with "11 species"). Under
the **Real-Breeder Data Rule**, new species (Goats via HerdBoss samples, then Cavies) and specialized
modules (Wool, Commercial Production) wait for real breeder sample records and an active tester.

### PART 2 — FOR AI / DEVELOPERS

**Stack and runtime.** React 19 + React DOM, Vite 8 (Rolldown-backed) + `@vitejs/plugin-react`,
TypeScript 7, Tailwind CSS 4 through `@tailwindcss/vite`, and `vite-plugin-pwa` in `injectManifest`
mode. Browser persistence is `sql.js` (SQLite compiled to WebAssembly) with the raw database image
stored through an `IStorageAdapter` — IndexedDB by default, native SQLite through the bridge in a shell.
There is no application backend, no database server and no required environment variable; `vite.config.ts`
hard-codes `base: '/'` and `0.0.0.0:3000` so an import never prompts for configuration.

**Shape of the source tree.** Four boundaries, enforced by `verify:layers` and the isolated typechecks:

1. `src/engine/` (`@engine/*`) — content-agnostic primitives, codecs, bridges, storage contracts and
   sync. It contains zero livestock vocabulary and may only import itself.
2. `src/features/` (`@features/*`) — self-contained engines (CSV import/export, backup vault, document
   export, ICS calendar, OCR parsing, reminders) that take their vocabulary from the caller. No
   sibling-feature imports, no React, no domain imports.
3. `src/domain/` (`@domain/*`) — the livestock and pedigree rules: records, genetics, COI, calendars,
   tasks, importers, exporters, reports and the improvement registry. Pure TypeScript: no DOM, no
   storage, no hooks.
4. `src/app/` (`@app/*`) — the only composition root. It builds the storage adapter, the platform
   bridge and the feature modules, and exposes them through ports; `src/hooks/` holds the single store
   hook the screens read, `src/components/` holds the React screens, `src/storage/` holds the browser
   implementations, `src/utils/` is the swappable browser edge and `src/native/` is the bridge surface
   the shells call.

**The request path, end to end.** `index.html` loads `src/main.tsx` (boot-locked by SHA-256 in
`BOOT_ENTRY_LOCK_CHECKSUMS`), which installs crash handlers, registers the service worker in a
production build and mounts `CrashErrorBoundary` around `src/App.tsx`. `App.tsx` reads the route from
`?route=`/path and renders `ROUTE_VIEWS[route]` from `src/components/routes/index.tsx`; each route is a
lazy module. Screens read `useWorkspaceStore()`, which was handed an adapter and a bridge by
`pedigreeAppWiring.ts`. A write goes through the store's queue into the SQLite adapter, which executes
SQL in the in-memory database and persists the resulting bytes; a read rebuilds a domain snapshot from
the tables. The native bridge, OPFS vault, workers and sync channels hang off the same store.

**Product surface.** Twenty-five routes: home (all-species landing), dashboard (one species), herd,
bench, breeding, growth, genetics, tasks, shows, calendar, pedigree, feed, economics, crm, reports,
memo, journal, judge, importExport, settings, development, prompts, suggestions, admin and workflows.
Each species owns its data; animals, breedings, tasks, cages, care logs and shows all carry a
`species` field and the store narrows to the active one.

**Version and release identity.** `package.json` `version` is `0.1.0-alpha.3`; `public/version.json`
carries `appVersion` 0.1.0-alpha.3, `schemaVersion` 6 and `minDirectUpgradeSchema` 4; `upgradeGate.ts`
holds `CURRENT_APP_VERSION`, and the Android `versionName` must match. `verify:versions` fails on any
drift, and `public/status.json` / `version.json` are fetched uncached so a stale cached shell cannot
claim to be current.

**Repository footprint (generated).**

- **Version:** `0.1.0-alpha.3` (check `public/version.json`, `src/domain/upgradeGate.ts` and the Gradle `versionName` agree).
- **Source files:** 758 TypeScript/TSX/CSS files, 262,678 lines.
- **Tests:** 852 test files, 260,290 lines, run by Vitest.
- **Module split:** 758 non-test modules — 87 reusable framework modules (engine, features, reusable utils) and 671 content-specific modules.
- **npm scripts:** 129 declared in `package.json`.

| Layer | Files | Lines |
| --- | --- | --- |
| `src/components/` | 312 | 111,034 |
| `src/domain/` | 175 | 75,996 |
| `src/storage/` | 48 | 22,759 |
| `src/hooks/` | 71 | 18,962 |
| `src/engine/` | 48 | 13,558 |
| `src/app/` | 59 | 8,253 |
| `src/utils/` | 17 | 4,825 |
| `src/features/` | 22 | 2,644 |
| `src/App.tsx/` | 1 | 1,596 |
| `src/native/` | 1 | 1,417 |
| `src/index.css/` | 1 | 1,042 |
| `src/sw.ts/` | 1 | 476 |
| `src/main.tsx/` | 1 | 88 |
| `src/virtualModules.d.ts/` | 1 | 28 |

**Module split (generated).**

Generated from the live tree with the same classifier as `MODULES.md` (`src/domain/moduleCatalog.ts`). `MODULES.md` remains the file-by-file index; this is the shape.

| Group | Modules | Share |
| --- | --- | --- |
| Engine foundation (`src/engine/`) | 48 | 6.3% |
| Non-content features (`src/features/`) | 22 | 2.9% |
| Reusable utilities (`src/utils/`) | 17 | 2.2% |
| Domain engines (`src/domain/`) | 175 | 23.1% |
| App composition (`src/app/`) | 59 | 7.8% |
| Storage adapters (`src/storage/`) | 48 | 6.3% |
| Native bridge (`src/native/`) | 1 | 0.1% |
| State hooks (`src/hooks/`) | 71 | 9.4% |
| UI screens (`src/components/`) | 312 | 41.2% |
| Root entry & styles (`src/`) | 5 | 0.7% |
| **Total** | 758 | 100% |

**Release staging & canonical specs (`ALPHA_TO_BETA_SPEC.md`, `PRODUCT_CHARTER.md`).**
- **V3–V4 (Alpha & Personal Barn):** Modularity baseline, V4 engine extraction, and isolated personal-barn dogfooding (4 day-one must-haves: Google Calendar import, basic breeding/nest-box tasks, minimal `name` + `earNumber` animal skeletons, and reliable CSV/backup export).
- **V5–V6 (Open Public Alpha):** Build-time `MODULE_STATUS` hiding keeps unfinished modules/tables out of the release; the **Alpha Preview Import** for Everbreed/Hutch and Evans (core fields only; unmapped fields left behind until Beta) is a planned guardrail, not a shipped import: the hidden Evans `.HTM` chart reader was removed on 2026-12-15, a `.XPEDX` reader and exporter remain post-V3 work, and the Everbreed/Hutch work sits after V3 and before V4.
- **Beta (Schema Lock):** Forward-compatible database schema freeze, full lossless import preservation, and post-V4 bolt-on extensibility (`CONTRIBUTING_VISION.md`).
- **Canonical `/grill-me` specs:** `AskKim/buffy` `PRODUCT_CHARTER.md`, `AskKim/buffy` `specs/BARN_UX_SPEC.md`, `AskKim/buffy` `specs/LOSSLESS_IMPORTS_SPEC.md`, `AskKim/buffy` `specs/BACKUP_RECOVERY_SPEC.md`, `AskKim/buffy` `specs/ALPHA_TO_BETA_SPEC.md`, `AskKim/buffy` `specs/SPECIES_AND_SHARING_SPEC.md`, `AskKim/buffy` `CONTRIBUTING_VISION.md`.

**Where to go next.** Chapter 02 explains the front end, 03 the data, 04 the domain engines, 05 the
engine/feature/app layers, 06 the build and the shells, 07 the engineering system and every
dependency, 08 the bugs that shaped the rules, and 09 the evaluation this document was written from.

---

## 02 — The front end

The front end is one React page with twenty-five routes, a single store hook, a Tailwind design system and a
deliberate offline/mobile posture. There is no router library: the route is a value in the store,
mirrored into the URL as `?route=` and as a real path for the prerendered pages.

### PART 1 — FOR HUMANS

**What you see.** The app opens on a 10-second plain-English welcome (`GettingStartedScreen`) with **"Set Up My Barn"** and a one-tap **"Just Exploring? Open with Sample Rabbits"** shortcut, or on a landing page listing every species you keep. Core herd, breeding/kindling, tasks/calendar, pedigrees, import/export, backups and recovery stay always on; advanced tools (Show/Judge, Money/Mileage, CRM, Feed/Processing/Wool, Youth Books) stay opt-in. Planned **Barn Quick-Entry** targets gloved-hand use (Log Breeding, Record Kindling & Kit Count, Log Weight, Foster Kits) using large tap targets and steppers.

**How it behaves on a phone.** Screens are built for a narrow window first: large touch targets, a
bottom-safe layout that respects the notch and the home indicator, forms that shrink above the
on-screen keyboard instead of hiding the field you are typing in, and virtualised lists so a herd of
thousands does not freeze the page. Every screen is lazy-loaded, so opening the app does not download
screens you never visit.

**What happens when something breaks.** A crash shows a recovery screen with a downloadable support
file rather than a blank page. A failed background job raises a dismissible toast instead of blocking
the screen. If the browser has cleared its storage, the app notices and offers recovery instead of
pretending the barn is empty. If a new version is available, the app tells you and reloads once, on
your terms.

**Look and feel.** A warm paper-and-forest palette with a terracotta accent, three self-hosted type
faces (Fraunces for headings, Plus Jakarta Sans for text, JetBrains Mono for figures), and a real dark
theme. Fonts are served from the app itself, so the first offline launch still renders correctly.

### PART 2 — FOR AI / DEVELOPERS

**Boot sequence.** `index.html` → `src/main.tsx`:

1. `src/utils/es2018Shims` loads first (the build targets ES2018 / Chrome 68 / Safari 12).
2. `installGlobalCrashHandlers()` (from `src/storage/crashLogger.ts`) is installed unless a preflight
   block flag is set.
3. In a production build `initPwaUpdater(registerSW)` owns service-worker registration and the
   single-reload update handshake; in dev the app unregisters any worker, clears caches and reloads
   once so a stale preview cannot serve old code.
4. `createRoot(...).render(<CrashErrorBoundary><App /></CrashErrorBoundary>)`, then
   `window.__PEDIGREE_BOOT_OK__ = true`.

`src/App.tsx` is boot-locked and must not be edited casually. It owns the shell chrome, not screens:
the header (route title, species switcher, theme toggle, install/offline banner, overflow menu), the
route render, the four app-level lazy dialogs (`ShellModals`), keyboard inset, route memory, and the
`PlatformBridgeProvider`. It reads `isAppRouteEnabled` so a hidden module's route, navigation, shortcut
and `?route=` deep link all disappear together.

**Route table (generated).**

The table below is generated from `src/components/routes/index.tsx` (the ids), each route module's `label`, `src/domain/deepLinkRoutes.ts` and `MODULE_STATUS`. 25 routes exist; 14 accept an outside `?route=` link.

A route that is not deep-linkable is reachable by in-app navigation only: a `?route=` for it (or for an id that does not exist) resolves to the dashboard. A `hidden` module loses its route, navigation item, shortcut and deep link together, and the build stops emitting its screen module.

| Route id | Page title | Deep link | Module | Route module | Lines |
| --- | --- | --- | --- | --- | --- |
| `home` | All Species | no | shell | `src/components/routes/home.tsx` | 107 |
| `dashboard` | Species Dashboard | yes | active | `src/components/routes/dashboard.tsx` | 50 |
| `herd` | Herd Registry | yes | active | `src/components/routes/herd.tsx` | 58 |
| `bench` | Bench | yes | active | `src/components/routes/bench.tsx` | 43 |
| `breeding` | Breeding Record | yes | active | `src/components/routes/breeding.tsx` | 46 |
| `growth` | Growth & Survival Lab | yes | hidden | `src/components/routes/growth.tsx` | 34 |
| `genetics` | Genetics Lab | no | hidden | `src/components/routes/genetics.tsx` | 34 |
| `tasks` | Tasks | yes | active | `src/components/routes/tasks.tsx` | 42 |
| `shows` | Shows & Events | yes | hidden | `src/components/routes/shows.tsx` | 48 |
| `calendar` | Calendar | no | hidden | `src/components/routes/calendar.tsx` | 46 |
| `pedigree` | Pedigree Explorer | yes | active | `src/components/routes/pedigree.tsx` | 58 |
| `feed` | Feed Ledger | no | hidden | `src/components/routes/feed.tsx` | 44 |
| `economics` | Economics & 4-H Ledger | yes | hidden | `src/components/routes/economics.tsx` | 43 |
| `crm` | Client CRM & Waitlist | no | hidden | `src/components/routes/crm.tsx` | 43 |
| `reports` | Reports | yes | hidden | `src/components/routes/reports.tsx` | 35 |
| `memo` | Memo Pad | yes | active | `src/components/routes/memo.tsx` | 51 |
| `journal` | Personal Journal | yes | hidden | `src/components/routes/journal.tsx` | 37 |
| `judge` | Judge's Notebook | no | hidden | `src/components/routes/judge.tsx` | 40 |
| `importExport` | Import/Export | yes | active | `src/components/routes/importExport.tsx` | 89 |
| `settings` | Settings | yes | shell | `src/components/routes/settings.tsx` | 32 |
| `development` | Development | no | active | `src/components/routes/development.tsx` | 31 |
| `prompts` | Prompts Directory | no | active | `src/components/routes/prompts.tsx` | 33 |
| `suggestions` | Suggestion Backlog | no | active | `src/components/routes/suggestions.tsx` | 32 |
| `admin` | Admin | no | hidden | `src/components/routes/admin.tsx` | 59 |
| `workflows` | Workflows | no | active | `src/components/routes/workflows.tsx` | 33 |

Adding a screen is one module in `src/components/routes/` (file name = route id) plus one row in each of
`ROUTES`, `ROUTE_VIEWS` and `ROUTE_LABELS`; `App.tsx` is never touched. `lazyRoute.tsx` wraps each module
in `lazyNamedRoute`, which adds a loading fallback, a chunk-load retry, a one-time reload when a stale
chunk hash 404s after a deploy, and a route-level error boundary.

Two properties of a route are easy to miss because the id alone does not imply them, which is why the
generated table has a column for each. First, only the names in `DEEP_LINKABLE_ROUTE_NAMES`
(`src/domain/deepLinkRoutes.ts`) are accepted from an outside `?route=` link; the rest are in-app
navigation only, and a link to one resolves to the dashboard rather than a half-empty screen. Second,
`MODULE_STATUS` decides whether the route exists at all: a `hidden` module loses its route, nav item,
shortcut and deep link together, and the production build omits its screen module. `home`, `settings`
and `development` are shell routes and have no module status. In practice `?route=crm` lands on the
dashboard while `?route=herd` opens, and that is the allowlist, not a bug.

**The screens.** `src/components/` holds the top-level screen/modal modules plus extracted presentational
folders. The grouping is:

| Area | Screens and panels |
| --- | --- |
| Shell and onboarding | `HomeSpeciesScreen` (all-species landing), `GettingStartedScreen` (name, species, empty/sample/import), `RouteHeading`, `PwaInstallBanner`, `SampleDataNotice`, `AboutModal`, `HelpDocumentationModal`, `DialogShell`, `CrashErrorBoundary`, `DevelopmentErrorBoundary`, `AsyncErrorToastHost`, `WipedStorageRecoveryModal`, `ShellModals` |
| Species hub | `SpeciesDashboardScreen`, `SpeciesHubBlocks`, `speciesDashboard/*` (attention alerts, pulse strip, feed block, cages list/header/new-form, shows list/editor/results/certificates, breedings block, task rows/checkoff tray/new-task form, pen card/editor/assignment) |
| Herd | `HerdScreen`, `AnimalEditorModal`, `AnimalPhotoGallery`, `SearchableParentPicker`, `CarrierTraitCombobox`, `SpeciesEditorModal`, `SpeciesMigrationModal`, `ColdStoreModal`, `herd/*` (care journal, batch print, weight trend, leg lightbox, modal suspense) |
| Breeding and genetics | `BreedingScreen`, `BreedingCalendarPanel`, `CalendarIntegrationModals`, `CoatExplorerSandbox`, `ColoredGenotypeDisplay`, `ColorGeneticsNotice`, `PairingComparisonMatrix`, `FounderAndHeritabilityPanel`, `GrowthAndSurvivalLab` |
| Pedigree and print | `PedigreeScreen`, `PrintPreviewModal` (sandboxed iframe), `PedigreeOcrScannerPanel`, `ExternalImporterPanel` |
| Records and operations | `BenchScreen`, `SchedulerGantt`, `FacilityPenBoard`, `JournalScreen`, `ReportsScreen`, `SpeciesMemoScreen`, `FeedLedgerScreen`, `WoolHarvestPanel` |
| Money, clients, shows | `ClientCrmScreen`, `EconomicsLedgerScreen`, `MileageTaxPanel`, `JudgeNotebookScreen` |
| Import/export and sync | `ImportExportHubScreen`, `UnifiedBackupVaultPanel`, `CloudAppFolderSyncPanel`, `importExport/ExportersSection` |
| Settings and developer tools | `SettingsAndSyncScreen`, `HealthReferencePanel`, `DeviceCapabilityCard`, `ImageCompressionNotice`, `DevelopmentScreen`, `DiagnosticsAndSupportPanel`, `PromptsDirectoryScreen`, `AdminScreen`, `AdminBuildStamp`, `ModuleReferenceScreen`, `HumanAttentionRegisterPage`, `SuggestionsBacklogScreen`, `MarkdownLite` |

Each `*StoreProps.ts` seam (`herdScreenStoreProps`, `settingsScreenStoreProps`,
`importExportHubStoreProps`, `developmentScreenStoreProps`, `speciesDashboardStoreProps`) narrows the
store to a `Pick` for that screen. `verify:facades` fails when a component imports the workspace store
directly instead of going through a facade.

**The store.** `src/hooks/useWorkspaceStore.ts` is the one public state surface — a flat object of
state plus actions with **207 frozen keys**, checked by `verify:contract` against
`src/hooks/__tests__/storeContract.keys.json` and documented in `docs/contracts/store-contract.md`.
Its internals are 66 modules under `src/hooks/workspaceStore/`, split by concern rather
than by feature: pure policy (`backupReminder`, `photoCacheBudget`, `speciesSelectors`), controllers
(`entityCrudController`, `backupImportController`, `restoreOrchestrator`), ports and slice plumbing
(`slicePorts`, `storePorts`, `collectionActionDeps`), context slices (`syncStateSlice`,
`syncConflictSlice`) and the `use*` sub-hooks that each own one cluster of actions. A mutation belongs
in a sub-hook + controller; a new storage path is not allowed — every write goes through the store's
queue and every restore through `runDestructiveRestore`.

**State rules.** Species isolation is computed with `isSameSpecies(...)`; switching species resets
selected animal ids so one species' records cannot leak into another's screens. Route resolution itself is `routePaths.ts` (route ↔ path, the `?route=` alias and the
deep-link allowlist), and `sampleData.ts` backs the "explore with a sample herd" path.
`useLastRouteMemory` stores the last deep-linkable route (a share link still wins, and unknown values
are ignored).
`useRouteChrome` sets `document.title`, scrolls the window back to the top and moves focus to the
route heading, which is how a screen change is announced to a screen reader and starts at the top
instead of wherever the previous screen had been scrolled.

**Design system.** Tailwind v4 is imported in `src/index.css` (`@import "tailwindcss"`), with a
`@custom-variant dark` on `.dark`. Design tokens are CSS custom properties, not Tailwind theme colours:
`--workspace-canvas/surface/subtle/border/control-border/ink/muted`, `--workspace-sage*`,
`--workspace-terracotta*`, `--workspace-slate*`, `--workspace-danger*`, each with a light and a dark
value; `--ui-*` aliases sit on top for shared components. Brand faces are self-hosted from
`public/fonts/` with a latin `unicode-range`, so non-latin names fall through to the platform stack
instead of rendering tofu. The in-app theme is an explicit class, not `prefers-color-scheme`;
`themeColorSync` collapses the two pre-script `theme-color` metas into the user's choice at runtime.

**Accessibility.** Every dialog renders `DialogShell` (`role="dialog"`, `aria-modal`, accessible name,
backdrop dismissal) and uses `useAccessibleDialog` for focus trap/restore and Escape; writes use
`useAsyncSubmitLock` (and `useAsyncKeyedLock` for per-row actions) so a double tap cannot submit twice.
`ComboboxNav` supplies WAI-ARIA arrow/Home/End maths. `verify:a11y-targets` fails a control smaller
than the 24px WCAG 2.5.8 floor or an icon-only control with no accessible name. `verify:reflow` and
`verify:reflow-browser` measure every deep-linkable route at 320×512, 360×640 (the narrowest phone width
in the 360px–639px band) and 640×512 for horizontal overflow or an empty render.

**One page heading, and the footer stays on every page (owner's decision, 2026-12-12).** Every page
carries exactly one `<h1>` and that heading has `id="page-title"`. `RouteHeading` renders it for the
five routes whose screen has no heading of its own (`home`, `dashboard`, `herd`, `breeding`,
`pedigree`); every other screen names itself, and an in-place view of the Admin screen — `RunPage`,
`HumanAttentionRegisterPage` — uses the same id. The first-run setup page marks its heading with
`data-getting-started-heading`, because the browser sweep finds it while Getting Started covers the
app. `src/components/__tests__/routeTable.test.tsx` mounts the shell heading beside every one of the
25 route views and fails on a second `<h1>`, on none, or on one without the id. The rule exists because
`useRouteChrome` moves focus to `main h1, #page-title` after a navigation: two headings give a
screen-reader user two page titles, and none drops focus on `<main>`. The keyboard-shortcut footer
stays, and it now renders on every route. It is shell chrome, not page content, and the six route
exceptions it used to carry (`settings`, `importExport`, `development`, `prompts`, `suggestions`,
`hider-helper`) made the frame change shape between screens for no gain. It keeps `hidden md:flex`, so
no phone and nothing in the 360px–639px band shows it. Do not reopen either rule without the owner.

**Mobile mechanics.** `viewport-fit=cover` plus `env(safe-area-inset-*)` handles the notch;
`interactive-widget=resizes-content` asks the browser to shrink the layout for the keyboard, and
`useKeyboardInset` publishes `--kb-inset` for browsers that ignore it. `useVirtualWindow` is a
zero-dependency scroll virtualizer used by long lists and tables.

**The dev preview is not the production build.** `npm run dev` serves every screen (nothing is hidden),
injects no CSP, does not prerender and unregisters any service worker, so a dev-only bug cannot prove a
production-only one. Two dev plugins are coupled to Vite internals and must not be "simplified":
`stripViteHmrClientPlugin` removes the client script tag and `stubViteHmrClientPlugin` answers
`/@vite/client` with a stub, because HMR/WebSocket are deliberately off. The stub must keep
`updateStyle` and `removeStyle` real: every CSS import in dev is transformed into
`import { updateStyle } from '/@vite/client'`, so no-oping them served the entire preview unstyled
while `dist/` was fine (found and fixed in IMP-566). The first visit to a heavy route in dev compiles
hundreds of modules — Import/Export takes several seconds before it replaces its loading line — which is
a dev-server cost, not a production one.

**Performance posture.** Screens are lazy routes; icons are rewritten to per-icon ESM in dev to keep the
preview under mobile Chrome's memory ceiling; inline dev sourcemaps are stripped in the dev middleware;
the production build groups vendor React, icons, SQLite, zip, storage, domain foundations and the
registry into named chunks so the boot set stays flat, and `verify:chunks` ratchets boot chunk count,
largest chunk and precache size. `photoHydration` keeps only thumbnails in the snapshot and loads full
images through a bounded LRU.

**Printing.** `PrintPreviewModal` renders generated documents in a `srcDoc` iframe with
`sandbox="allow-same-origin"` and `referrerPolicy="no-referrer"`; script never runs, but the parent can
still read `contentDocument` to paginate and print. Native shells instead hand styled HTML to the
platform print bridge.

**Error containment.** `CrashErrorBoundary` is the app-level net; `DevelopmentErrorBoundary` contains
the developer console; `AsyncErrorToastHost` surfaces failed background work; `crashLogger` keeps a
ring buffer, records memory and produces the support bundle shown on the crash screen. A crash loop is
circuit-broken so the app does not reload forever.

**Front-end invariants.** No screen imports `src/storage` or `sql.js` (use the store or an
`@app/ports` port — `verify:layers` and the empty `ui-storage-coupling-budget.json` enforce it); no
domain maths inline (a calculation belongs in `@domain/*` with a test); no boot-file edits (SHA-256
lock); no new eager import into the shell.

**Barn UX & recovery guardrails (`BARN_UX_SPEC.md`, `BACKUP_RECOVERY_SPEC.md`).**
- `GettingStartedScreen` leads with a brief plain-English value summary, one-tap sample-rabbits explore shortcut, and clear device-transfer import path.
- Never hide core herd/breeding/tasks/pedigree, import/export, backups, `WipedStorageRecoveryModal`, or stability controls behind optional module toggles.
- `WipedStorageRecoveryModal` stays free of storage jargon (`IndexedDB`/`OPFS`) in user-facing copy and links directly to Settings self-rescue tools if automatic recovery fails.
- `PrintPreviewModal` (`Print / HTML`) never blocks printing for incomplete records (missing ARBA #, weight, ancestors); surface gentle links back to the animal editor.
- Quick-Entry animal lookup reuses the existing animal-display preference (`full name` / `short name` / `ear number`).

---

## 03 — Data, storage and recovery

Persistence is the heart of this app: it is a real SQLite database, kept on the device, with no server
to fall back on. Every design choice here is about surviving a browser that clears storage, a phone
that runs out of memory, a user who restores an old backup, or two devices that edit the same animal.

### PART 1 — FOR HUMANS

**Your database is a real file.** The app runs SQLite (the same format used by many desktop programs)
inside the page and keeps the resulting `.sqlite` file in the browser's storage. You can export that
file and open it with other tools; you can import one back. That is the "no lock-in" promise.

**Three layers of safety ("two is one, one is none").** First, the browser is asked for persistent storage, and the app warns when
a browser may evict data. Second, a vault keeps rolling copies of the database in the browser's own
file system (or the Android app's private folder), so a bad restore can be undone. Third, you can make
a backup file at any time — Complete Archive (ZIP), readable JSON, encrypted archive, or raw SQLite — and
the app gently nudges you when online to keep an off-device copy (email or Drive). All three core
export formats stay available so a fallback always exists.

**What happens if the browser wipes everything.** On the next launch the app sees an empty database
where it expected one, says so in plain English (no storage jargon), and offers recovery: restore from a
vault copy, import a backup file, or start clean with sample data, with a direct link to Settings
self-rescue tools if automatic recovery fails.

**Lossless imports.** Bringing records in from spreadsheets or other apps preserves extra unmapped
columns on each animal record and holds unattached rows safely rather than discarding them; collisions
always ask the user (never silently overwrite), and a dual safety net (manual backup prompt + automatic
internal snapshot) runs before import.

**Two devices.** Files remain the primary, always-available path. On top of that, the app can sync over
your local network (two devices on the same Wi-Fi, no server) or through a cloud folder you already own.
Conflicts are shown to you rather than silently overwritten, and a clock that is wrong on one device
does not let an old edit win.

**The backup reminder compares content, not the clock.** Each export stamps a fingerprint of the
records it carried (`backupStatus.ts`, `computeBackupContentFingerprint`). The banner appears only
when the current records hash differently, so a save that changed nothing, or a clock tick in the
same minute, stays quiet; any changed field, new photo or deleted record always changes the hash. A
backup stored before the field existed still falls back to the updatedAt plus 60-second grace rule.

**Photos.** Full-size photos are not held in the app's memory all the time: the database keeps a
thumbnail, and the full image is loaded only when opened. Photos that belong to sold or deceased
animals can be packed into an archive file and offloaded, keeping the records but freeing the device.

### PART 2 — FOR AI / DEVELOPERS

**Schema.** `src/storage/sqliteSchema.ts` is the single DDL, shared 1:1 with the Android, Apple and
desktop containers. Change the schema there or not at all: a browser-only column silently breaks the
native shells. The current schema version is 6 (`public/version.json`), with
`minDirectUpgradeSchema: 4`; a schema delta of 2 or more routes through the upgrade gate's
pre-upgrade backup path.

23 tables are created by `PEDIGREE_SQLITE_SCHEMA` in `src/storage/sqliteSchema.ts`. The same DDL runs in the browser (sql.js), Android SQLite and the Apple/desktop native containers, so a column added here is a cross-platform migration.

| Table | What it holds |
| --- | --- |
| `workspace_settings` | The single settings row: barn name, theme, units, startup route, calendar and reminder preferences. |
| `species_profiles` | One row per species: gestation/weaning/rebreeding offsets, milestone templates, breed overrides and naming defaults. |
| `animals` | Herd records: identity, identifiers, sex/status, lineage ids, genotype, weights, ownership and sale fields. |
| `animal_photos` | Photo bytes and thumbnails per animal, including the archived/offloaded marker. |
| `cages` | Housing units (hutch, cage, pen, stall, pasture, colony) with capacity, row/position and feed settings. |
| `breedings` | Pairings and their dates, outcome counts, COI at pairing time and post-birth recalculation state. |
| `workspace_tasks` | Chores: category, priority, due date, linked animal/breeding and completion state. |
| `care_logs` | Per-animal care, health, weight and show-leg entries, including medications and withdrawal windows. |
| `shows` | Show events with date, sanctioning body, entry deadline and per-animal results payloads. |
| `feed_batches` | Feed inventory lots: brand, lot number, quantity, expiry and biosecurity purge window. |
| `feed_allocations` | Feed drawdowns against a batch, targeted at a cage, litter, animal or the barn generally. |
| `ledger_entries` | Economics ledger: income and expense rows with category, amount, date and 4-H/FFA book linkage. |
| `processing_logs` | Meat and pelt processing records: live/hanging weights, yields, pelt grade and status. |
| `youth_project_books` | 4-H/FFA project books: project identity, feed logs, expenses and show participation. |
| `client_contacts` | Client CRM contacts: buyer details, preferences, species scope and notes. |
| `waitlist_entries` | Buyer waitlist rows, matched against upcoming litters and reservations. |
| `animal_reservations` | Reservations and deposits tying a contact to a specific animal. |
| `wool_harvests` | Fibre harvests with weight, staple length, method and the IAGARB scorecard. |
| `mileage_logs` | Mileage trips for the tax report: date, purpose, distance and rate. |
| `journal_entries` | The private, date-organised per-species journal with tags and ratings. |
| `judge_clubs` | The judge's notebook: clubs, contacts and sanctioning bodies. |
| `judge_assignments` | Judging engagements: show, date, ring, fee and status. |
| `judge_expenses` | Judging-related expenses, attached to an assignment. |

**The adapter.** `webSqliteAdapter.ts` is the primary store. It loads `sql.js`, runs
`PEDIGREE_SQLITE_SCHEMA`, keeps the database in WASM memory, and persists the exported bytes. The
adapter is split by concern so each part is testable: `sqliteIdbPersistence.ts` (image persistence,
quota recovery, cache cleanup), `sqliteRowMappers.ts` (row → domain, numeric/enum sanitising),
`sqliteRowWriters.ts` (domain → row upserts), `sqliteMutationHelpers.ts` (transaction envelope, batch
write and multi-row delete shapes), `sqliteSnapshotReaders.ts` (read every table back into a snapshot)
and `storageAdapter.ts` (the `StorageAdapter` contract the UI consumes). `applySchemaMigrations` and
`readSqliteUserVersion` are exported for diagnostics and the upgrade gate.

**Persistence routing.** The adapter takes an optional `backingStore: IStorageAdapter`. In a browser
that is IndexedDB; inside a native shell the composition root passes the bridge-delegated adapter, so
the database image lands in native SQLite instead of WebKit storage. This is the fix for iOS: WebKit
purges IndexedDB and `localStorage` after seven unvisited days under ITP, so a registry living only in
WebKit storage is not durable. The requirement and the full eviction list are in
`docs/agent/rules/IOS_STORAGE_ROUTING.md`; the routing decision is made once, in `pedigreeAppWiring.ts`, and
is described in `docs/WIRING_GUIDE.md` § 2.

**OPFS and workers.** `opfsStorage.ts` owns OPFS detection and the `/tmp`, `/backups` and `/cold`
namespaces plus vault snapshots; `opfsTempStream.ts` is the worker-safe scratchpad and chunk streamer;
`archiveAndImport.worker.ts` does ZIP compression/extraction, large external parsing and support-bundle
packaging off the main thread, with `offThreadWorkerClient.ts` as the client and a main-thread fallback.
`capturedIdeasStore.ts` keeps the suggestions backlog in a dedicated IndexedDB database with an OPFS
`/ideas` mirror, a `localStorage` fallback, quota recovery and a 500-entry cap. Two lazy doors keep the
boot bundle small: `sampleSeedSnapshot.ts` is the only path to the sample-herd builder, used by an
explicit sample reset, and `imageOptimizationSpec.ts` in the domain holds the quality presets the
optimizer reads.

**Quota and eviction.** A `QuotaExceededError` is recoverable: purge `/tmp` and non-essential caches,
retry once, then surface an actionable message. `storageProtection.ts` requests persistent storage,
tracks install state, probes connectivity and keeps rolling local backups; `storageProbes.ts` checks
what the browser really allows before the app relies on it. `verify:memory` ratchets the photo-cache
budgets, mirror frequency and startup payload so a weaker tier never holds more than a stronger one.

**Snapshot and restore.** Every table is read back into a `WorkspaceSnapshot`; the store hydrates from
that snapshot and writes through mutation controllers. Backups are built as:

| Backup path | Module | What it produces |
| --- | --- | --- |
| Readable JSON | `syncAndExports.ts` | A versioned `.json` backup (schema v6; imports v3/v4/v5) with deterministic ids and ISO-8601 `updatedAt`. |
| Photo ZIP | `archiveAndImport.worker.ts` + `syncAndExports` | Records plus full-resolution photos, compressed off-thread. |
| Raw database | `webSqliteAdapter` | The literal `.sqlite` file for other tools or another device. |
| Portable vault | `@features/backup-vault` `portableVault.ts` | A framed archive with a SHA-256 payload digest, verified before restore. |
| Encrypted | `encryptedExport.ts` + `passphraseCrypto.ts` | PBKDF2-SHA256 + AES-256-GCM container, with clock-skew-aware UTC timestamps. |
| Pre-upgrade | `backupVault.ts` / `upgradeGate.ts` | A `_schemaVersion`-stamped safety copy taken before a migration. |

`archiveInspector.ts` is a dry-run before restore: it reports species and record conflicts without
writing. Every destructive restore goes through one orchestrator, `restoreOrchestrator.ts`, in one
order (decision record `docs/decisions/0001-destructive-restore.md`), because a half-applied restore
that fails midway is the worst outcome in the product. The Android shell additionally rotates five
verified snapshots in `filesDir/pedigree-vault/`.

**Sync.** `localSyncChannels.ts` defines `device_id`, a monotonic `logical_counter`, `sync_outbox`,
`sync_conflicts` and the delta transport. Records carry a monotonic `_rev` plus a clock-skew-adjusted
timestamp; `compareSameEntitySyncOperations` decides last-writer-wins per field rather than per record,
and a genuine collision is written to the conflict log for review (`syncConflictSlice.tsx`) instead of
being dropped. `syncOutbox.ts`, `syncConflictExpiry.ts` and `syncRetention.ts` bound the outbox and the
log. Transports: file-based deltas, LAN WebRTC (`p2pLanChannel.ts` over
`@engine/storage/lanWebRtcTransport`, signalling prefix `CP-LAN1:`), and an optional cloud app folder
(`cloudAppFolderSync.ts`) with a memory-only OAuth token store and a 403/507 quota circuit breaker.
None of them is required; the app is fully usable with all three off.

**Photos.** `webImageOptimizer.ts` compresses and generates thumbnails; `photoHydration.ts` is a
bounded LRU of full-resolution images; `photoMaintenance.ts` audits orphans and footprint. The snapshot
carries thumbnails only — `verify:memory` fails a full-resolution payload promoted into the thumbnail
slot. `ImageCompressionNotice` tells the user what a quality choice costs in storage before they commit.

**Background and lifecycle.** `backgroundFreezeCoordinator.ts` pauses work when a phone backgrounds the
app and resumes safely (over `@engine/storage/lifecycleCoordinator`); `crossTabSync.ts` keeps multiple
tabs from writing over each other; `pwaUpdateManager.ts` governs updates (`auto` / `notify` / `pinned`)
with an uncached gate check and a single reload; `crashLogger.ts` keeps the diagnostic ring and support
bundle; `reminderScheduler.ts` persists opt-in, permission mapping, snoozes and a delivered-key
watermark.

**Data invariants.**

- One schema for every platform; migrations are version-gated, atomic, and preceded by a dump.
- Pure calendar dates are `YYYY-MM-DD`; offsets use `Date.UTC(y, m, d + offset)` — never local-time
  arithmetic, never `new Date('YYYY-MM-DD')` comparisons across zones.
- Ids are UUID v4; `updatedAt` is ISO-8601 UTC; a record's `_rev` only increases.
- Short, atomic transactions; OPFS handles in `try/finally`; every temporary object URL revoked.
- A restore never runs in place: inspect, back up, then restore through the one orchestrator.
- Preserve Complete Archive (ZIP), JSON, and SQLite export/restore paths (`BACKUP_RECOVERY_SPEC.md`); never drop a fallback format for UI simplification.
- Lossless imports (`LOSSLESS_IMPORTS_SPEC.md`): persist unmapped per-animal columns on the animal record and hold unattached rows; never bundle optional raw import files inside workspace backup snapshots; never silently overwrite on collision (surface conflicts + support two-animal merge); trigger an automatic internal safety snapshot before applying an import batch.
- Cull & archive lifecycle (`BARN_UX_SPEC.md`): preserve soft-cull (`sell` → sold) vs. terminal-cull (`butcher` → processed) semantics, and ensure OPFS cold-stored ancestors remain resolvable for descendant pedigree trees.
- Never assume browser storage is durable. On iOS, route through the native bridge.

---

## 04 — The livestock domain

`src/domain/` is the part that knows what a pedigree is. It is pure TypeScript: no DOM, no storage, no
React, no hooks. That purity is what makes the rules testable, portable to a native app, and safe to
run in a worker. It is also the layer that must never be bypassed by a screen doing maths inline.

### PART 1 — FOR HUMANS

**The record book.** An animal has a name, species, breed, sex, identifiers (tattoo/ear tag), parents,
a status (active, retired, sold, deceased, archived), weights, photos, coat genotype, ownership and
optionally a sale. Around that sit cages/pens, breedings, chores, care logs, shows, feed batches,
ledger entries, processing records, 4-H/FFA project books, wool harvests, mileage, journal entries and
the judge's notebook. Everything is scoped to one species.

**Breeding and inbreeding.** When you log a pairing the app works out the due date from that species'
gestation length, schedules the downstream chores (palpation, nest box, expected birth, weaning,
rebreed), and calculates the pair's inbreeding coefficient from the actual pedigree. The COI is the
real Wright's coefficient — shared ancestors are traced through both sides, not estimated from
"how close" the relationship looks — and the app refuses a pairing that would create a loop in the
family tree.

**Coat colour predictions.** For species with a defined locus set (rabbits have the full ARBA-style
`A, B, C, D, E, W, En, V, Du` set; other species have their own), you enter genotypes, the app infers
hidden recessives from parents and offspring, warns about impossible genotypes, and predicts the
possible colours of a litter with probabilities. This is labelled a prediction, not a guarantee,
because it is not signed off by a breed expert.

**What leaves the app.** Standard CSV, readable JSON backups, a raw SQLite database, formal, print-ready
`.HTM` pedigrees, printable PDF certificates, 4×2-inch thermal cage cards with QR codes, ICS calendar
files for breedings and chores, and report packs (rosters, inventory, financial summaries). None of it
needs a server.

### PART 2 — FOR AI / DEVELOPERS

**Models.** `src/domain/models.ts` (≈3,000 lines) is the canonical entity file. Key entities:
`WorkspaceSettings`, `SpeciesProfile`, `Animal`, `AnimalPhoto`, `CageLocation`, `BreedingRecord`,
`WorkspaceTask`, `CareLog`, `ShowEvent`, `FeedBatch`, `FeedAllocation`, `LedgerEntry`, `ProcessingLog`,
`YouthProjectBook`, `WoolHarvest`, `MileageLog`, `JournalEntry`, `JudgeClubContact`, `JudgeAssignment`,
`JudgeExpense`, and `WorkspaceSnapshot` which assembles them for persistence and export. Supporting
types cover `WeightUnit` (`lbs_oz`, `lbs`, `grams`, `kg`), `TemperatureUnit` (`F`/`C`),
`PedigreeGenerationDepth` (3–8), `MilestoneRelativeTo` (`AFTER_BRED` / `BEFORE_BIRTH` / `AFTER_BIRTH`),
`ShowAwardCode` (`BOB`, `BOS`, `BIS`, `GCH`, `BOV`, `BOSV`, `RIS`), genotype allele pairs, cleared
carrier proofs and per-species hub block ordering. `PREDEFINED_SPECIES_PRESETS` defines eleven species
(Rabbit, Goat, Sheep, Swine/Pig, Cattle, Guinea Pig, Chinchilla, Ferret, Alpaca, Dog, Cat) plus custom
species; each carries gestation, weaning and rebreeding offsets, milestone templates, breed overrides
and weight-unit defaults. `src/domain/models/` holds the pieces large enough to split out.

**Pedigree mathematics — `pedigreeCalculator.ts`.** `calculateAnimalCoi` / `calculatePairingCoi` use an
exact, memoised coancestry recursion (Wright's coefficient) over the real pedigree, decomposing shared
ancestor path contributions down to depth 8 rather than using a relationship heuristic.
`wouldCreateCycle` is checked before a parent link is written, so a loop cannot enter the data.
`buildPedigreeSlots` builds the 3–8 generation slot tree, `getPedigreeCompletenessSummary` reports how
much of it is known, and `buildPedigreeBranchViewport` / `getGen3BranchIndex` provide the lazy Gen-4+
branch view so a deep tree does not have to materialise every ancestor at once (the mobile memory rule
in `AskKim/buffy` `ARCHITECTURE_GUIDE.md`). `createSpeciesCoiEvaluator` memoises per species/herd, and
`describeCoiRisk` turns a percentage into the plain-language risk band shown in the UI.

**Genetics — `geneticsEngine.ts`.** `SpeciesGeneticsSpec` declares loci, alleles, inheritance and
phenotype rules per species; `getGeneticsSpecForSpecies` returns `null` for a species without one (the
UI then shows `ColorGeneticsNotice` and exports carry a notice rather than a false claim).
`parseGenotypeString` / `formatGenotypeArray` / `setLocusInGenotypeString` are the canonical genotype
codec; `buildPresetGenotypeWithConfirmations` applies a variety preset only with user confirmations.
`inferHiddenAlleles` derives hidden recessives from sire, dam and offspring; `analyzeAlleleProvenance`
annotates every allele with where it came from (sire, dam, offspring, manual, unknown);
`simulatePairingGenetics` produces the Punnett distribution and `PredictedPhenotypeRow[]`, and
`evaluateSingleGenotypeSandbox` / `buildSandboxHypotheticalAnimal` back the what-if Coat Explorer.
`BreedingGeneticAlert` carries conflicts (impossible parent/offspring combinations, lethal combinations)
to the UI. Everything here is marked under-development pending domain-expert sign-off where the species
spec is incomplete — never present a prediction as certainty.

**Calendar and chores — `breedingCalendar.ts`, `taskMaster.ts`, `milestones.ts`, `scheduler.ts`.**
A breeding record stores the breeding date, expected birth, actual birth, outcome counts and status.
`taskMaster.ts` cascades the species milestone templates into `WorkspaceTask` rows relative to the
breeding or birth date, applies per-breed schedule overrides, and recalculates post-birth tasks when
the actual date or litter size differs. `scheduler.ts` feeds the Gantt board and the device
reconciliation view; `breedingCalendar.ts` builds the month calendar (moon phases, holidays, optional
weather strip); `calendarExport.ts` produces the ICS events and Google/Outlook template links.

**Analytics.** `growthAnalytics.ts` (rate of gain, comparative weight charts, litter survival curves),
`pedigreeAnalytics.ts` / `pedigreeAnalysis.ts` (founder contribution, heritability readouts, ancestor
concentration), `pairingMatrix.ts` (one animal against several partners), `alerts.ts` (due/overdue
chores, arriving babies, medication withdrawals), `dataHealthCheck.ts` (orphan links, duplicate
identifiers, missing parents, inconsistent dates) and `animalConflicts.ts` (duplicate tattoo,
parent-sex mismatch). `bench.ts` is the fast sequential entry engine.

**Shows — `showResults.ts`, `showDocuments.ts`, `alternativeCertificates.ts`.** Normalises per-animal
`ShowAnimalResult`s, computes Grand Championship progress across legs and multiple judges,
reconciles `Animal.legsCount` as a delta rather than an overwrite, sanitises E-Leg certificate photos
(no script survives), and feeds the honour summaries used by pedigrees, reports and the binder.
`binder.ts` / `binderSections.ts` assemble the printable show binder.

**Pedigree sheets — one landscape page at 3 generations.** `syncExportBuilders.ts`
(`generateFormalPedigreeHtml`) draws the printable sheet; `pdfExporter.ts` draws the direct PDF, which
is one page at 3-6 generations by construction. The sheet now fits 3 generations on a Letter
landscape page: `sheetFit` tightens paddings, margins and type below 7 generations while keeping every
fact, and the print block lets table cells break so a 4- or 6-generation chart takes 2-3 pages
instead of 4-5. Do not re-add `break-inside: avoid` to a row-spanning cell: that one rule made the
whole chart an unbreakable box.

**Other record families.** `feedInventory.ts` + `feedManufacturerDirectory.ts` (stock, lots, expiry,
biosecurity purge window, recall lookup), `economicsLedger.ts` (income/expense, category totals, 4-H
book figures), `clientCrm.ts` (contacts, waitlists, reservations, deposit reminders), `journal.ts`,
`judgeNotebook.ts`, `mileageTaxLog.ts` (IRS-ready report), `woolFiber.ts` (IAGARB scorecard),
`speciesMigration.ts` (move animals and linked records between species), `speciesMemo.ts`,
`shareTargetInbox.ts` / `shareTargetIntake.ts` (files handed in by the OS share sheet),
`supportBundle.ts` (one diagnostic archive), `snapshotChecksum.ts`, `backupStatus.ts`, `photoMaintenance.ts`.

**Support modules that are easy to miss.** `carrierGenetics.ts` (suspected/confirmed carrier traits and
clearance proofs), `inputSanitization.ts` (text limits and escaping before a value reaches storage),
`formatTags.ts` (identifier labels and formatting), `namingPolicy.ts` (species name-prefix rules),
`facilityBoard.ts` (pen-board rows and occupancy grouping), `batchPrint.ts` (batch herd/cage-card print
jobs), `pedigreePrintStyles.ts` (print CSS), `shareablePedigreeCard.ts` (standalone HTML pedigree card),
`breederShowcase.ts` (zero-server for-sale showcase catalogue), `healthReference.ts` (health-wiki links,
vet-docs folder metadata and the external-backup reminder), `imageOptimizationSpec.ts` (photo quality
presets), `importedAnimalCompleteness.ts` (what an imported record still lacks),
`workspaceBackupParsing.ts` (backup file parse/validate before staging), `backupArchive.ts` (the one
photo selection/folder/placement used by both ZIP builders, IMP-546), `p2pSyncProtocol.ts` (LAN wire
messages) and `planClaims.ts` (claim files and holds), `humanAttentionRegister.ts` (the owner checklist rows behind the Admin page),
`suggestionsBacklog.ts` (the owner's idea backlog), `sampleData.ts` (the sample herd builder),
`promptsCatalog.ts` (which prompt pages exist and the manifest the app reads),
`releaseCopyAudit.ts` (the rule that rendered copy never tells a reader to push a tag), `routePaths.ts`
(route ↔ path mapping and the `?route=` alias), `developmentGuardrails.ts` (what the developer console
may do outside a development build) and `themePalette.ts` (per-species colour tokens).

**Import and export registries.** `src/domain/importers/registry.ts` registers `PLATFORM_IMPORTERS`
(HerdBoss two-file export and a spreadsheet/JSON importer) through
`@engine/primitives/genericRegistries`; `csvColumnMapper.ts` and `csvStarterTemplate.ts` drive the
interactive column mapper; `conflictResolver.ts` stages conflicts; `pdfScanExtractor.ts` and
`pedigreeOcrParser.ts` turn a scanned PDF/photo into an editable 15-slot three-generation draft.
`src/domain/exporters/registry.ts` is the writer side behind the Import/Export hub, and
`reportGenerators/` + `reportCatalog.ts` build the report packs. `pdf/` holds a dependency-free PDF
writer (document assembly and byte primitives), and `pdfExporter.ts` binds it to pedigree and cage-card
jobs. Every format family also has an id in `src/app/moduleHiderIds.ts`, so hiding a format removes its
panel and its payload, not just a button.

**The decision ledger — `docs/decisions/decisions.json`.** This is the project's memory of settled
choices: one row per cross-cutting decision with its `decidedOn`, the decision and why, a `level` of
`soft`, `rule` or `gated`, and, on a gated row, the `where` path, the npm `gate` and any `invariants`
(required substrings that must stay, forbidden substrings that must not come back). It is build-excluded
JSON under `docs/`, so nothing in `src/` imports it or ships it; `tsx` is its only reader. Edit a row by
hand, never generate it, and `npm run verify:decisions` validates the schema, ids, dates, `supersededBy`
targets, `where` paths, gate names and the on-disk invariants of every active gated row. Prompt guardrails are
`gated` rows in that same ledger, and routine prompt edit history lives in git. The prose ADRs beside the ledger (`docs/decisions/000N-*.md`)
record the long-form reasoning for the decisions that needed it.

**Domain invariants.**

- Pure: no `window`, `document`, `indexedDB`, storage import, React import, or Node built-in.
- No species leakage: every record carries `species`; selectors filter with `isSameSpecies`.
- Dates are `YYYY-MM-DD` strings for pure calendar values; offsets use `Date.UTC`.
- A domain calculation that a screen needs must live here with a test; the component renders it.
- A prediction (especially genetics) is labelled as one, including in exports.
- A user-visible rule change gets a registry entry with the invariant that protects it.
- Fostering & outcross (`BARN_UX_SPEC.md`): separate `geneticDamId` (pedigree lineage) from foster/nursing assignment so 1-to-1 fosters extend to multi-doe splits without schema breakage; leave mixed-breed/outcross labels open so they do not conflict with 3-generation breeding-up rules.
- Real-Breeder Data Rule (`SPECIES_AND_SHARING_SPEC.md`): never invent schemas or workflows for unchampioned species (next after rabbits: Goats, Cavies) or specialized modules (Wool, Commercial Production) without real breeder sample records.
- Sharing, QR & carrier printing (`SPECIES_AND_SHARING_SPEC.md`): support (1) importable 3-generation ARBA-class pedigree QR (prioritizing carrier/genetic-risk flags ahead of 4th-generation expansion), (2) view-only cage-card QR (never triggers import; optional breeder-prefix summary), and (3) full single-animal export with an `includePhotos` toggle. Store carrier/genetic-defect flags on the record, but never force them onto printed/registration pedigrees.
- Alpha Preview Import (`ALPHA_TO_BETA_SPEC.md`): when the post-V3, pre-V4 Everbreed/Hutch and Evans core-only import paths are built, each must show a non-dismissable-by-accident notice that only core fields are imported and unmapped fields are not yet retained until Beta. Neither import ships today: the hidden Evans `.HTM` chart reader was removed on 2026-12-15, a `.XPEDX` reader and exporter remain post-V3 work, and no real Evans file has been run through a reader.

---

## 05 — Engine, features and the composition root

The lower three layers exist so the product can be extracted and reused: a content-agnostic engine
that could ship as a package, feature modules that take their vocabulary from the caller, and one app
layer that knows what a rabbit is. The rules are mechanical and gated; this chapter says what each piece
actually does.

### PART 1 — FOR HUMANS

Think of the code as a toolbox, a set of appliances, and one kitchen.

- The **toolbox** (`src/engine/`) holds general tools: hashing, encryption, ZIP and CSV handling, QR
  codes, browser storage adapters, platform bridges, sync primitives. Nothing in it mentions animals.
  It could be given to another project unchanged.
- The **appliances** (`src/features/`) are self-contained jobs — read a spreadsheet, write a
  spreadsheet, build a print document, make a calendar file, read a scanned page, decide which
  reminders are due. They are told what the columns mean by the caller, so they do not know what a
  "litter" is either.
- The **kitchen** (`src/app/`) is where recipes live: which storage to use on this device, which
  bridge exists, how a species' terminology maps onto the appliances, and how a screen reaches a
  capability. It is the only place allowed to know everything.

The reason for the split is practical: it keeps the generic parts testable without a barn, and it makes
the eventual extraction of the toolbox a move rather than a rewrite.

### PART 2 — FOR AI / DEVELOPERS

#### `src/engine/` — Layer 1

Import rule: `@engine/*` may import `@engine/*` and nothing else. No livestock term may appear in a
filename or an identifier; `verify:layers`, `verify:naming` and
`src/domain/__tests__/modularLayerArchitecture.test.ts` enforce it. `verify:engine` typechecks it in
isolation; `verify:extraction` copies the extractable layers into a temp directory with no `src/domain`,
`src/app`, `src/storage`, `src/hooks` or `src/components` and compiles them, which catches a dependency
that the normal build would hide.

| Path | Contents |
| --- | --- |
| `binaryEncoding.ts` | Byte, UTF-8 and base64 helpers used by hashing and the archive codecs. |
| `primitives/crypto.ts` | FNV-1a (fast content fingerprints), SHA-256 (one-shot and streamed), PBKDF2 + AES-GCM framing. |
| `primitives/sanitization.ts` | Payload limits, prototype-safe keys, zip-slip and zip-bomb guards, CSV and HTML escaping. |
| `primitives/qrCodec.ts` | ISO 18004 QR matrix generation and SVG output for cage cards and deep links. |
| `primitives/genericSync.ts` | Operation log, field diffing, last-writer-wins comparator and the P2P wire codec. |
| `primitives/genericRegistries.ts` | Generic importer/exporter catalogues (get by id, list, register). |
| `primitives/deviceCapabilityProfile.ts` | Hardware tiers, storage policy, browser identity and install guidance per platform. |
| `primitives/jsonStream.ts` | Chunked JSON text for streamed writes and incremental hashing. |
| `primitives/boundedCache.ts` | LRU used by photo hydration and lookup memoisation. |
| `primitives/randomToken.ts` | CSPRNG hex tokens with a clock+sequence fallback, shared by tab, session and outbox ids. |
| `primitives/pdfDocumentExtractor.ts` | Text-vector and embedded-image extraction from PDFs, with guards. |
| `primitives/themeColor.ts`, `primitives/appConfig.ts` | Theme colour helpers; module categories/status and app metadata contracts. |
| `codecs/archiveAndCsvUtils.ts`, `codecs/csvCells.ts`, `codecs/textFormats.ts` | ZIP/CSV primitives, RFC 4180 cell escaping kept out of the boot closure, RFC 5545 ICS lines. |
| `render/htmlDocument.ts` | The one doctype/head/body wrapper every printable/exported document uses. |
| `storage/storageAdapter.interface.ts` | `IStorageAdapter`: get/set/delete/keys/clear with optional streaming and metadata. |
| `storage/browserStorageAdapters.ts` | `MemoryStorageAdapter`, `IndexedDbStorageAdapter`. |
| `storage/sqliteWasmStorageAdapter.ts` | Adapter over a sql.js database image. |
| `storage/nativeBridgeStorageAdapter.ts` | Delegates reads/writes to a native shell so WebKit cannot evict them. |
| `storage/resilientStorageAdapter.ts` | Wraps an adapter with retry, quota recovery and fallback. |
| `storage/opfsStream.ts`, `storage/browserProbes.ts`, `storage/trackedTransaction.ts` | OPFS streaming helpers; capability probes; tracked three-arm IndexedDB transaction runner. |
| `storage/crossTabSync.ts`, `storage/lifecycleCoordinator.ts` | Multi-tab coordination; background-freeze pause/resume. |
| `storage/lanWebRtcTransport.ts` | WebRTC data-channel transport for LAN sync (`CP-LAN1:` signalling). |
| `bridge/platformBridge.interface.ts` | `IPlatformBridge`: print, files, back, storage replies, capability detection. |
| `bridge/platformBridge.ts` | Capability detection, back-handler stack and correlated native storage replies. |
| `bridge/desktopBridgeAdapter.ts` | Electron/Tauri adapter over the same contract. |
| `sync/index.ts` | Barrel re-exporting `genericSync` and `crypto` for sync callers. |

**Post-V4 engine extensibility (`CONTRIBUTING_VISION.md`).** Generic machinery—QR encoding/decoding/budgeting, OCR/Tesseract plumbing, and Quick-Entry action slot contracts—belongs in `@engine/*` (zero livestock terms) so Full Pedigree, Mini/Express, and future bolt-on modules share one implementation; stage new plugin contracts after V4 extraction lands.

#### `src/features/` — Layer 2

Each folder is an engine with one public entry. No sibling imports, no React, no domain vocabulary.
`featureModule.interface.ts` defines the optional `IFeatureModule` lifecycle (`metadata`, `initialize`,
`dispose`, `getStateSnapshot`) for features that need it.

| Feature | Entry | What it guarantees |
| --- | --- | --- |
| `csv-importer` | `csvImporter.ts`, `csvParser.ts` | Schema-driven import: header normalisation, column mapping, type inference, preview rows. |
| `csv-exporter` | `csvExporter.ts` | RFC 4180 output with formula-injection escaping. |
| `backup-vault` | `portableVault.ts` | Portable vault framing with SHA-256 payload verification before restore. |
| `document-export` | `htmlPrintPackage.ts`, `printStagePresenters.ts` | Self-contained HTML print package handed to a platform print bridge; CSS scoping and failure wording. |
| `ics-calendar` | `icsBuilder.ts`, `icsReader.ts` | RFC 5545 event writing (including all-day entries) and VEVENT reading with line unfolding and text unescaping. |
| `ocr-parser` | `ocrTextPipeline.ts` | 2D line grouping and rule-based field extraction over OCR text. |
| `reminders` | `reminderSchedule.ts` | Which reminders are due within a horizon, minus delivered ones, with snoozes pushed to their wake time. Delivery belongs to `@app/ports/reminders`. |
| `viewport` | `zoomFocalPoint.ts` | Pure focal-point zoom projection math shared by the pedigree tree and the print preview. |

#### `src/app/` — Layer 3 composition

`src/app/` may import every layer; only `src/hooks` and `src/components` may import `src/app`. It
contains no rules of its own: a livestock mapping goes in `@domain/*`, a generic codec in
`@features/*`/`@engine/*`, and the assembly call here.

`pedigreeAppWiring.ts` is the order everything else depends on:

1. `createPedigreePlatformBridge` / `createPedigreeBridgeAdapter` — the engine bridge, optionally
   wrapping the native one.
2. `initializePedigreeRuntimeDefaults`, then `getDefaultPedigreeBridge`.
3. `createPedigreeDomainStorageAdapter` — the SQLite adapter, with the platform bridge injected as
   `backingStore` when a shell exists.
4. `createAnimalProfileRepository` — the domain view over that adapter.

Other app modules: `appConfig.interface.ts` (the app configuration contract), `moduleHiderIds.ts`
(every module id and the one-word `MODULE_STATUS`), `ModuleHider.ts` (`isAppRouteEnabled`, the one
visibility check), `moduleSharedCode.ts` (route-less modules whose code is genuinely shared),
`adminModuleReference.ts` (human copy for the Admin chart, keyed by `AppModuleId` so a registry change
fails the typecheck), `animalCsvConfig.ts`, `animalProfileSchema.ts`,
`pedigreeCalendarClient.ts` (the Google Calendar transport re-exported for the app, with each task's
event payload supplied by `calendarExport.ts`), `pedigreePdfActions.ts` (document
export bound to pedigree/cage-card jobs) and `PlatformBridgeContext.tsx` (the React context that lets a
screen reach the bridge without importing it).

`ports/` is the capability boundary screens use: `backgroundFreezeCoordinator`,
`cloudAppFolderSync`, `deviceCapabilityDetector`, `diagnostics`, `feedTagOcr`, `ideasBacklog`,
`imageOptimizer`, `incomingFile`, `installPrompt`, `localSyncChannels`, `offThreadWorkerClient`,
`opfsStorage`, `p2pLanChannel`, `passphraseCrypto`, `pedigreeOcrScanner`, `photoHydration`,
`pwaUpdateManager`, `reminders`, `storageProbes`, `storageProtection`, `vetDocsFolder`,
`weatherForecast`, `webSqliteMaintenance`. A port declares a contract and is injected; the browser
implementation stays in `src/storage` or the store, and a host shell can replace it without touching a
screen. `scripts/ui-storage-coupling-budget.json` must stay empty.

**Module hiding.** `MODULE_STATUS` is the build switch. At build time
`scripts/vite-plugin-omit-hidden-screens.ts` stubs a hidden route's module so it leaves the bundle and
the precache; at runtime `isAppRouteEnabled` removes the route, nav, shortcuts, dashboard blocks and
launchers, and the import/export hub and Settings read it per capability. Hiding never deletes or
migrates data. Every registered id must be reachable by a route, a payload, a stub or a
`MODULE_SHARED_CODE` reason (`verify:module-hidability`), and `verify:hidden-omission` proves after a
build that a hidden screen's chunk, precache entry, prerendered page and sitemap entry are gone.

#### `src/utils/` — the browser edge

Permitted import direction: `utils: ['engine']`. Files: `canvasUtils` (offscreen canvas teardown and
safe-area clamping), `comboboxNav` (WAI-ARIA index maths), `es2018Shims` (zero-dependency runtime
patches), `googleCalendarClient` (optional API helpers with an offline fallback and no SDK),
`lazyRoute.tsx` (route splitting, retry, chunk reload recovery, route error boundary), `perfTiming`
(dev-only duration ring), `useAccessibleDialog`, `useAsyncSubmitLock`, `useSpeciesReset`,
`useVirtualWindow`, `webFileActions` and `webPdfActions`.

`src/utils/` is the layer a native port replaces wholesale: files and PDF output are deliberately
concentrated in `webFileActions.ts` and `webPdfActions.ts`, so a shell swaps those two for native
sharing/printing and keeps everything else a browser or native build unchanged.

#### Layer verification

`npm run verify:layers` (import direction, sibling rules, DOM globals, empty coupling budget),
`npm run verify:engine` (isolated typecheck), `npm run verify:extraction` (compile with no app layers
present), `npm run verify:facades` (screens use facades), `npm run verify:readmes` (each layer README
names its modules) and `npm run verify:dual-audience` (every module header has both halves).

#### Pre-extraction boundary realities (V4 engine split)

- **Boot-locked relative imports into `hooks/` and `utils/`:** `src/main.tsx` imports
  `./utils/es2018Shims` and `src/App.tsx` imports `./hooks/useKeyboardInset`, `./utils/lazyRoute`,
  `./utils/useAccessibleDialog` and `./utils/useAsyncSubmitLock`. Because both files are SHA-256
  pinned in `BOOT_ENTRY_LOCK_CHECKSUMS`, moving `useKeyboardInset` to `src/utils/` or moving shared
  React hooks into an extracted package subpath requires keeping 1-line re-export shims at those local
  paths unless the owner explicitly unlocks and re-pins the boot files.
- **Relative cross-boundary leaks and missing barrels:** Content and test modules still carry 21
  relative filesystem imports (`../engine/...`, `../../engine/...`, `../features/ics-calendar/icsReader`)
  across `src/components/`, `src/domain/`, `src/native/` and `src/storage/`, which `verify:layers`
  allows today because they resolve to lower layers but which break as soon as `src/engine/` and
  `src/features/` move to a package. Seven barrel/audit gaps also remain pre-split:
  `src/engine/storage/index.ts` omits `trackedTransaction.ts`; `src/engine/codecs/index.ts` omits
  `csvCells.ts`; `src/engine/render/` has no `index.ts` barrel and is omitted from
  `EXTRACTABLE_CORE_FILES` / `PURE_ZERO_DOM_CORE_FILES` in `modularLayerArchitecture.test.ts`;
  `src/engine/index.ts` omits `./render` and full `./codecs`; `src/features/ics-calendar/index.ts`
  omits `icsReader.ts`; `src/features/viewport/` has no `index.ts` barrel; and `src/features/index.ts`
  omits `reminders` and `viewport`.
- **Decision invariants that move with the framework: none, audited 2026-12-12.** Of the 77 rows in
  `docs/decisions/decisions.json`, 24 carry `invariants[].filePath` entries, and not one of them names a
  file under `src/engine/` or `src/features/`. So the repository move needs no decision edit before it
  happens: every gated invariant points at `scripts/`, `docs/` or a Pedigree-layer file, and those stay
  where they are. Re-run this audit before the move — a new `[gated]` decision that pins an engine file
  would have to move its `filePath`, and `verify:decisions` is the gate that would notice a path that is
  gone.
- **Protocol versus meaning (`2026-12-07-split-by-protocol-not-by-read-write`):** Stateless format
  writers and protocol transports belong in the framework even when they write. The dependency-free PDF
  1.4 writer (`src/domain/pdf/pdfDocument.ts` plus the pure ASCII/width/wrap/byte/JPEG helpers in
  `src/domain/pdf/pdfPrimitives.ts`, leaving `GENERATION_TITLES` and `formatAncestorLabel` in `@domain`)
  pairs with `@engine/primitives/pdfDocumentExtractor.ts` inside `@engine/render/`. Likewise,
  `src/utils/googleCalendarClient.ts` mixes a generic browser OAuth2 PKCE + Google Calendar v3 REST
  transport with `import.meta.env.VITE_GOOGLE_CALENDAR_OAUTH_CLIENT_ID` (the sole `import.meta` Vite
  coupling in `src/{engine,features,utils}`), a `'cpcal_'` state prefix and module-level session state;
  splitting the stateless PKCE/Calendar transport into `@features/google-calendar` and keeping Pedigree
  client-id/settings/payload wiring in `@app/pedigreeCalendarClient.ts` leaves the extracted framework
  Vite-free.
- **Host-to-engine contract alignment:** `FeatureLifecycleContext` (`src/features/featureModule.interface.ts`)
  needs optional `diagnostics?: IDiagnosticSink` and `eventBus?: IEngineEventBus` slots;
  `AppModuleRegistration` / `AppRouteDescriptor` in `@engine/primitives/appConfig.ts` must model
  optional parent ownership (`ownerId?: string`, cycle-safe, matching `MODULE_OWNERS`) and shell routes
  without a `moduleId` so `isRouteEnabled` matches `isRouteVisibleIn`; and byte-level file/share codecs
  (`@engine/codecs/contentCodec.interface.ts`) stay distinct from UI importer/exporter catalog
  descriptors (`@engine/primitives/genericRegistries.ts`).

---

## 06 — Build, offline shell, native wrappers and delivery

One source tree produces a GitHub Pages PWA, an Android APK and a set of native-shell contracts. The
build is heavily customised and the deployment path is deliberately narrow; changing either without
understanding this chapter is how a green local build ships a broken live app.

### PART 1 — FOR HUMANS

**The website.** A normal build produces a folder of files that a static host can serve. It includes
the app, a small worker that makes it work offline, a real page for each screen so search engines can
read them without JavaScript, a sitemap, a `robots.txt` and an `llms.txt` summary. GitHub Pages hosts it
at `askkim.github.io/Pedigree`.

**Offline.** The first visit downloads the app; after that it opens without a network. The worker also
accepts a backup file shared from the phone's share sheet and parks it for the import screen. Updates
are deliberate: the app checks, tells you, and reloads once with your consent (or automatically, if you
chose that).

**The Android app.** It is a thin Kotlin shell around the exact same web bundle — no second UI, no second
database. It serves the files from inside the APK, gives the page native printing, a native backup
vault, file save/open, notification reminders and the hardware back button.

**The iPhone/iPad and desktop folders.** These are blueprints: the storage and bridge contracts a native
container must implement (notably native SQLite, because WebKit deletes web storage after inactivity).
They are not store apps today, and they never contain a copy of the UI.

**Releasing.** The release workflow is started by hand. It checks that every version string agrees,
builds the PWA zip and the APKs, writes checksums and attaches them to a GitHub Release. Nothing is
published by pushing a tag.

### PART 2 — FOR AI / DEVELOPERS

#### The Vite build (`vite.config.ts`)

Server: `host: '0.0.0.0'`, port `3000` (overridable with `PORT`), `hmr: false`, `ws: false`, and
`watch: { ignored: ['**/node_modules/**', '**/.git/**', '**/dist/**'] }`. The switches are not
accidents: `hmr`/`ws` are what stop the preview flickering or reload-looping on a phone, and they keep
AI Studio from being prompted for environment variables. `watch` is deliberately **enabled** — it is
the only thing that invalidates Vite's in-memory transform cache, so `watch: null` makes the dev
server serve the code it transformed first and hides an edit until the next restart. `base` is hard-coded `/`; the Pages subpath is
passed on the CLI (`--base=/Pedigree/`) by the deploy workflow. `fs.deny` blocks `.env*`, certificates,
`.git`, and the `import`/`old` folders.

Custom plugins, in load order:

| Plugin | What it does |
| --- | --- |
| `devLucideDirectImportPlugin` | Dev only: rewrites `import { Icon } from 'lucide-react'` into per-icon ESM imports so the preview does not carry the whole icon barrel in memory. |
| `devInlineSourcemapStripPlugin` | Dev only: strips multi-megabyte inline base64 sourcemaps from JS/CSS responses so a mobile Chrome iframe stays under renderer RAM limits. |
| `stripViteHmrClientPlugin` / `stubViteHmrClientPlugin` | Dev only: removes the HMR client tag and serves a no-op `/@vite/client` (the React refresh runtime still imports it), so a disabled HMR produces no console errors. |
| `react()`, `tailwindcss()` | JSX transform; Tailwind v4. |
| `importFolderGuardPlugin`, `oldFolderGuardPlugin` | Refuse to resolve, serve or bundle `import/` and `old/` (read-only/parked code). |
| `omitHiddenScreensPlugin`, `omitHiddenPayloadsPlugin` | Build only: stub a hidden route's module and drop its payload folder (the OCR engine for `ocr-parser`), so hiding is a bundle decision, not only a runtime one. |
| `buildManifestPlugin` | Emits `dist/build.json` with the emitted entry chunk and version, so Settings can detect a stale running copy (IMP-310). Excluded from the precache. |
| `devServiceWorkerCleanupPlugin` | Dev only: serves a self-destructing `sw.js` and unregisters/clears caches once, so a production worker never serves a dev preview. |
| `promptsDirectoryPlugin` | Dev middleware + build asset: generates `assets/prompts-manifest.json` from `prompts/**` (outside the crawlable page root). |
| `siteIdentityPlugin` | Injects `%SITE_URL%`, `%SITE_BASE%`, `%SITE_LASTMOD%`, canonical/OG/JSON-LD ownership tags, `robots.txt`, `sitemap.xml`, `404.html`, `BingSiteAuth.xml` and the IndexNow key from build context. |
| `prerenderPlugin` | `writeBundle`: emits one real HTML page per deep-linkable route before the PWA globs `dist/`. |
| `cspMetaPlugin` | Build only: computes a `<meta http-equiv="Content-Security-Policy">` from the final HTML, hashing every inline script (boot guard, JSON-LD). `style-src` keeps `'unsafe-inline'` because React writes style attributes. `connect-src` names only Open-Meteo and the user's own Drive/Graph endpoints — the "nothing leaves the device" claim as a policy. |

**Chunk strategy.** `build.rolldownOptions.output.codeSplitting.groups` names the chunks the budgets are
measured against: `vendor-react`, `vendor-icons`, `vendor-sql`, `vendor-zip`, `storage-sqlite`,
`storage-sync`, `domain-backups`, `domain-foundations`, `prompts-prose`, the five
`improvement-registry-part-0N` chunks, `ledger-prose` and `improvement-registry`. Each grouping comment
records the cycle or boot-chunk regression it prevents; `verify:chunks` ratchets boot chunk count,
largest chunk, precache size and the data-chunk ceilings derived from source size. The budget file is
`scripts/chunk-budget.json`; the cycle ratchet is `scripts/chunk-cycle-allowlist.json` (currently empty).
Three groups — `storage-sqlite` (`storageAdapter.interface.ts`), `storage-sync` (`crossTabSync.ts`) and
`domain-foundations` (`htmlDocument.ts`, `appConfig.ts`) — match `/[\\/]src[\\/]engine[\\/]/` paths
directly (and `.github/workflows/ci.yml`'s `reusable-schema-guard.yml` names
`src/engine/storage/sqliteWasmStorageAdapter.ts`), so extracting `@engine/*` into a submodule or package
requires widening those group regexes in the same change to prevent `crossTabSync` from rebuilding a
four-chunk storage cycle or hoisting extra boot chunks.

**Where boot stands (2026-12-13).** The deploy build (`vite build --base /A3-5/`) measures a boot
closure of **1,198 KiB against the 1,213 KiB cap** — about 15 KiB of room. That came from
`geneticsEngine` no longer re-exporting allele inference and the Punnett simulation; the recorded
boot list in `chunk-budget.json` now names `genotypeParsing` where it named `pairingSimulation`, and
the cap and chunk count never moved. A screen that runs a Punnett simulation fetches
**`alleleInference` at 15,334 bytes with the Breeding screen**, so the simulator costs one fetch on
first use and nothing before the first paint.

#### PWA and the service worker

`vite-plugin-pwa` runs in `injectManifest` mode with `src/sw.ts` because the manifest declares a
`share_target` with `method: POST`, which a generated Workbox worker cannot answer. The manifest names
`Pedigree`, theme `#141814` (light `#f2e9da` in the page metas), standalone display, scope/start_url
`./`, maskable icons, install screenshots, three `?route=` shortcuts (dashboard, herd, importExport),
`file_handlers` for `.json`/`.zip`/`.sqlite` (opens the import hub), the share target, and
`launch_handler: navigate-existing` so a QR link reuses the installed window.

`src/sw.ts` owns, in precedence order: the share-target POST handler (parks accepted files in the Cache
API under a slot key, caps 150 MB/file and 300 MB total, notifies open clients and redirects to the
import hub), precache from `self.__WB_MANIFEST` plus outdated-cache cleanup, a CacheFirst route for the
same-origin OCR engine, and the navigation fallback with a denylist. No cross-origin request is made or
cached: fonts are self-hosted and precached. `globIgnores` excludes install screenshots, `social-card.png`,
`splash/**` (iOS launch plates the app never fetches), `privacy.html`, `desktop-print.html`/`.js`,
`ocr/**` (6.8 MiB fetched on first scan), and the prerendered screen pages (`<screen>/index.html`):
those pages are served for crawlers, which are online, so they are not precached — an offline cold
open of a screen answers with the precached landing shell and the app resolves the route from the
path (2026-12-11: −9 pages, −170 KiB of install). On 2026-12-17 (ADMIN-DEV-BULLETPROOF-1) the
Admin cluster and `DevelopmentRouteView` were taken out of `globIgnores` under Kim's ruling, so the
dev preview build precached **136 entries / 4,910 KiB** and the keeper build **129 entries /
4,562 KiB** (keeper has no Admin cluster because `admin` is hidden there).

**Admin is owner-only, but no longer online-only (Kim ruled 2026-12-17).** Kim ruled that Admin and
Developer must be reachable offline and after an update: "admin and dev have to be bullet proof, we
can't do a rescue if we can't get in." The Admin cluster (`AdminScreen`, `AdminWorkflowsScreen`,
`HideModuleHelperPage`, `SuggestionsBacklogScreen`, `PromptsDirectoryScreen`) and the Developer
screen (`DevelopmentRouteView`) are precached in both build directions that emit them. Admin stays
hidden from keepers through `MODULE_STATUS` (`admin` is `hidden` in the keeper build); this change
only makes its files available offline, not visible. The Developer console keeps its
`on-demand-chunks` runtime route as a fallback. The service-worker fresh-precache refresh never
deletes the old precache: the old copy is the only offline copy if the device reports online but the
network is unreachable, and the new worker fills its own precache on install (option 4 of the
findings page). The six install icons were
also precached twice (once by `globPatterns`, once by `includeAssets`, and the manifest icons again
by the plugin default); a
duplicate is not a size problem but a broken install, so `verify:chunks` now fails on any repeated
precache URL.

The worker is built separately (`dist/sw.js`, ≈21 KiB / 7.4 KiB gzip). `pwaUpdateManager.ts` is the
governor: `auto` / `notify` / `pinned`, an uncached `version.json`/`status.json` check, and a
single-reload handshake. `verify:indexability` fails if the soft-404 wiring disappears from `sw.js`.

#### Crawl surface and hosting

`scripts/prerender.ts` writes a real page for each deep-linkable screen the build emits. `src/domain/deepLinkRoutes.ts` holds **14 deep-linkable names**
(`dashboard`, `herd`, `bench`, `breeding`, `growth`, `tasks`, `shows`, `pedigree`, `economics`,
`reports`, `memo`, `journal`, `importExport`, `settings`); the module hider prunes a hidden screen's
page in this build, so only deep-linkable screens that are not hidden are emitted, plus the landing
page and the legacy `/importExport/` alias. The allowlist is narrow on purpose: a screen that needs a
selected record is not deep-linkable. Pages carry self-referential canonicals, a
no-JS content floor, anchors, `WebPage`/`BreadcrumbList`/`WebApplication` JSON-LD with unique `@id`s,
and a not-found page that names the address and never redirects. `verify:indexability` checks all of it against `dist/`, and
`verify:site-identity --base` checks the subpath build's canonicals, sitemap and 404. `robots.txt`,
`sitemap.xml`, `llms.txt` and the ownership meta tags are emitted from `package.json#homepage` and build
secrets, never hand-edited in `dist/`.

`sites/` stages the same `dist/` for a hosted copy (`npm run sites:stage` →
`sites/public`, gitignored) with `deploy.json` and `worker.js`. Nothing in `sites/` is imported by the
app or the build.

#### Native wrappers

`android-wrapper/` is a thin AndroidX WebView shell. It serves the bundle at
`https://appassets.androidplatform.net/` through `WebViewAssetLoader`, and implements the bridges as
separate Kotlin classes: `MainActivity`, `PedigreeAssetPathHandler`, `PrintBridge` (offscreen render +
system print), `NativeBackupVault` (five-snapshot rotation under `filesDir/pedigree-vault/`),
`BackNavigationBridge` (250 ms correlated reply, 2 s double-back exit), `FileAndExportBridge` (SAF),
`IncomingFileBridge`, `ExternalNavigationBridge`, `ReminderScheduleBridge`/`ReminderWorker`/
`ReminderNotifications`, `DiagnosticRingBuffer`, `DeveloperPanelDialog`. It contains no screens, no
genetics and no schema of its own. `verify:android` statically checks file completeness, version
alignment, manifest flags and forbidden dependencies (Firebase, Play Services, Capacitor, Crashlytics,
analytics SDKs); the APK itself needs JDK 17 + the Android SDK (~3–4 GB), which is why the real build
runs in `build-android-apk.yml` (or `scripts/android-build-remote.mjs` with an `actions:write` token).

`apple-wrapper/` and `ios-wrapper/` are the `WKWebView` contracts: `nativeStorage` /
`pedigreeNative` message handlers routed to `NativeBridgeStorageAdapter`, because WebKit ITP purges
IndexedDB and `localStorage` after seven unvisited days. `desktop-wrapper/` is the Electron/Tauri
contract over `DesktopBridgeAdapter`. The web app never assumes a shell exists: it feature-detects and
keeps a complete browser fallback.

`src/native/pedigreeBridge.ts` is the JavaScript half: request/reply envelopes with correlated ids
(late or unknown replies are dropped), the back-navigation stack, print hand-off, vault delegation and
file-import delivery, all dispatched into app ports. Adding a verb means changing that union, the port,
both wrappers and their contract pages, then running `verify:android`.

#### CI, release and version identity

`.github/workflows/` has `ci.yml` (tests with coverage floors, then every gate as its own step, then the
build and the dist-reading gates), `preflight.yml`, `guardrails.yml`, `security-audit.yml`,
`repo-ops.yml`, `deploy-pages.yml` (Bun-only, deliberately untouched; manual in this repo, while its
live `release` copy also starts on a push — [what publishes what](docs/DEPLOY_WHAT_PUBLISHES_WHAT.md)), `release.yml` (manual
dispatch only — never a tag push), `build-android-apk.yml`, `export_repo_to_md.yml`, `unzip.yml`, plus a
family of `reusable-*.yml` called by those. `verify:sweep-parity` compares the local `verify` chain, CI's
steps, the full-sweep table in `AGENTS.md` and the shipping workflows, so a new gate cannot exist in one
place only. `release.yml` and `build-android-apk.yml` must run `npm run verify:gates`; they may not pick
gates individually.

Version identity is four coordinated values plus Android's `versionCode`: `package.json#version`,
`public/version.json` (`appVersion`, `schemaVersion`, `minDirectUpgradeSchema`), `CURRENT_APP_VERSION`
in `src/domain/upgradeGate.ts`, and the Gradle `versionName`. `verify:versions` also checks the Fastlane
changelog for the code and the `releaseNotes`/`status.json` contracts. `upgradeGate.ts` is pure: it
evaluates `revokedVersions`, a schema delta of 2+ (pre-upgrade backup required) and a safe-harbour
floor against uncached `version.json`/`status.json`, and returns a decision rather than performing one.

**Runtime requirement.** The repository runs on **Node 22** (`.nvmrc` `22`, `engines.node >= 22`); CI
installs `22.x`. Keeping both declarations major-only, with no `engine-strict=true` in `.npmrc`, keeps
platforms on varied `22.x` minors compatible; `verify:sweep-hygiene` fails a minor/patch pin in either
file or `engine-strict=true`, and warns when the running Node is a different major — a green run on
Node 24 is not the runtime that ships. Install is `npm ci` from
the committed lockfile; `prepare` installs the git hooks that keep rendered ledgers in step.

---

## 07 — The engineering system

This repository treats its own correctness as a product. Almost every rule has a script that fails when
the rule is broken, and almost every generated document has a gate that fails when the document drifts.
The result is a codebase that is unusually safe to change — once you know which check answers which
question.

### PART 1 — FOR HUMANS

**Why there are so many checks.** The app holds someone's breeding records. A silent data loss, a
half-applied restore or a cached old version is much worse than a failed build. So the project encodes
each past accident as a small automatic test: "this error must never be swallowed silently", "this file
must never be edited without re-locking it", "a hidden feature must actually be absent from the
download". The checks are fast enough to run on every change, and CI runs the same list.

**What a change looks like.** Install once, make the change, run the checks, run the build, and commit.
If the change adds a dependency, a screen, a database table or a script, the knowledge base and the
generated indexes must be regenerated in the same commit; a gate tells you if you forgot.

**Where to look when something fails.** The failure message names the file and the rule. `scripts/README.md`
explains every gate in one table. This chapter explains how the pieces fit and which checks need a build.

### PART 2 — FOR AI / DEVELOPERS

**Install and run.** `npm ci` (lockfile is the contract), `npm run prepare` (git hooks), `npm run dev`
(`0.0.0.0:3000`). Node 22 is the supported runtime. Verification is two-tier: the local inner loop
runs `npm run verify:fast` (`tsc --noEmit`, `vitest run --changed --passWithNoTests`, and
`verify:gates`, ~20 s), while the outer `verify:coverage` gate (whole suite + coverage floors,
measured 109–265 s on Freebuff / ~200 s on CI) runs in GitHub Actions (`.github/workflows/ci.yml` on
`push`, `pull_request`, and `workflow_dispatch`) and locally only at explicit milestone sign-off.
`npm run verify` still chains `verify:gates` + `verify:coverage` for full local runs.
`npm run build`, `verify:chunks`, `verify:hidden-omission`, `verify:reflow-browser` and
`verify:indexability` need `dist/` and sit outside `verify` deliberately.

**The gate chain (generated).**

`npm run verify` is two halves so each fits a five-minute shell: `verify:gates` (fast, no build output) and `verify:coverage` (the whole suite under the coverage floors). Neither half alone is a full pass. `verify:gates` currently runs 57 commands:

- `npm run lint`
- `npm run lint:code`
- `npm run verify:naming`
- `npm run verify:modules`
- `npm run verify:module-hidability`
- `npm run verify:keep-off`
- `npm run verify:fixtures`
- `npm run verify:active-adapter`
- `npm run audit:docs`
- `npm run verify:inventory`
- `npm run verify:readmes`
- `npm run verify:structure`
- `npm run verify:layers`
- `npm run verify:engine`
- `npm run verify:boot-shims`
- `npm run verify:framework-manifest`
- `npm run verify:extraction`
- `npm run verify:android`
- `npm run verify:windows-installer`
- `npm run verify:versions`
- `npm run verify:licence`
- `npm run verify:changelog-modules`
- `npm run verify:dual-audience`
- `npm run verify:knowledge-base`
- `npm run verify:facades`
- `npm run verify:contract`
- `npm run verify:a11y-keyboard`
- `npm run verify:a11y-targets`
- `npm run verify:contrast`
- `npm run verify:browser-floor`
- `npm run verify:reflow`
- `npm run verify:human-register`
- `npm run verify:agent-config`
- `npm run verify:rule-duplication`
- `npm run verify:agent-doc-links`
- `npm run verify:live-docs`
- `npm run verify:poll-list`
- `npm run verify:silent-catches`
- `npm run verify:landing-merge`
- `npm run verify:memory`
- `npm run verify:wire`
- `npm run verify:wire-index`
- `npm run verify:ask`
- `npm run verify:ask-index`
- `npm run verify:agent-index`
- `npm run verify:workflows-catalog`
- `npm run verify:wake-cards`
- `npm run verify:field-owners`
- `npm run verify:landing-tree`
- `npm run verify:sweep-parity`
- `npm run verify:sweep-hygiene`
- `npm run verify:pages-publication`
- `npm run verify:decisions`
- `npm run verify:import-field-label`
- `npm run verify:import-plain-sentences`
- `npm run verify:import-empty-review`
- `npm run verify:audit-budget`

Build-dependent gates deliberately sit outside that chain because they read `dist/`: `npm run build`, `verify:chunks`, `verify:hidden-omission`, `verify:reflow-browser`, `verify:indexability` and the subpath `verify:site-identity` run. CI runs the same list as separate steps; `verify:sweep-parity` fails when the local chain, CI and the full-sweep table disagree.

**All npm scripts (generated).**

129 npm scripts are declared. `scripts/README.md` explains what each gate fails on; this table exists so a reader can see the shape without opening the package file.



**Verification gates (77)**

| Script | Command |
| --- | --- |
| `npm run verify:engine` | `tsc -p tsconfig.engine.json --noEmit` |
| `npm run verify:boot-shims` | `tsx scripts/verify-boot-shims.ts` |
| `npm run verify:framework-manifest` | `tsx scripts/verify-framework-manifest.ts` |
| `npm run verify:workflows-catalog` | `tsx scripts/workflow-catalog.ts --gate` |
| `npm run verify:knowledge-base` | `tsx scripts/knowledge-base.ts --check` |
| `npm run verify:modules` | `tsx scripts/list-modules.ts --check` |
| `npm run verify:module-hidability` | `tsx scripts/verify-module-hidability.ts` |
| `npm run verify:keep-off` | `tsx scripts/verify-keep-off-modules.ts` |
| `npm run verify:fixtures` | `tsx scripts/verify-fixtures.ts` |
| `npm run verify:active-adapter` | `tsx scripts/verify-active-adapter-imports.ts` |
| `npm run verify:inventory` | `tsx scripts/verify-inventory.ts` |
| `npm run verify:readmes` | `tsx scripts/verify-readmes.ts` |
| `npm run verify:structure` | `tsx scripts/verify-structure.ts` |
| `npm run audit:docs` | `tsx scripts/audit-docs.ts` |
| `npm run verify:dual-audience` | `tsx scripts/verify-dual-audience.ts` |
| `npm run verify:layers` | `tsx scripts/audit-layers.ts` |
| `npm run verify:extraction` | `tsx scripts/rehearse-engine-extraction.ts` |
| `npm run verify:android` | `tsx scripts/verify-android.ts` |
| `npm run verify:windows-installer` | `tsx scripts/verify-windows-installer.ts` |
| `npm run verify:versions` | `tsx scripts/verify-versions.ts` |
| `npm run verify:licence` | `tsx scripts/verify-licence.ts` |
| `npm run verify:changelog-modules` | `tsx scripts/changelog-modules.ts` |
| `npm run verify:naming` | `tsx scripts/verify-naming.ts && npm run verify:cold-store && npm run verify:engine-name` |
| `npm run verify:cold-store` | `tsx scripts/verify-cold-store.ts` |
| `npm run verify:engine-name` | `tsx scripts/verify-engine-name.ts` |
| `npm run audit:long-functions` | `tsx scripts/count-long-functions.ts` |
| `npm run verify:gates` | `tsx scripts/run-gates.ts` |
| `npm run verify:test-baseline` | `tsx scripts/verify-test-baseline.ts` |
| `npm run verify:fast` | `tsc --noEmit && vitest run --changed --passWithNoTests && npm run verify:gates` |
| `npm run verify:chunks` | `tsx scripts/verify-chunk-graph.ts` |
| `npm run verify:bundle-budget` | `tsx scripts/verify-bundle-budget.ts` |
| `npm run verify:hidden-omission` | `tsx scripts/verify-hidden-omission.ts` |
| `npm run verify:build` | `npm run build && npm run verify:chunks && npm run verify:hidden-omission && npm run verify:reflow-browser` |
| `npm run verify:hidden-builds` | `tsx scripts/verify-hidden-builds.ts` |
| `npm run verify:contract` | `tsx scripts/verify-contract-changelog.ts` |
| `npm run verify:decisions` | `tsx scripts/verify-decisions.ts` |
| `npm run verify:agent-config` | `tsx scripts/verify-agent-config.ts` |
| `npm run verify:rule-duplication` | `tsx scripts/verify-rule-duplication.ts` |
| `npm run verify:agent-doc-links` | `tsx scripts/verify-agent-doc-links.ts` |
| `npm run verify:sweep-parity` | `tsx scripts/verify-sweep-parity.ts` |
| `npm run verify:a11y-keyboard` | `tsx scripts/verify-a11y-keyboard.ts` |
| `npm run verify:a11y-targets` | `tsx scripts/verify-a11y-targets.ts` |
| `npm run verify:contrast` | `tsx scripts/verify-contrast.ts` |
| `npm run verify:browser-floor` | `tsx scripts/verify-browser-floor.ts` |
| `npm run verify:reflow` | `tsx scripts/verify-reflow.ts` |
| `npm run verify:reflow-browser` | `tsx scripts/verify-reflow-browser.ts` |
| `npm run verify:blank-print-pages` | `tsx scripts/verify-blank-print-pages.ts` |
| `npm run verify:task-list-print-pages` | `tsx scripts/verify-task-list-print-pages.ts` |
| `npm run verify:click-through` | `tsx scripts/click-through-browser.ts` |
| `npm run verify:sweep-hygiene` | `tsx scripts/verify-sweep-hygiene.ts` |
| `npm run verify:pages-publication` | `tsx scripts/verify-pages-publication.ts` |
| `npm run verify:dev-preview-admin` | `tsx scripts/verify-dev-preview-admin.ts` |
| `npm run verify:silent-catches` | `tsx scripts/verify-silent-catches.ts` |
| `npm run verify:memory` | `tsx scripts/verify-memory-budget.ts` |
| `npm run verify:live-docs` | `tsx scripts/verify-live-docs.ts` |
| `npm run verify:poll-list` | `tsx scripts/verify-poll-list.ts` |
| `npm run verify:done-plan-paths` | `tsx scripts/verify-done-plan-paths.ts` |
| `npm run verify:wire` | `tsx scripts/verify-wire.ts` |
| `npm run verify:wire-index` | `tsx scripts/verify-wire-index.ts` |
| `npm run verify:ask` | `tsx scripts/verify-ask.ts` |
| `npm run verify:field-owners` | `tsx scripts/verify-field-owners.ts` |
| `npm run verify:ask-index` | `tsx scripts/verify-ask-index.ts` |
| `npm run verify:agent-index` | `tsx scripts/check-doc-index.ts --gate` |
| `npm run verify:wake-cards` | `tsx scripts/verify-wake-cards.ts` |
| `npm run verify:landing-tree` | `tsx scripts/verify-landing-tree.ts` |
| `npm run verify:coverage` | `tsx scripts/coverage-scope.ts` |
| `npm run verify:site-identity` | `tsx scripts/verify-site-identity.ts` |
| `npm run verify:indexability` | `tsx scripts/verify-indexability.ts` |
| `npm run verify:facades` | `tsx scripts/verify-facades.ts` |
| `npm run verify:human-register` | `tsx scripts/verify-human-register.ts` |
| `npm run verify:merge-integrity` | `tsx scripts/verify-merge-integrity.ts` |
| `npm run verify:landing-merge` | `tsx scripts/verify-landing-merge.ts` |
| `npm run verify:audit-budget` | `tsx scripts/verify-audit-budget.ts` |
| `npm run verify:import-field-label` | `vitest run src/domain/__tests__/pedigreeCellMeta.test.ts` |
| `npm run verify:import-plain-sentences` | `vitest run src/components/__tests__/importRestorePlainSentences.test.tsx` |
| `npm run verify:import-empty-review` | `vitest run src/domain/__tests__/csvNoNameColumnSentence.test.ts` |
| `npm run verify:hidden-boot` | `tsx scripts/verify-hidden-boot.ts` |

**Generators and registries (5)**

| Script | Command |
| --- | --- |
| `npm run sites:stage` | `node scripts/sites-stage.mjs` |
| `npm run relock:boot` | `tsx scripts/relock-boot.ts` |
| `npm run list:modules` | `tsx scripts/list-modules.ts` |
| `npm run knowledge:write` | `tsx scripts/knowledge-base.ts --write` |
| `npm run regen:agent-config` | `tsx scripts/regen-agent-config.ts --write` |

**Plans, handoffs and release context (6)**

| Script | Command |
| --- | --- |
| `npm run preflight` | `node prompts/preflight/uni/scripts/preflight-run-context.mjs` |
| `npm run preflight:gen` | `node prompts/preflight/uni/scripts/gen-preflight.mjs` |
| `npm run preflight:lint` | `node prompts/preflight/uni/scripts/preflight-lint.mjs` |
| `npm run preflight:report` | `node prompts/preflight/uni/scripts/preflight-final-report.mjs` |
| `npm run rules:load` | `tsx scripts/agent-rules.ts --load` |
| `npm run pre-merge:check` | `tsx scripts/pre-merge-check.ts` |

**App lifecycle (9)**

| Script | Command |
| --- | --- |
| `npm run dev` | `vite` |
| `npm run build` | `vite build` |
| `npm run preview` | `vite preview` |
| `npm run prepare` | `node scripts/install-git-hooks.mjs` |
| `npm run clean` | `rm -rf dist server.js` |
| `npm run lint` | `tsc --noEmit` |
| `npm run test` | `vitest run` |
| `npm run indexnow` | `node scripts/indexnow.mjs` |
| `npm run owner:queue` | `tsx scripts/print-owner-queue.ts` |

**Coverage shards (7)**

| Script | Command |
| --- | --- |
| `npm run coverage:domain` | `COVERAGE_AREA=domain vitest run src/domain --coverage && node -e "console.log('[coverage:domain] the domain shard is green: its tests pass and its coverage is in coverage/shards/domain/ — reported, not enforced, because ` |
| `npm run coverage:components` | `COVERAGE_AREA=components vitest run src/components --coverage && node -e "console.log('[coverage:components] the components shard is green: its tests pass and its coverage is in coverage/shards/components/ — reported, no` |
| `npm run coverage:storage` | `COVERAGE_AREA=storage vitest run src/storage --coverage && node -e "console.log('[coverage:storage] the storage shard is green: its tests pass and its coverage is in coverage/shards/storage/ — reported, not enforced, bec` |
| `npm run coverage:hooks` | `COVERAGE_AREA=hooks vitest run src/hooks --coverage && node -e "console.log('[coverage:hooks] the hooks shard is green: its tests pass and its coverage is in coverage/shards/hooks/ — reported, not enforced, because verif` |
| `npm run coverage:engine` | `COVERAGE_AREA=engine vitest run src/engine --coverage && node -e "console.log('[coverage:engine] the engine shard is green: its tests pass and its coverage is in coverage/shards/engine/ — reported, not enforced, because ` |
| `npm run coverage:native` | `COVERAGE_AREA=native vitest run src/native --coverage && node -e "console.log('[coverage:native] the native app shard is green: its tests pass and its coverage — the bridge and the native release checks — is in coverage/` |
| `npm run coverage:scripts` | `COVERAGE_AREA=scripts vitest run src/domain/__tests__ scripts --coverage && node -e "console.log('[coverage:scripts] the scripts shard is green: its tests pass and its coverage is in coverage/shards/scripts/ under its ow` |

**Other (25)**

| Script | Command |
| --- | --- |
| `npm run build:audit` | `tsx scripts/build-audit.ts` |
| `npm run preview:restart` | `tsx scripts/preview-restart.ts` |
| `npm run pedigree:from-backup` | `node --import tsx scripts/pedigree-from-backup.mjs` |
| `npm run test:changed` | `vitest related --run` |
| `npm run workflows:write` | `tsx scripts/workflow-catalog.ts --write` |
| `npm run payloads:write` | `tsx scripts/hidden-payload-manifest.ts --write` |
| `npm run changelog:modules` | `tsx scripts/changelog-modules.ts --write` |
| `npm run lint:code` | `oxlint --config .oxlintrc.json src scripts` |
| `npm run scan:duplicate-helpers` | `tsx scripts/scan-duplicate-helpers.ts` |
| `npm run verify` | `npm run verify:gates && npm run verify:coverage && npm run verify:test-baseline -- --results coverage/vitest-report.json` |
| `npm run measure` | `tsx scripts/measure.ts` |
| `npm run guard` | `node scripts/repo-guard.mjs` |
| `npm run land` | `tsx scripts/land.ts` |
| `npm run start:here` | `tsx scripts/start-here.ts` |
| `npm run proof:factory-reset` | `tsx scripts/proof-factory-reset-browser.ts` |
| `npm run check:offline-deep-links` | `tsx scripts/verify-offline-deep-links.ts` |
| `npm run check:doc-claims` | `tsx scripts/check-doc-claims.ts` |
| `npm run check:doc-index` | `tsx scripts/check-doc-index.ts` |
| `npm run check:generated-files` | `tsx scripts/check-generated-files.ts` |
| `npm run check:worker-update` | `tsx scripts/check-worker-update.ts` |
| `npm run ask:index` | `tsx scripts/ask-index.ts` |
| `npm run ask:append` | `tsx scripts/ask-append.ts` |
| `npm run wire:index` | `tsx scripts/wire-index.ts` |
| `npm run wire:append` | `tsx scripts/wire-append.ts` |
| `npm run screens:walk` | `node scripts/screens-walk.mjs` |

**Dependencies (generated).**

Every package in `package.json` is listed below with the reason it is there and the number of source files that name it. The install is `npm ci` from the committed lockfile; `.npmrc` sets `legacy-peer-deps=true`, `audit=false` and `fund=false`. The `workbox-build` override pins its `glob` dependency.

### Runtime dependencies (8)

| Package | Declared | Files naming it | Why it is here |
| --- | --- | --- | --- |
| `fflate` | `^0.8.4` | 14 | ZIP compression and extraction in the browser: backup archives, external import bundles and the support bundle (also inside the archive worker). |
| `lucide-react` | `^1.89.0` | 199 | The icon set used by the shell and every screen; dev builds rewrite barrel imports to per-icon ESM to keep the preview light. |
| `react` | `^19.3.1` | 271 | The UI runtime. The web app is React and must stay React (AGENTS.md §2). |
| `react-dom` | `^19.3.1` | 3 | React rendering into the DOM, imported as `react-dom/client` at the boot entry. |
| `sql.js` | `^1.17.0` | 12 | SQLite compiled to WebAssembly: the live relational store, executed in the page and persisted as raw `.sqlite` bytes. |
| `tesseract.js` | `^7.0.0` | 4 | The OCR engine for paper pedigrees and feed tags. It is loaded lazily from same-origin files in `public/ocr/`, never from a CDN (IMP-387). |
| `workbox-precaching` | `^7.4.1` | 2 | Precache of the built shell from `self.__WB_MANIFEST`, plus outdated-cache cleanup. |
| `workbox-routing` | `^7.4.1` | 2 | Runtime route registration for the navigation fallback and the two cache-first routes. |

### Development dependencies (19)

| Package | Declared | Files naming it | Why it is here |
| --- | --- | --- | --- |
| `@tailwindcss/vite` | `^4.3.5` | 2 | Tailwind CSS v4 as a Vite plugin: the utility classes every screen uses, with no PostCSS config to maintain. |
| `@testing-library/dom` | `^10.4.2` | 1 | DOM queries for the component test suite. |
| `@testing-library/react` | `^16.3.3` | 1 | Renders real components under Vitest/jsdom. |
| `@types/node` | `^22.20.7` | 1 | Node types for the build config and the `scripts/` gates. |
| `@types/react` | `^19.3.0` | 1 | React type definitions. |
| `@types/react-dom` | `^19.3.0` | 1 | React DOM type definitions. |
| `@types/sql.js` | `^1.16.1` | 1 | Type definitions for the `sql.js` WASM API. |
| `@vitejs/plugin-react` | `^6.3.0` | 2 | JSX transform and the React refresh runtime for `npm run dev`; production builds use the same transform. |
| `@vitest/coverage-v8` | `^5.1.2` | 1 | V8 coverage provider behind `verify:coverage` and the coverage floors. |
| `fake-indexeddb` | `^6.2.8` | 1 | An in-memory IndexedDB implementation so adapter and restore tests run in Node. |
| `jsdom` | `^31.0.1` | 1 | The DOM environment the component and hook suites run in. |
| `oxlint` | `^1.97.0` | 0 | Fast JS/TS/React linter (`npm run lint:code`, `.oxlintrc.json`) compatible with TypeScript 7.0.2 without requiring the TS compiler JS parser API. |
| `playwright` | `^1.65.1` | 13 | Headless Chromium for `verify:reflow-browser`, the build-only layout sweep. |
| `tailwindcss` | `^4.3.3` | 1 | The Tailwind v4 engine loaded by the Vite plugin; not imported by app code. |
| `tsx` | `^4.21.0` | 5 | Runs the TypeScript gates and generators under `scripts/` without a separate build step. |
| `typescript` | `^7.0.2` | 1 | The typechecker behind `npm run lint`, `verify:engine` and the isolated extraction rehearsal. |
| `vite` | `^8.4.2` | 12 | Dev server and production bundler (Rolldown-backed in Vite 8), with the custom plugins in `vite.config.ts`. |
| `vite-plugin-pwa` | `^2.0.0` | 2 | PWA manifest, service-worker packaging (`injectManifest`) and precache injection. |
| `vitest` | `^5.1.0` | 9 | The test runner for the suite under `src/**/__tests__`. |

`tesseract.js` shows a low file count because the app does not import its bundle directly: the engine is served from `public/ocr/` and reached through `src/storage/ocrEngineAssets.ts`, while the package remains the source of those files and the type surface for the parser.

### Vendored payloads owned by a hidden module (3)

`MODULE_BUILD_PAYLOADS` names the `public/` folder each hidden module owns; the build deletes that folder from `dist/` while the module is off, so it never enters the bundle or npm's dependency review. The bytes and their origin are still reviewable: `scripts/hidden-payload-manifest.json` records each file's owner, upstream package and version, size and SHA-256, and `verify:module-hidability` fails when the tree, the manifest, the `PAYLOAD_UPSTREAM` table or `THIRD_PARTY_NOTICES.md` disagree.

| File | Upstream | Owner module | Bytes | SHA-256 |
| --- | --- | --- | --- | --- |
| `public/ocr/eng.traineddata.gz` | @tesseract.js-data/eng 4.0.0_best_int | `ocr-parser` | 2952873 | `45b4cb346724ac17…` |
| `public/ocr/tesseract-core-simd-lstm.wasm.js` | tesseract.js-core 7.0.0 | `ocr-parser` | 3899472 | `c58b46a4c796c0b8…` |
| `public/ocr/worker.min.js` | tesseract.js 7.0.0 | `ocr-parser` | 111307 | `576b7df7e3393e13…` |

**Tests.** Test files live beside their subject in `__tests__/` folders (the live count is generated in chapter 01) and run under Vitest. Suites default to the `node` environment, and a file that needs a DOM opts in per file with an `@vitest-environment jsdom` pragma; `fake-indexeddb` supplies storage to those. Coverage is enforced by `verify:coverage` with per-area floors and collected by the `v8` provider, never `istanbul`; the shard
commands (`coverage:domain|components|storage|hooks|engine|native`) measure one area and enforce no floor, so
they are a diagnostic, never a substitute.

**The floor measured on main (2026-12-11).** A full `verify:coverage` on `main` at `2d1b046c` took **256 s** over **577 files** and passed: global **93.76% statements / 82.51% branches / 90.97% functions / 95.21% lines** against floors of 87/75/82/89, every per-area floor held with 3 to 9 points to spare (domain 95.55/82.48/96.46/97.28 of 92/78/93/94, components 91.97/83.27/87.10/93.20 of 84/75/77/84, storage 92.87/78.68/92.08/94.62 of 90/76/90/91, hooks 98.40/87.44/97.32/98.93 of 89/76/84/89, engine 93.41/84.91/94.47/95.41 of 85/75/90/88), and `verify:zero-coverage` found no `src/` file of 50 or more statements at 0%. CI still owns the schedule, not a different check: `npm run verify:coverage` is the same command with the same `vitest.config.ts` floors, and since 2026-12-13 CI runs it once in the required job as a report-only step (see below). The global floors now sit about 7 points under main, but their replacement belongs to P4 of `AskKim/staging/plans/handoff-v4-package-shell-and-gate-split.yaml`, which is post-release and still `[TODO]`; the raise this file's own rule implies (floor = measured − 1) is 92/81/89/94.

**Coverage is measured, not gating (owner's decision, 2026-12-11).** The full run takes more than eight minutes even on the largest machine the owner has. It was moved to CI to get it off the merge bottleneck, and then no one watched it there. While agents land in parallel it also fails for reasons that have nothing to do with the change under test. So the required `Test, Typecheck & Build` job runs it once, in a `continue-on-error` step: the step reports a coverage pass or fail and cannot fail the check, so the floor can never block a push or a pull request. That same run writes `coverage/vitest-report.json`, and the next step blocks only on a red test that is not on `docs/agent/known-red-tests.json`. The command and the `vitest.config.ts` floors are unchanged; no check was deleted and nothing moved out of the repo. The twice-daily agent run is still the real watch, and a manual run is one click on `ci.yml` in the Actions tab.

**Measured baseline (2026-12-08).** A full `verify:coverage` run took **275.0 s wall clock** while its
per-file durations summed to **259.0 s** across **491 files** and **4,653 tests** — an effective
parallelism of about **0.94**, so the run is near-serial and the wall time is set by the slowest
worker, not by the suite size (subsequent 2026-12-08/09 runs with `maxWorkers` floor 4 and fake-timer isolation removed measured 109–236 s on Freebuff and 365.56 s on a loaded 2-core VM across 503 files / 4,766 tests). Git hooks (`.githooks/pre-commit`, `.githooks/pre-push`) and the Merge Train (`.github/workflows/land-queue.yml`) intentionally skip `verify:coverage`, while post-merge `.github/workflows/ci.yml` and release workflows run it on 4-core runners. Remaining pre-V3 runtime hotspots uncovered by the 2026-12-08 audit are: uncached `initSqlJs(config)` WASM compilation on every adapter open in `src/storage/webSqliteRuntime.ts` (`createSqlJsStatic`) and `src/engine/storage/sqliteWasmStorageAdapter.ts` (`initialize`); unnecessary `@vitest-environment jsdom` pragmas on 6 zero-DOM worker/props suites and 6 `localStorage`-only storage suites; 16 child Node process spawns (`spawnSync`) in `sweepParity.test.ts` and `mergeTrain.test.ts`; 100k-iteration PBKDF2 fixtures in UI backup/restore and clock-skew suites; and unstubbed `window.scrollTo` stderr stack allocation in `vitest.setup.jsdom.ts`. That baseline is what a pool, worker-count or isolation-heuristic
change is measured against, before and after; it is a measurement, not a target. A change to the SQLite split, a restore path, the store
contract or an engine should add or update a test in the matching folder; the component suites render
real components with only ports mocked. For the V4 framework split, note five gate couplings: (1)
`tsconfig.engine.json` currently inherits `"types": ["vite/client", "vite-plugin-pwa/client"]` and
`"jsx": "react-jsx"` from `tsconfig.json` while `rehearse-engine-extraction.ts` symlinks root
`node_modules` and skips `__tests__`, so standalone `@engine/*` + `@features/*` compilation must tighten
to `"types": []`; (2) pure framework tests still sit in content folders
(`src/domain/__tests__/binaryEncoding.test.ts`, `src/components/__tests__/printPreviewHelpers.test.ts`)
and `vitest.config.ts`'s `'src/engine/**'` floor (85/75/90/88) relies on indirect coverage from
`src/domain/__tests__/` and `src/storage/__tests__/`; (3) `vitest.config.ts` pairs per-layer globs with a repo-wide global average floor (`87/75/82/89`) that only passes because `engine`/`domain`/`storage` (`90–93%` functions) pull up `src/components/**` (`41.6%` of repo lines, `84.0%` statements / `77.1%` functions / `85.7%` lines), so `M4` must replace the repo-wide global average with explicit targeted per-layer thresholds (`domain`, `storage`, `hooks`, `app`, `components`, plus standalone `vitest.engine.config.ts` thresholds for `engine` and `features`) before `M5` extracts framework folders; (4) thirteen scripts plus `decisions.json`
`invariants[].filePath` hardcode `src/{engine,features,utils}` paths (`audit-layers.ts`,
`rehearse-engine-extraction.ts`, `list-modules.ts`, `verify-inventory.ts`, `verify-readmes.ts`,
`verify-contrast.ts`, `verify-memory-budget.ts`, `verify-browser-floor.ts` — which regex-reads warning
floors directly out of `deviceCapabilityProfile.ts` — `verify-android.ts`, `lib/module-cycles.ts`,
`verify-a11y-targets.ts`, `verify-reflow.ts` and `knowledge-base.ts`); and (5) `verify:knowledge-base`
and `verify:licence` run on every slice, so any commit adding a package (such as
`@sqlite.org/sqlite-wasm` or `es-check`) must update `DEPENDENCY_PURPOSE`, `THIRD_PARTY_NOTICES.md` and
`npm run knowledge:write` in that same commit.

**The conventions that are gated.**

| Convention | Enforced by |
| --- | --- |
| Layer direction, no sibling-feature imports, no DOM in pure code | `verify:layers`, `modularLayerArchitecture.test.ts` |
| Engine/features/utils compile with no app layers present | `verify:engine`, `verify:extraction` |
| Every `src/**` and `scripts/*.ts` module has a `PART 1 — FOR HUMANS` / `PART 2 — FOR AI / DEVELOPERS` header, Part 1 first | `verify:dual-audience` (ratchet allowlist may only shrink) |
| Every internal doc page has both audience halves and is indexed in `docs/README.md`; every gate is listed in `scripts/README.md` | `audit:docs --check` |
| Every folder README names its modules; no stale file citation | `verify:readmes` |
| Boot files (`src/main.tsx`, `src/App.tsx`, `index.html`) are SHA-256 locked | `verify:improvements` (`BOOT_ENTRY_LOCK_CHECKSUMS`) |
| No `as any`, `@ts-ignore`, `@ts-expect-error`; root-cause typing only | review + `verify:agent-config` (rule text) |
| A silent `catch` must report or carry a written reason; the baseline may only shrink | `verify:silent-catches` |
| The store's 207-key surface cannot change without a changelog line | `verify:contract` |
| Components use facades, never the store internals | `verify:facades` |
| A registered module must be hidable by route, payload, stub or shared-code reason | `verify:module-hidability` |
| Hidden modules must be absent from the bundle, precache, prerender and sitemap | `verify:hidden-omission` + `build` |
| Boot chunk count, largest chunk, precache size, data chunk ceilings | `verify:chunks` + `scripts/chunk-budget.json` |
| Memory budgets (photo caches, mirrors, snapshot thumbnails, startup payload) | `verify:memory` |
| 24px touch targets, accessible names, forced-colors/containment CSS | `verify:a11y-targets` |
| No horizontal overflow at 320/640 px on every deep-linkable route | `verify:reflow`, `verify:reflow-browser` |
| Version strings agree across four files + Gradle + Fastlane | `verify:versions` |
| Local chain, CI, the sweep table and the shipping workflows run the same gates | `verify:sweep-parity` |
| Decision-ledger invariants hold and generated renders agree | `verify:decisions` |
| The module catalogue, extraction inventory and MODULES.md agree | `verify:modules`, `verify:inventory` |
| **The knowledge base agrees with the code** | `verify:knowledge-base` |

**Generated files — never hand-edit.** `MODULES.md` (`npx tsx scripts/list-modules.ts --write`),
`dist/*` (`npm run build`) and `KNOWLEDGE_BASE.md`
(`npm run knowledge:write`). The owner queue is the opposite: `src/domain/humanAttentionRegister.ts`
is hand-authored, tiered and gated by `verify:human-register`. Prompt guardrails are `gated` rows in that same ledger. The decision ledger is the one
hand-written record: `docs/decisions/decisions.json`, checked by `npm run verify:decisions`.

**Plans, claims and landing.** Work that spans runs is a `workorder-<topic>.yaml` (or legacy
`handoff-<topic>.yaml`) in `AskKim/staging` `plans/` with a `status:` checklist. A3-5 reads that
folder read-only, and a chat claims a plan on the wire before its first edit. No plan command runs in
A3-5: the plan queue was removed on 2026-12-19. A finished plan file is deleted in the run that finishes it
(ask an assistant on the wire to delete it from staging). The owner's standing policy (2026-12-01)
lets any agent commit, push and merge to `main` itself **after** the gates pass; `release`, the Pages
workflow, tags and the live hosting path are out of scope without an explicit request.

**Writing discipline.** Diff-first edits (`str_replace`, never whole-file rewrites), read the window not
the file, batch tool calls, put scratch in `/tmp`, keep `AGENTS.md` under its 40,960-byte budget by
moving detail to a `docs/` page. Report a finished turn as one line: `Verified: PASS` or
`Verified: FAIL — <the check>`, never a command list. Pushback is expected when a premise is wrong or a
gate is being loosened.

**How to add each kind of thing.**

| Adding… | Files to touch | Gates that will tell you |
| --- | --- | --- |
| A module | the file with a dual-audience header, its folder README row, a test if it branches | `verify:dual-audience`, `verify:readmes`, `audit:docs` |
| A screen/route | `src/components/routes/<id>.tsx` + the three records in `routes/index.tsx`; prerender only if deep-linkable | `verify:module-hidability`, `verify:reflow`, `build`+`verify:indexability` |
| A dependency | `package.json` + the `DEPENDENCY_PURPOSE` map in `scripts/knowledge-base.ts` + this document | `verify:knowledge-base` |
| A SQLite table | `sqliteSchema.ts` migration + row mappers/writers/readers + the `TABLE_PURPOSE` map | `verify:knowledge-base`, storage tests, native schema guard |
| A file format | an importer/exporter module, its registry row, a module id, the app CSV schema | `verify:module-hidability`, `verify:layers` |
| A storage backend | an `IStorageAdapter` implementation in `@engine/storage` + the composition-root choice | `verify:engine`, `verify:extraction`, storage tests |
| A gate | `scripts/verify-*.ts` with the dual header, the npm script, `verify:gates` **and** a `ci.yml` step, `scripts/README.md` | `verify:sweep-parity`, `audit:docs` |
| A settled decision | a `soft`/`rule`/`gated` row in `docs/decisions/decisions.json`, with `where`, `gate` and `invariants` on a gated row | `verify:decisions` |

**The self-updating knowledge base.** `KNOWLEDGE_BASE.md` is rendered from `docs/knowledge/*.md` plus
live facts. The loop is: change code → `npm run knowledge:write` → commit the regenerated document with
the change. `verify:knowledge-base` runs inside `verify:gates`, so a forgotten regeneration fails the
same way a broken layer rule does. Facts regenerate themselves; the prose is curated, and the gate
refuses a dependency or table with no written purpose.

---

## 08 — History and hard lessons

The improvement registry is the project's memory: every deliberate fix becomes an entry with the
invariants that must keep holding. This chapter reads that history for the accidents that changed the
architecture, because the reason behind a rule is what stops it being "cleaned up" later.

### PART 1 — FOR HUMANS

**The theme is trust.** Most of the serious bugs in this project were not wrong numbers; they were ways
the app could appear fine while losing something. A phone browser crashing mid-save. A cached old
version that never updates. A restore that half-applies. A silent error that hides a failed backup. An
inbreeding calculation that loops forever on a corrupted family tree. A dependency that quietly
downloads code from the internet while the app says "on device".

Each of those is now a rule with a test. The list below is the short version of "why is the app so
careful about that?".

**A few worth knowing as a user.** The app keeps a rolling vault copy because browsers do clear
storage. It warns instead of silently starting empty. It refuses impossible parent links. It does not
trust a device clock when merging two copies. It makes you confirm a destructive restore and shows you
what conflicts first. It tells you when a new version is waiting rather than reloading under you.

### PART 2 — FOR AI / DEVELOPERS

The entries below are the load-bearing ones — the incidents that produced an invariant, a gate or a
structural rule still visible in the code. Each line names the entry, the failure, and what now prevents
it. The durable rules those incidents produced are rows in `docs/decisions/decisions.json`, and the
reasoning behind the largest ones lives in `docs/decisions/000N-*.md`.

| Entry | What went wrong | What now prevents it |
| --- | --- | --- |
| IMP-007 | Android Chrome tabs crashed during startup and bulk work; a corrupted lineage could make the COI recursion loop. | Cycle guard before a parent link, memoised COI, batch storage writes, and a boot that does less. |
| IMP-009 | A crash produced a blank page with no diagnosis, and a damaged database had no self-repair path. | `CrashErrorBoundary`, the persistent crash log and database health check/repair. |
| IMP-010 | Offline edits had no durable outbox, and a ZIP backup omitted full-resolution photos. | `sync_outbox` + conflict log, and a photo-complete archive built in the worker. |
| IMP-016 | A failed lazy chunk (usually after a deploy) left a blank screen. | `lazyRoute` retry, one-time reload recovery and a route-level error boundary. |
| IMP-018 | Browser-cleared storage looked like an empty barn; OPFS had no vault; an IndexedDB migration could strand data. | Wiped-storage detection and recovery, OPFS vault, cold store, migration guard. |
| IMP-019 | A crash loop could reload forever; an old service worker could pin an old app. | Crash-loop circuit breaker, manual/notified update governor, ES2018 fallbacks. |
| IMP-023 | Clock skew let an older edit win a merge, `updatedAt` alone was not monotonic, exports could be read in transit, and a restore could not be inspected first. | Monotonic `_rev` + skew-adjusted comparison, pre-restore archive inspector, encrypted export. |
| IMP-027 / IMP-032 | Deep pedigrees and large exports exhausted mobile memory. | Lazy branch viewport, virtualised lists, streamed exports staged through OPFS `/tmp`. |
| IMP-052 | A GitHub import could leave a non-booting tree; SQLite migrations were not atomic. | Post-import bootability checks, atomic version-gated migrations, bundle hygiene. |
| IMP-062 | A full disk silently failed writes; generated print HTML could execute script. | IndexedDB quota recovery, print-stage sanitisation, smaller boot chunks. |
| IMP-063 / IMP-065 | The mobile dev preview ran out of renderer memory; a stale chunk 404 looked like a crash. | Dev sourcemap stripping and per-icon ESM; pre-boot error separation and stale-chunk reload. |
| IMP-087 / IMP-257 / IMP-307 / IMP-427 | Dev passed while production built circular chunk imports; removing the IndexedDB migration hop and grouping modules created new cycles. | `verify:chunks` ratchet, explicit chunk groups with the cycle each prevents, and an allowlist that is now empty. |
| IMP-088 → owner decision | Diagnostics prose was precached for offline-first reasons, then reversed when the cost was measured. | Owner decision 2026-11-29 excludes the registry/prose chunks; `verify:chunks` caps the precache. A decision can be revisited — record why. |
| IMP-300 | Splitting the improvement-registry facade into two chunks threw "not iterable" at init. | The facade, types, contract and entry modules stay in one chunk; the parts hang off it. |
| IMP-310 | A browser could run a stale copy while claiming to be current. | `dist/build.json` names the emitted entry chunk; Settings compares and shows "Outdated copy". |
| IMP-618 | A deploy removed the route chunk an installed copy or an open tab still named, so opening Settings threw `TypeError: Failed to fetch dynamically imported module`, reached the React crash boundary as a `FATAL [react]` render crash, and reloaded back into the same stale shell (seen on Kim's phone, Android 16 Chrome, 23,661 rows, 2026-12-13). | The route loader throws a typed `RouteChunkError` that names the file, and its boundary shows a calm notice with one reload; `src/utils/staleShell.ts` compares the compiled build stamp with the deployed `/build.json` on load and stops the retry; the update card purges the old build before it reloads; and the worker asks the origin for a navigation before the precache, so a reload lands on the deployed shell. Tests: `src/utils/__tests__/staleShell.test.ts`, `src/utils/__tests__/lazyRouteStaleShell.test.tsx`, `src/storage/__tests__/pwaUpdateStaleShell.test.ts`, `src/__tests__/serviceWorker.test.ts`. |
| IMP-387 | A deep audit found the OCR engine fetching JS and 3 MB of data from `cdn.jsdelivr.net` while the UI said "on device"; the print iframe was unsandboxed; the share-target POST was uncapped; CI lacked `permissions:`; the release APK could be debug-signed but was named `-unsigned`. | Same-origin OCR assets with a CacheFirst route, sandboxed print iframe, 150 MB/300 MB share caps, read-only CI permissions, honest artefact naming, and the security checks written into the prompts. |
| Silent-catch ratchet | A failed backup or write could be swallowed by a bare `catch {}` with no trace. | `verify:silent-catches` requires every silent catch to report or carry a written reason, with a baseline that may only shrink. |
| Store contract (IMP-089/101) | The one store surface changed under screens during the slice decomposition. | 207 keys frozen in `storeContract.keys.json`, `verify:contract`, and a required changelog line. |
| Plan protocol | Two agents could claim the same handoff, or leave a finished plan as a permanent notice. | `plans:claim` with a heartbeat, `verify:plans`, `verify:plan-freshness`, and delete-on-finish. |

**The recurring lesson.** Every one of these is a variant of "the app looked healthy while something
was lost". When adding a feature, ask what its failure looks like to the user, then make that failure
loud, recoverable and covered by a test. When a rule looks fussy, find its entry first: the fussiness is
usually a scar.

**The newest logged work (generated).**

`docs/decisions/decisions.json` holds 115 settled decisions, each a `soft`, `rule` or `gated` row; a `gated` row names the npm gate that fails when the decision is undone. The newest twelve by decision date:

| Date | Decision |
| --- | --- |
| 2026-12-20 | The V4 extractable engine exposes five standard host-to-engine surfaces before repo extraction: IDiagnosticSink, IEngineEventBus, ISchemaMigrator, IContentImporter/IContentExporter, and AppRouteDescriptor in @engine/*, with zero content-domain terms. |
| 2026-12-19 | Documents the app itself reads live under `docs/app/`, and the admin ones live under `docs/app/admin/`. A page a reader needs stays while that reader needs it. |
| 2026-12-19 | The work-order plan queue left `AskKim/A3-5`: the plan tools, the queue page's render, the Admin Run plan counts and the plans-check workflow were removed, and the plans are kept in `AskKim/staging` as plain history docs. The ideas backlog stays at `docs/plans/suggestions-backlog.md` because the app shows it. |
| 2026-12-19 | Any file another AI platform loading the code (AI Studio, Claude) does not need does not belong in AskKim/A3-5. A file stays in AskKim/A3-5 only if an AI platform loading the code needs it, plus what the build, a check or a poll reads there. |
| 2026-12-18 | The Merge Train batches `scripts/post-git-merge.sh`, `verify:gates -- --skip-build`, and 3-build `verify:audit-budget -- --build` + `verify:bundle-budget -- --reuse-keeper-dist` once per drain pass (with one-by-one quarantine fallback on failure), and `.gitattributes` + `scripts/merge-integrity.json` auto-resolve `docs/agent/state/REMAINING_WORK.md`, `wire/INDEX.md`, `ask/INDEX.md`, and append-only `wire/*.md`. |
| 2026-12-17 | The Merge Train runs fast static gates (`verify:gates -- --skip-build`, `preflight:lint`, `gen-preflight`) per branch, defers both build-heavy gates (`verify:audit-budget -- --build` and `verify:bundle-budget`) to once per drain pass with a one-by-one quarantine fallback on combined failure, and skips both build gates only when every changed path in `origin/main..HEAD` matches `isNonBundlePath` (strictly non-bundled docs/primers; never `src/` or `prompts/`). |
| 2026-12-16 | ARBA registration number and Grand Champion number are core identity for a rabbit, on the same level as the name. The registration number is a recovery key: with it ARBA can find a lost pedigree months later, and a Grand Champion number can sometimes be found from it. Neither field may belong to a module a keeper can hide, and neither may be dropped by backup, export, restore or migration. Hiding one removes only the row on screen, never the stored value. Any future change that moves either field needs a proof that every one of those paths still carries it. |
| 2026-12-16 | If an assistant is ever set to work from the live repo (`AskKim/Pedigree`), its recent assistant files are not there; it must fetch them from `AskKim/A3-5` and `AskKim/buffy`, or the live repo needs a one-line pointer saying where they live. |
| 2026-12-16 | Rules, findings, decisions, state pages, the wire and ask files, the memory jogger and the start page stay in `AskKim/A3-5` where checks and polls look. Team prose and audits are written and edited directly in `AskKim/buffy` by the assistants with their own GitHub tools, at no agent-token cost. The wire and ask files, with their helper scripts and checks, are to move to `AskKim/buffy` once the current rebuild settles, leaving `AskKim/A3-5` a pointer; this is a plan, not done on 2026-12-16. |
| 2026-12-16 | A file stays in `AskKim/A3-5` only if the app's build, a check, or a poll needs it there. Everything else that is team material — living docs, ideas, the recap template, audit reports and prose — belongs in `AskKim/buffy`, the docs repo renamed from `AskKim/Docs` on 2026-12-16, and leaving a file on dev has to be justified by what actually reads it. Written as rule 8 in `AskKim/buffy` `agent/WORKING_TOGETHER.md`. |
| 2026-12-16 | The former orphan field `LitterWeightMilestone.notes` (`breedings.litter_weight_milestones_json[].notes`) belongs to `breeding`, the module that owns the `breedings` table; it is no longer `NONE`. Litter-weigh-in normalization writes or preserves it, no screen or export reads it, so it stays and is listed as a removal candidate. |
| 2026-12-16 | The former orphan field `Animal.weanedDateIso` (`animals.weaned_date_iso`) belongs to `herd`, the module that owns the `animals` table; it is no longer `NONE`. The weaning outcome writes it, no screen or export reads it, so it stays and is listed as a removal candidate. |

A full list is `docs/decisions/decisions.json`, checked by `npm run verify:decisions`; the prose record behind the four original architecture decisions stays in `docs/decisions/0001…0004-*.md`.

---

## 09 — Evaluation and review

This chapter is the evidence pass behind the rest of the knowledge base: what was actually run on the
tree, what passed, what was found, what was fixed, and what was not checked. It is dated so a later
reader can tell which claims were observed and which were inherited from the repository's own
documentation.

### PART 1 — FOR HUMANS

**What this pass did.** It installed the project from its lockfile on the runtime the project asks for,
typechecked it, built it, ran the checks, opened the built app in a browser and read the code layer by
layer. It then wrote this knowledge base and made the repository keep it current automatically.

**What it found.** The build, the typecheck and the whole test suite are healthy, and the app is
unusually well defended against the failure modes that matter here (storage eviction, stale caches,
half-restores, silent errors). One real defect surfaced only in the browser: the development preview
served every screen with no stylesheet at all. The cause was the dev-only stand-in for Vite's HMR
client, whose `updateStyle` had been made a no-op; every dev CSS import injects through it, so the app
rendered as an unstyled document while the production build (which links a real stylesheet) was fine.
The stub now keeps real style injection, and a reload showed the intended dark paper-and-forest theme,
Fraunces headings and Plus Jakarta body text. Smaller findings were a build-time optimisation that no
longer splits anything and a documented runtime requirement the default environment did not meet.

**What it did not do.** It did not test on a real phone, did not run the Android Gradle build (the SDK
is several gigabytes and not installed here), did not sign in anywhere (there is no account), and did
not exercise every form and modal in every screen. It walked every route and the onboarding flow
in a real browser, not every interaction. The checks that need those environments are named below.

### PART 2 — FOR AI / DEVELOPERS

**Environment.** The image ships Node 24.22.1, while the runtime `.nvmrc` (22) and `engines.node` (`>= 22`)
now name Node 22 — the declared major moved from 24 to 22 after this pass. This pass measured on Node **26.14.0**, the major CI then installed, put first on `PATH`, so the
typecheck, build and gates ran on the runtime CI then used. `npm ci` installed 438 packages from the
committed lockfile and ran the `prepare` hook (git merge mechanics). Two install scripts
(`esbuild`, `tesseract.js`'s donation notice) were reported as not allow-listed by the environment's
npm wrapper; neither affects the build, which succeeded.

**Checks run.**

| Check | Result |
| --- | --- |
| `npm ci` | Passed, 438 packages, lockfile honoured. |
| `npm run lint` (`tsc --noEmit`, TS 7) | Passed. |
| `npm run build` (Vite 8, Node 26) | Passed: the main bundle, the hidden-payload removal (`ocr`, 6,800 KiB), the service worker and the precache were all produced. Exact sizes are in the build log; the chunk gate below is the one that enforces them. |
| `npm run verify:gates` | Passed: 32 chain gates, including the new `verify:knowledge-base`. |
| `npm run verify:coverage` | Passed on Node 26.14.0 both on this pass's tree and on the landed tip (351 files first, 361 after the merges that arrived while it ran; the gate reports the live count): statements 83.00%, branches 71.17%, functions 74.86%, lines 85.01% — above every floor. |
| `verify:chunks` | Passed: no new circular chunk import, and every bundle budget held (boot chunks/KiB, largest chunk, precache and the derived data-chunk ceilings). |
| `verify:hidden-omission` | Passed: 151/151 precache entries and 120/120 chunks accounted for; the hidden `ocr` payload (6,800 KiB) is absent. |
| `verify:indexability` | Passed: 12 pages, 12 sitemap URLs, text and anchors above the floors, valid structured data, no large non-page artifact reachable. |
| Dev server | Started on `0.0.0.0:3006` (Node 26), `/` served `200 text/html`, `/version.json` `200 application/json`; the authenticated preview origin (see below) loaded the real app. |
| Prerendered pages (DOM) | Parsed `dist/index.html`, `dist/herd/index.html` and `dist/pedigree/index.html` with jsdom: correct titles, self-referential canonicals on the public origin, unique JSON-LD `@id`s (website/webpage/breadcrumb), 12 internal links and 690–970 characters of no-JS text per page. |
| Browser render (cloud browser) | Passed after the IMP-566 fix: onboarding steps 1–3 completed on the documented defaults, sample herd seeded (161 animals / 180 records), dark theme and both brand faces applied, and 20 routes loaded at 1024×768 with **zero console errors, zero page errors and zero horizontal overflow**. Herd, Pedigree, Breeding and Dashboard were re-measured at 390×844 with no horizontal overflow; a few sub-24px inline controls appeared on Breeding and Dashboard, but the static `verify:a11y-targets` gate is green and none was an unlabelled icon-only button. |
| `verify:reflow-browser` | **Not run.** No Chromium system libraries are present (the headless shell cannot load `libglib-2.0.so.0`) and the sandbox has no root/sudo to install them. The real-browser pass above exercised the same routes manually at one narrow width, but not at the gate's two exact viewports with its fresh-profile defaults; report it as not run, not as a pass. |
| Android Gradle build | Not run: JDK 17 + Android SDK (~3–4 GB) and a licence acceptance are required; `verify:android` is the static stand-in and runs in the gate chain. |
| Real-device / iOS / desktop shells | Not run: no device, no Xcode, no native desktop project to launch. The Apple and desktop folders are contracts, not apps. |

**Code findings.**

1. **Ineffective dynamic import (real, harmless).** The production build reports
   `[INEFFECTIVE_DYNAMIC_IMPORT] src/domain/onboarding.ts is dynamically imported by
   src/hooks/workspaceStore/useSpeciesDataActions.ts but also statically imported by src/App.tsx,
   src/components/GettingStartedScreen.tsx, src/components/HerdScreen.tsx,
   src/components/SampleDataNotice.tsx`, so the dynamic import cannot move the module into its own
   chunk. It is not a bug — the module is small and boot-resident by design — but the `import()` in
   `useSpeciesDataActions.ts` is a split that never happens. Left as-is: changing it is a behaviour-neutral
   refactor outside this request's scope, and the build already reports it.
2. **Runtime requirement vs default image (as of this pass).** The default Node 24 produced
   `EBADENGINE` warnings on install then, because `engines.node` still required Node 26 and the
   repository's own rule called a different major "unsupported, not merely different". That no longer
   describes the declared runtime — `.nvmrc` and `engines.node` now name Node 22, which Node 24
   satisfies — but the note stays so the next runner does not misread this section's Node 26
   measurements as a shipping-runtime pass.
3. **Declared-but-vendored dependency.** `tesseract.js` is a runtime dependency but no app module
   imports its bundle: the worker, WASM core and English data are served from `public/ocr/` through
   `src/storage/ocrEngineAssets.ts` (the IMP-387 fix), and the package is the source of those files.
   The dependency table marks this rather than calling it unused.
4. **Generated-document freshness is the real drift risk.** `MODULES.md` and
   `EXTRACTION_INVENTORY.md` are renders. They are gated, so they cannot silently drift, but they
   must never be hand-edited. The owner queue is hand-authored and gated instead. This knowledge base
   follows the same pattern.
5. **One merged test tripped its own layer gate (real, fixed).** A test that arrived with
   `origin/main` in `src/features/ics-calendar/__tests__/icsLineFolding.test.ts` imported its subject
   through `'../icsBuilder'`. The cross-feature rule in `alpha3ModularWiring.test.ts` forbids every
   `../` import from a feature (except the shared `featureModule.interface`), so the check reported a
   sibling-feature import that was really the feature's own builder. The import now uses the feature's
   public barrel (`@features/ics-calendar`), which the rule allows by design; the check was correct to
   fire and the test was the thing out of convention. `origin/main` was red on this one file before
   this pass landed; nothing else failed.
6. **The dev preview was unstyled (real, fixed).** `stubViteHmrClientPlugin` in `vite.config.ts`
   answers `/@vite/client` with a hand-written module so the deliberately disabled HMR client cannot
   open dead WebSockets. Its `updateStyle`/`removeStyle` were `noop`, but Vite's dev CSS transform
   injects every imported sheet through exactly that function, so the document kept only
   `/boot/first-paint.css`. The stub now maintains a `Map` of `<style data-vite-dev-id>` elements and
   updates/removes them. Production was never affected, which is why the build, the tests and the
   dist-reading gates all stayed green while the preview looked broken; the lesson is that a
   dev-only compatibility shim is part of the runtime, not a comment. IMP-566 records the fix with a
   forbidden-substring invariant so a no-op cannot come back.

**Fresh-eyes second pass.** After the first draft, the whole tree was re-read against the chapters and
the following were missing or thin, and were added:

- the **improvement registry mechanism** (claim → entry → prose → ledger, invariants as anti-regression
  checks), which is the project's actual memory and deserves its own explanation;
- the **module hider** as both a runtime and a build switch, including `MODULE_SHARED_CODE` and the
  hidden-omission proof;
- the **prerender / crawl surface** (11 deep-linkable pages, JSON-LD, soft-404, `llms.txt`,
  `verify:indexability`) — the "site" is more than the SPA shell;
- **ports** as the capability boundary and the empty UI-storage coupling budget;
- **memory and chunk budgets** as first-class constraints (photo cache tiers, boot chunks, data chunks);
- the **CSP** and what `connect-src` actually permits, which turns the privacy claim into a policy;
- the **silent-catch ratchet**, the store-contract changelog and the plan/claim protocol;
- **`sites/`** staging and the manual, Bun-only Pages workflow that must not be "tidied";
- the difference between the **PWA (real)**, the **Android APK (built)** and the **Apple/desktop
  blueprints (contracts)**, which the README states but is easy to misread as three shipped apps;
- **deep-linkable vs in-app-only routes and hidden modules** — the generated route table now carries
  both columns, because `?route=crm` landing on the dashboard looks like a defect until the allowlist
  and `MODULE_STATUS` explain it;
- **dev/production differences** that make the preview untrustworthy as a production oracle: no
  hidden-screen stubbing, no CSP, no prerender, no service worker, a compile-on-first-visit cost, and
  the HMR stub whose style helpers turned out to be load-bearing (the defect this pass fixed).

**What the merge required.** `origin/main` moved twice while this pass ran. The tree merged here already
carries its own fixes for the two structural reds an earlier merge surfaced: the print-preview gesture
wiring now lives in `src/components/printPreviewGestures.ts` (a component may touch the DOM, a feature
may not), and the HerdBoss run-state type lives in `herdBossRunState.ts`, which removes the
`herdBossImporter <-> herdBossTables` static cycle without moving the index step. This pass therefore
landed on that tree as-is and added only the knowledge base, its generator and its gate; `verify:layers`
and the modularity suite pass on the base without further changes.

**What was changed in this pass.** Added `KNOWLEDGE_BASE.md` and its nine source chapters; added
`scripts/knowledge-base.ts` with `knowledge:write` and `verify:knowledge-base`; wired the gate into
`verify:gates` and a `ci.yml` step; indexed the chapters in `docs/README.md`, the generator and gate in
`scripts/README.md`, and the knowledge base in `README.md`. The generated route table gained the
deep-link and module-status columns, and `vite.config.ts`'s dev HMR stub was fixed to inject CSS
(IMP-566). No dependency, schema or product UI was changed; the production bundle is byte-for-byte the
same shape (the fix is `apply: 'serve'`).

**Why the knowledge base was not put in `AGENTS.md`.** The always-loaded rule file is a gated budget
(37,128 B of 40,960 B) and its measurements are pinned by an existing invariant; a 322-byte pointer
broke that invariant, so the entry point is the root README, the docs index and the scripts index
instead. Detail belongs in `docs/`, which is exactly what the repository's own budget rule says.

**Not checked, stated plainly.** No pixel-level render (missing Chromium libraries, no root), no Android
APK build, no iOS/macOS or desktop launch, no physical device, no signed-in third-party calendar/cloud
flow (there is no account), no exhaustive click-through of every route, and no accessibility
audit beyond the repository's static target/reflow gates. Those remain the owner's device checks in
`src/domain/humanAttentionRegister.ts` and the pre-release sweep.

---

## 10 — The live repository and the dev repository

The same app lives in two repositories, and only one of them is the product. A merge here changes a
preview; it reaches a breeder only when Kim republishes the live site.

### PART 1 — FOR HUMANS

**Two repositories.** `AskKim/Pedigree` is the **live** repository: its GitHub Pages site,
`askkim.github.io/Pedigree`, serves the `release` branch there, and that branch is **behind on
purpose**. The repository you are working in is a **development copy** — check `git remote -v`;
it is `AskKim/A3-5` at this writing.

**The dev site is a preview, not the product.** Its Pages site (on the same Pages host, at the path
of this repository's name) is the preview agents and Kim use, including when a built-in preview
fails. Nobody outside the project is meant to use it.

**Who starts a deploy.** The live deploy is manual: Kim presses **Run workflow** in the live
repository. The dev deploy is automatic: when a landing reaches `main` here, the Merge Train asks
`deploy-pages.yml` to run once, on the tip `main` ended at.

**Do not fix the live site.** Agents have **no write rights** in `AskKim/Pedigree`. Do not open a pull
request there, push, dispatch a workflow, change a setting, or try to sync it. Its being behind is the
design, not drift to repair.

### PART 2 — FOR AI / DEVELOPERS

| Repository | Role | Pages | What starts a deploy |
| --- | --- | --- | --- |
| `AskKim/Pedigree` | Live product | Serves the `release` branch, behind on purpose | Kim, by hand (`workflow_dispatch`) |
| This copy | Development | A preview at this repository's Pages path | `scripts/merge-train.ts`, one dispatch per drain that moves `main` |

- **The split is a rule, not background.** [`LIVE_HOSTING_AND_TOPOLOGY.md`](docs/agent/rules/LIVE_HOSTING_AND_TOPOLOGY.md)
  is the binding text; this chapter is the explanation. `AGENTS.md` §1 carries the short form every
  agent must read before touching a deploy file.
- **One automatic publish path here.** `.github/workflows/deploy-pages.yml` has no `push` trigger, and
  `verify:pages-publication` fails a second publish path. The one dispatch is sent from the Merge
  Train after a drain, retried, and marked on the landing commit when it is refused.
- **The dev workflow refuses to run in the live repo.** Its file also sits in the live repo, so its
  first step runs `scripts/assert-dev-pages-repo.ts` and fails the run before any build when
  `github.repository` is `AskKim/Pedigree`, or when the repository variable `DEV_PAGES_REPO` does not
  name the current repo. A repo that cannot prove it is the dev preview fails; it never skips.
- **The live repository still carries an older automatic publish path.** Its `release` copy of
  `.github/workflows/deploy-pages.yml` runs on `push` to `main` and `release`, so a push there can
  publish without a press. That is **Kim's decision to fix**, it is outside this tree, and **no agent
  may touch it** — reading it is the only allowed action. The three copies, side by side with their
  triggers and URLs, are [what publishes what](docs/DEPLOY_WHAT_PUBLISHES_WHAT.md); a rule read from
  one copy does not describe the others.
- **No transfer path exists.** Neither workflow dispatches another repository, and the train names
  its own repository only (`GITHUB_REPOSITORY`), so nothing added here can start a deploy in the live
  repository.
