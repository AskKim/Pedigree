<div align="center">

# 🐇 The Free Pedigree Project

**A free, offline-first record book for livestock breeders.**  
Animals, pedigrees, breedings, chores, weights, and sales in one place — no account, no subscription, no internet required, and your records stay on your own device.

[![Live Web App](https://img.shields.io/badge/Live%20PWA-askkim.github.io%2FPedigree-2ea44f?style=flat-square&logo=googlechrome&logoColor=white)](https://askkim.github.io/Pedigree/)
[![Release](https://img.shields.io/github/v/release/AskKim/Pedigree?include_prereleases&style=flat-square&label=Latest%20Release&color=blue)](https://github.com/AskKim/Pedigree/releases)
[![GitHub Pages](https://github.com/AskKim/Pedigree/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/AskKim/Pedigree/actions/workflows/deploy-pages.yml)
[![CI](https://github.com/AskKim/Pedigree/actions/workflows/ci.yml/badge.svg)](https://github.com/AskKim/Pedigree/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPLv3-blue?style=flat-square)](./LICENSE)

[🌐 Open Live Web App](https://askkim.github.io/Pedigree/) · [📦 Download APK / Windows](https://github.com/AskKim/Pedigree/releases) · [📖 For Breeders](#-part-1--for-humans-plain-english-guide) · [🛠️ For Developers](#%EF%B8%8F-part-2--for-ai--developers) · [⚖️ License](#%EF%B8%8F-license)

</div>

---

The Free Pedigree Project is an open-source herd-management app for small breeders, homesteaders, and 4-H/FFA projects. It began with ARBA **New Zealand Red** rabbits and now covers **11 built-in species** plus your own custom species. Open [askkim.github.io/Pedigree](https://askkim.github.io/Pedigree/) in any browser, install it to a phone or tablet home screen, or grab an installer from [Releases](https://github.com/AskKim/Pedigree/releases).

| ✨ At a Glance | |
| :--- | :--- |
| 🌐 **Live Web App** | [askkim.github.io/Pedigree](https://askkim.github.io/Pedigree/) |
| 📱 **Runs On** | Any modern browser (PWA), **Android** (`.apk`), and **Windows** (`.exe`, `.msi`, portable `.zip`) via [Releases](https://github.com/AskKim/Pedigree/releases); `apple-wrapper/` and `ios-wrapper/` are native blueprints |
| 💸 **Cost & Accounts** | Free forever — no login, no tracking, no subscription |
| 💾 **Your Data** | Stored locally on your device, exportable anytime (`.sqlite`, `.json`, `.csv`, `.pdf`, `.htm`) |
| ⚖️ **License** | AGPL-3.0-or-later ([LICENSE](./LICENSE)) · Apache-2.0 distribution available ([LICENSE-APACHE](./LICENSE-APACHE)) |
| 📦 **Package** | `pedigree` |
| 🏠 **Permanent Home** | [`AskKim/Pedigree`](https://github.com/AskKim/Pedigree) — a copy running anywhere else is a development copy |

---

## 📖 PART 1 — FOR HUMANS (Plain-English Guide)

### What Is The Free Pedigree Project?
A digital pedigree book, breeding planner, and herd management system built for real-world breeders, homesteaders, and farmers who need reliable records **cage-side or in the barn** — with zero Wi-Fi or cellular reception.

### Why Breeders Use It
- 🔒 **100% Offline & Private:** Everything runs directly on your device. No logins, passwords, tracking cookies, or monthly fees. *(The optional paper-scan OCR engine is fetched once from this app's own origin and cached; nothing else ever needs a connection.)*
- 📤 **You Own All Your Data:** Export anytime to standard spreadsheets (`.csv`), printable `.pdf` certificates, `.htm` pedigrees, or full `.sqlite` / `.json` backup archives.
- 🚜 **Works Anywhere:** Built for remote barns, fairgrounds, and pastures.

### How Your Data Moves
1. **Saving Records:** Adding an animal, breeding date, or chore saves straight to your device's built-in local database.
2. **Backing Up:** Create a complete backup in 1 click and save it to a USB drive, email, or personal cloud folder.
3. **Sharing Between Breeders:** Export standard pedigree certificates and print 4"×2" thermal cage cards — each card carries a QR code that jumps straight to that animal's record. *(Phone-to-phone pedigree transfer by QR is planned for `v0.1.0-alpha.4`.)*
4. **Protected on the Device:** The Android app mirrors verified snapshots into its own private folder so records survive a WebView upgrade or browser storage eviction. In a plain browser tab, keep a backup too — browsers can clear site storage.

<details>
<summary>📁 <strong>Simple Folder Guide</strong> (click to expand)</summary>

- `src/` — Main app code (`components/` UI screens, `domain/` calculation & data engines, `engine/` content-agnostic engine, `features/` reusable modules, `app/` app wiring, `storage/` SQLite/OPFS adapters, `hooks/` state store, `utils/` UI utilities, `native/` device bridges).
- `android-wrapper/` — Thin native Android shell that packages the web app into an installable `.apk`.
- `desktop-wrapper/` — Tauri v2 desktop wrapper for Windows (`.exe`, `.msi`, portable `.zip`), macOS, and Linux.
- `apple-wrapper/` & `ios-wrapper/` — Native Swift blueprints and `WKWebView` SQLite contracts for iOS/macOS with permanent storage.
- `docs/` — User manuals, release/deployment guides, contracts, decision records, and architecture references. Start at [docs/README.md](./docs/README.md).
- `prompts/` & `scripts/` — Protected engineering prompts, preflight tooling, and automated verification gates (see [scripts/README.md](./scripts/README.md)).
- **Layer & Folder READMEs:** Start at [`src/README.md`](./src/README.md) — every layer and sub-folder (`app/`, `app/ports/`, `components/`, `domain/`, `domain/importers/`, `domain/exporters/`, `engine/`, `features/`, `hooks/`, `hooks/workspaceStore/`, `native/`, `storage/`, `utils/`) has its own.

</details>

---

## 🛠️ PART 2 — FOR AI / DEVELOPERS

### Critical Stack Rule: The Web App Stays React

> **Never rewrite the app in Kotlin or another framework.** `/android-wrapper/` adds Kotlin and Gradle files and makes this a hybrid repository, but the web app (`/src/`, `index.html`, `vite.config.ts`) must always stay **React + Vite + TypeScript**.
> - **The web app (`/src/`):** React 19 + Vite + TypeScript + Tailwind CSS, offline-first PWA.
> - **The Android wrapper (`/android-wrapper/`):** strictly a **thin native Kotlin WebView shell** (`WebViewAssetLoader` + IPC bridges) that packages and serves the built `dist/` bundle offline inside an APK. It is a container, not a second implementation.
> - **Why this is written down:** an AI Studio import once disliked how the app booted and recoded the UI in Kotlin. That failure mode is exactly what this rule prevents, including during bootability triage, GitHub imports, or emergency fixes. See [AGENTS.md](./AGENTS.md) and [android-wrapper/README.md](./android-wrapper/README.md).
> - **Naming note:** the folder once called `core` is now `src/engine/` (`@engine/*`). "Core" is not a layer or a product here, and the engine is the part that may become its own package someday.

### Three-Layer Modular Boundaries

| Layer | Alias & Path | Responsibility |
| :--- | :--- | :--- |
| **1. Engine** | `@engine/*` (`src/engine/`) | **Zero livestock or pedigree terms.** Pure cryptographic hashing, sanitization, QR encoding, P2P sync primitives, swappable `IStorageAdapter` implementations (`Memory`, `IndexedDb`, `Opfs`, `SqliteWasm`, `NativeBridge`), and universal `IPlatformBridge` contracts. |
| **2. Features** | `@features/*` (`src/features/`) | Decoupled, self-contained business engines (`csv-importer`, `csv-exporter`, `backup-vault`, `document-export`, `ics-calendar`, `ocr-parser`, `reminders`). **Cross-feature sibling imports are strictly prohibited** (`@features/A` cannot import `@features/B`). |
| **3. Domain & App** | `@domain/*` (`src/domain/`), `@app/*` (`src/app/`) | Multi-species terminology dictionaries, animal profile schemas, CSV mapping configs, and composition wiring binding engine and feature layers to The Free Pedigree Project. |

### Multi-Platform Storage Routing & Eviction Guardrails
- **Browsers:** `sql.js` (SQLite WASM) backed by `IndexedDbStorageAdapter` or `OpfsStorageAdapter`.
- **Android APK:** Origin-locked WebMessage IPC, SAF document creation, and 5-snapshot native vault rotation in `filesDir/pedigree-vault/`.
- **Apple WKWebView (iOS/macOS):** Browser storage (`IndexedDB`, `localStorage`) is purged after 7 days under WebKit Intelligent Tracking Prevention (ITP). Persistence **must** route through `NativeBridgeStorageAdapter` and `WKScriptMessageHandler` (`nativeStorage` / `pedigreeNative`) to app sandbox SQLite (`Application Support/`).
- **Desktop (Tauri):** Delegated through `DesktopBridgeAdapter` for native OS filesystem access and system print spooling.

### Key Capabilities
- **Zero Lock-In Local SQLite:** Standard relational SQLite locally on your hardware (`sql.js` WebAssembly + IndexedDB in browsers; native SQLite on Android/iOS/desktop) with zero accounts or cloud servers.
- **Multi-Species Barn Hub + Startup Pinning:** Biological gestation, weaning, rebreeding, and Master Task List rules across **11 built-in species** (**Rabbit, Goat, Sheep, Swine / Pig, Cattle, Guinea Pig, Chinchilla, Ferret, Alpaca, Dog, Cat**) or custom species.
- **Strict Per-Species Isolation:** Each species workspace scopes its Herd, Sire/Dam pickers, Breeding & COI Lab, Chores, Cages, Shows, and Pedigree Explorer to that species alone.
- **Automated Master Task List Cascading:** Logging a breeding automatically schedules downstream chores (e.g., Day 14 Palpation, Day 28 Place Nestbox, Day 31 Expected Kindling, Day 42 Weaning, and Rebreed readiness).
- **Recursive Pedigree & Wright COI Engine:** Interactive 3–8 generation pan/zoom Bezier pedigree trees with exact memoized coancestry COI, shared ancestor path decomposition, and linebreeding indicators (`2×`, `3×`).
- **Coat Color Genetics & Allele Inference:** Structured multi-species coat color loci (including the ARBA Rabbit `A, B, C, D, E, W, En, V, Du` set), hidden recessive allele inference, genetic conflict detection, and test-breeding Punnett predictions.
- **Open Portability & Multi-Device Sync:** 1-click exports to `.sqlite`, `.json` (v6 backups, with v3/v4/v5 import), `.csv`, print-ready `.htm` pedigrees, offline `.pdf` certificates, and 4"×2" thermal cage cards, plus deterministic UUID + ISO-8601 `updatedAt` multi-device merging.

### Local Development & Verification

```bash
npm ci          # deterministic install from the committed lockfile
npm run prepare # git hooks that keep rendered ledgers in step; run in every fresh clone
npm run dev     # dev server on http://localhost:3000

# Every gate: typecheck, tests, coverage floor, and all registry / layer / contract invariants
npm run verify

# Build-dependent gates (not part of npm run verify)
npm run build
npm run verify:chunks
```

A module switched to `hidden` leaves the release build but stays auditable (`npm run dev` and tests still include it; `npm run build:audit` builds it into `dist/` on purpose, and `verify:hidden-omission` checks nothing was omitted — never publish an audit build).

Individual gates and allowlists are listed in [scripts/README.md](./scripts/README.md). A Pages-subpath build additionally runs `npm run verify:site-identity -- --base="/<repo-name>/"`.

Start with [KNOWLEDGE_BASE.md](./KNOWLEDGE_BASE.md) (the generated whole-repository map), then see [ARCHITECTURE.md](./ARCHITECTURE.md), [ROADMAP.md](./ROADMAP.md), and `AskKim/buffy` `ARCHITECTURE_GUIDE.md`. [docs/README.md](./docs/README.md) indexes every document, including the store contract ([docs/contracts/store-contract.md](./docs/contracts/store-contract.md)) and decision records ([docs/decisions/](./docs/decisions/)).

<details>
<summary>⚙️ <strong>GitHub Actions Workflows (Quick Guide)</strong> (click to expand)</summary>

All automated checks, builds, website deployments, Android APKs, and Windows installers run in GitHub's **Actions** tab (no local setup needed). See [.github/WORKFLOWS_GUIDE.md](./.github/WORKFLOWS_GUIDE.md).

| Workflow | Trigger | Purpose |
| :--- | :--- | :--- |
| **CI** (`ci.yml`) | Push / PR | Unit tests, improvement checks, layer/engine/extraction gates, TypeScript checks, and production/Pages builds. |
| **Deploy to GitHub Pages** (`deploy-pages.yml`) | Manual (`workflow_dispatch`) | Builds and publishes with Bun after tests/layers/types pass. |
| **Build Android APK** (`build-android-apk.yml`) | Push/PR to `main` or manual | Verifies the PWA and packages downloadable Debug & Release `.apk` files. |
| **Build Windows Installer** (`build-windows-installer.yml`) | Manual | Builds Tauri v2 NSIS `.exe`, `.msi`, and portable `.zip`. |
| **Release PWA & Android Bundle** (`release.yml`) | Tag `v*.*.*` or manual | Verifies version sync and publishes PWA `.zip`, Android `.apk`s, and Windows installers + `.sha256` checksums to GitHub Releases. |
| **Repo Guardrails** (`guardrails.yml`) | Push / PR or manual | Validates workflow files and keeps `import/`, `export/`, `upload/`, `old/`, and `master_system_prompt.md` safe. |
| **Repository Operations** (`repo-ops.yml`) | Weekly / manual | Collects repo health, hygiene, and security-data digests into one report. |
| **Security & Dependency Audit** (`security-audit.yml`) | Weekly / dependency edits / manual | Checks for leaked secrets/keystores, enforces Android minimal-dependency rules, and runs `npm audit`. |
| **Preflight CI** (`preflight.yml`) | Push / PR or manual | Validates preflight manifest schema and runs the preflight context runner. |
| **Export Codebase to Markdown** (`export_repo_to_md.yml`) | Manual | Splits the repo into ≤ 100 KB Markdown parts and saves flat ZIPs under `export/`. |
| **Extract Android Wrapper** (`unzip.yml`) | Manual | Unpacks a root `.zip` into `android-wrapper/` and cleans up the archive. |

</details>

---

## ⚖️ License

This project is licensed under the **GNU Affero General Public License, version 3 or later (AGPL-3.0-or-later)** — see [LICENSE](./LICENSE). Every contribution is dual-licensed inbound (see [CONTRIBUTING.md](./CONTRIBUTING.md)), so the same code can also be distributed under the **Apache License 2.0** ([LICENSE-APACHE](./LICENSE-APACHE)) for official mobile builds on platforms with restrictive terms (such as the Apple App Store) and for integration with Apache-2.0 public-interest tooling. The copyright and AGPL-3.0-or-later statement live in [NOTICE](./NOTICE); contributor sign-off follows the [DCO](./DCO).

### Public Agencies and Research Collaborations
We actively welcome collaboration with public agricultural agencies, land-grant universities, and open research initiatives (including the USDA and related breeding programs). Because every contribution is dual-licensed inbound, this work can be distributed under **Apache-2.0** to integrate with Apache-licensed public-interest tools without a separate negotiation; contact the maintainer only for terms other than AGPL-3.0-or-later or Apache-2.0.
