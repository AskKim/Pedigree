# 10 Biggest Wins — The Free Pedigree Project

- **Created:** 2026-12-24
- **Source:** Curated from the 116 improvements in `export/brainstorm.md` (all outside `ADVERSARIAL_AUDIT.md`).
- **Selection bar:** Each pick has to pay off **twice**:
  1. **For The Keeper:** Clear everyday help on a small Android phone, with voice/swipe typing, tired eyes, and offline barn work.
  2. **For the Foundation:** A durable, robust, reusable, stable, extensible pattern underneath the app (`@engine/*` / `@features/*` / `@domain/*`) that makes future features smaller, safer, and cleaner.

---

## Summary Table

| Rank | #ID | Improvement | Now / Later | Primary Base Payoff |
| ---: | ---: | --- | --- | --- |
| 1 | **#1** | Text-Size Scale & High-Contrast "Barn Sunlight" Theme | **Now** | Shared typography & contrast design tokens |
| 2 | **#36** | Consistent 8-Second "Undo" Toast on Reversible Barn Edits | **Now** | One reusable reversible-action / Undo contract |
| 3 | **#8** | Saved Herd Views & Remembered Filters | **Now** | Reusable persisted view/query-spec pattern |
| 4 | **#98** | "Undo Last Import" Batch Rollback History | **Now** | Import batch provenance & safe rollback engine |
| 5 | **#52** | Custom Fields / Breeder Traits Per Species | **Now** | Schema-driven multi-species extensibility |
| 6 | **#40** | Backup Vault "Compare With Current Herd" Preview | **Now** | Reusable read-only snapshot diff utility |
| 7 | **#3** | Global Quick-Jump Finder (`/` or Single Tap) | **Now** | Content-agnostic cross-module search index |
| 8 | **#6** | Bench Mode Session Upgrades | **Now** | Durable per-species draft/session persistence |
| 9 | **#44** | "Clean Up My Herd" Guided Data-Health Wizard | **Now** | Reusable check-rule → inline-fixer pipeline |
| 10 | **#10** | Single-Animal Offline Transfer Packet (Phone-to-Phone Sale Handoff) | **Later** | Versioned portable record envelope format |

---

### 1. #1 — Text-Size Scale & High-Contrast "Barn Sunlight" Theme *(Now)*
- **Keeper Payoff:** Fixes `10px–11px` micro-labels across `Bench`, `PrimaryNav`, and `MobileBottomNav`, making the whole app immediately readable outdoors, on small phones, and with weak eyesight.
- **Durable Base Payoff:** Moves sizing and contrast rules into one saved root-variable token layer (`themePalette.ts` / `index.css`) so every screen you build or unhide inherits accessible scale and contrast automatically instead of needing one-off fixes.
- **Reuses Across:** Every current and future screen, modal, print card, and hidden module once turned on.

### 2. #36 — Consistent 8-Second "Undo" Toast on Reversible Barn Edits *(Now)*
- **Keeper Payoff:** Makes one-thumb, gloved, or hurried phone use dramatically more forgiving — an accidental archive, cage move, status flip, or Bench save is one tap away from reverting.
- **Durable Base Payoff:** Extracts the existing `TasksScreen` Undo idea into one tiny, reusable Undo/action-toast contract instead of duplicating ad-hoc confirmations inside individual screens.
- **Reuses Across:** `Tasks`, `Herd`, `Bench`, `Dashboard`, and later `Facility`, `Shows`, `CRM`, and `Feed`.

### 3. #8 — Saved Herd Views & Remembered Filters *(Now)*
- **Keeper Payoff:** Stops keepers from re-tapping the same status, category, sort, and tag filters every single time they open the Herd list on a phone.
- **Durable Base Payoff:** Introduces one clean, versioned, per-species persisted view/filter specification pattern (`save / load / reset / migrate`) rather than scattering disconnected `useState` filters across lists.
- **Reuses Across:** `Herd`, `Tasks`, `Bench`, and later `Shows`, `E-Legs`, `CRM`, `Journal`, and `Feed`.

### 4. #98 — "Undo Last Import" Batch Rollback History *(Now)*
- **Keeper Payoff:** Removes the #1 fear novices have when bringing in old spreadsheets: *"What if I mess up my whole herd?"* One tap in the Import Receipt safely rolls back the bad batch.
- **Durable Base Payoff:** Stamps imported records with a lightweight `importBatchId` provenance key — building auditability and safe transactional reversal directly into the data layer.
- **Reuses Across:** CSV importer today, and later `HerdBoss`, `Evans XML`, OCR pedigree drafts, and buyer transfer packets (`#10`).

### 5. #52 — Custom Fields / Breeder Traits Per Species *(Now)*
- **Keeper Payoff:** Lets goat, sheep, cavy, poultry, dog, and specialty rabbit breeders track what actually matters to them (horn status, fleece micron, temperament, leg band color) without turning default forms into clutter.
- **Durable Base Payoff:** Proves the app can stay genuinely multi-species via a clean, user-defined metadata schema instead of hardcoding species-specific columns into core record types.
- **Reuses Across:** Animal editor, Herd cards/search, CSV import/export, print cards, and future species packs.

### 6. #40 — Backup Vault "Compare With Current Herd" Preview *(Now)*
- **Keeper Payoff:** Replaces blind guesswork before restoring a backup with a calm plain-English diff (*"Backup is 2 days older · +3 animals added, −1 removed"*). Pairs naturally with **#41** (*Monthly Backup Drill*).
- **Durable Base Payoff:** Creates one pure, read-only snapshot-comparison helper that inspects backups safely in memory without touching live storage — raising trust in every persistence tier (`OPFS`, `IndexedDB`, downloaded files).
- **Reuses Across:** `UnifiedBackupVaultPanel`, `ColdStoreModal` peeks (`#59`), and future P2P/cloud folder sync previews.

### 7. #3 — Global Quick-Jump Finder (`/` or Single Tap) *(Now)*
- **Keeper Payoff:** Lets a keeper jump straight to `"4B"`, `"Hutch R-06"`, or an open chore from anywhere in one tap or keystroke — eliminating constant menu hopping on small screens.
- **Durable Base Payoff:** Establishes one content-agnostic search-provider registry where `@app/*` composes active modules cleanly — so hidden modules contribute zero bytes when off and plug right in when turned on.
- **Reuses Across:** Active `Herd`, `Tasks`, `Breeding`, `Memo`, `Settings`, and later `Cages`, `Shows`, `CRM`, `Feed`, and `Journal`.

### 8. #6 — Bench Mode Session Upgrades *(Now)*
- **Keeper Payoff:** Keeps green session checkmarks alive even if Android kills the browser tab mid-walk, shows instant weight deltas, and lets keepers repeat the last routine entry down a row.
- **Durable Base Payoff:** Establishes a resilient per-species **in-progress session state** pattern (saved cleanly outside destructive herd writes), reducing lost work and flaky mobile behavior on low-memory phones.
- **Reuses Across:** `BenchScreen`, batch weigh-ins (`#72`), litter weaning drafts (`#29`), and show-table check-in (`#53`).

### 9. #44 — "Clean Up My Herd" Guided Data-Health Wizard *(Now)*
- **Keeper Payoff:** Turns vague record warnings into a calm 5-minute tidy flow with inline fixes right inside the card — zero hunting through 40 animal profiles one by one.
- **Durable Base Payoff:** Turns the existing pure `dataHealthCheck.ts` rules into a reusable **diagnostic rule → quick-fix action** pipeline that stays decoupled from any single screen.
- **Reuses Across:** Data Diagnostics today, import receipts (`#97`/`#98`), pre-show entry checks (`#106`), and later `Reports`.

### 10. #10 — Single-Animal Offline Transfer Packet (Phone-to-Phone Sale Handoff) *(Later)*
- **Keeper Payoff:** Delivers true show-day magic with zero internet, zero cloud, and zero accounts: hand a buyer a complete, importable 3–4 generation pedigree, disclosures, and photo in one tap.
- **Durable Base Payoff:** Forces a clean, **versioned, self-contained, validated portable record envelope** (`.pedigree-transfer.json`, with optional photo-free QR path) that respects strict schema safety and offline portability.
- **Reuses Across:** Single-animal sales, bloodline subset exports (`#60`), Cold Store archives (`#59`), and future P2P sync.

---

## Suggested Build Order (First 3 Moves)

If starting small and momentum-first:

1. **#1 — Text-Size Scale & Barn Sunlight Theme** (immediate daily relief for weak eyes + sets clean CSS/theme tokens first)
2. **#36 — Reusable 8-Second Undo Toast** (tiny forgiving safety net before adding bigger editing flows)
3. **#8 — Saved Herd Views & Remembered Filters** (big daily speedup + clean persisted-view pattern)
