# Brainstormed Improvements — Sorted by Complexity & Tokens Needed

- **Updated:** 2026-12-24
- **Source:** All **106** original entries copied verbatim from `export/brainstorm.md` (original `#` IDs preserved), plus **5 Muse additions (#117–#121, 2026-12-25)** tiered below.
- **How to read:** Tiers estimate engineering complexity and typical agent token/slice cost — useful for picking small safe wins or sizing work orders.

## Tier Summary

| Tier | Count | Typical Scope |
| --- | ---: | --- |
| Tier 1 — Quick Wins (Low Complexity · Low Tokens) | 11 | Usually 1 small edit/slice · 1 short chat turn · minimal risk |
| Tier 2 — Moderate (Medium Complexity · Medium Tokens) | 49 | Usually 1 focused work order · touches 1–2 screens + small helper/state |
| Tier 3 — Substantial (High Complexity · High Tokens) | 43 | Usually 2–3 slices · multi-component UI, cross-screen data joins, print/PDF builders, or visual engines |
| Tier 4 — Architectural / XL (Very High Complexity · Very High Tokens) | 8 | Multi-work-order · cross-layer contracts, new protocols/camera APIs, schema extensions, or rollback/undo infrastructure |
| **Total** | **111** | |

---

## Tier 1 — Quick Wins (Low Complexity · Low Tokens) (11)
*Usually 1 small edit/slice · 1 short chat turn · minimal risk*

### 81. Smart "Litter Name Theme" Generator
- **Complexity note:** Small optional prefix/theme list inside LitterOutcomeModal.
- **Where:** `src/components/breeding/LitterOutcomeModal.tsx`
- **Idea:** Add a tiny optional **Theme Prefix / Letter** helper per litter (e.g., *"Herbs"*, *"A-Litter"*, *"Mountains"*, or custom words) so kits get memorable, consistent barn names during weaning/registration without stalling on blank inputs.
- **Why:** Fun, lightweight quality-of-life touch breeders actually use on every litter.

### 85. "Reduced Motion" & "Calm Interface" Accessibility Toggle
- **Complexity note:** Root reduced-motion/focus CSS toggle in AppearanceSection.
- **Where:** `src/components/settings-sync/AppearanceSection.tsx`, `src/index.css`
- **Idea:** Add an explicit **Reduce Animations / Extra Focus Rings** switch inside Appearance (honoring OS `prefers-reduced-motion` by default, plus letting keepers force it on) and slightly thicken active focus/selection borders.
- **Why:** Makes the app steadier and easier to track for users with vestibular sensitivity or low vision.

### 95. "Quiet Hours / Morning Digest" Option for Local Task Reminders
- **Complexity note:** Reminder time & quiet-hours preference inputs in CalendarSection.
- **Where:** `src/components/settings-sync/CalendarSection.tsx`
- **Idea:** Let keepers pick a single preferred daily reminder time (e.g., `7:00 AM`) and **Quiet Hours** window (e.g., `9:00 PM – 6:30 AM`) so local task notifications bundle cleanly into one morning checklist instead of pinging sporadically all day.
- **Why:** Respects real farm schedules and reduces notification fatigue on Android phones.

### 96. One-Tap "Glossary / Plain-English Explain" Popover on Genetics & COI Terms
- **Complexity note:** Static plain-English popover dictionary on badge taps.
- **Where:** `src/components/ColoredGenotypeDisplay.tsx`, `src/components/pedigree/PedigreeControlsPanel.tsx`
- **Idea:** Make compact technical badges (`COI`, `Locus`, `Allele`, `Linebreeding`, `Outcross`, `BCS`, `ADG`, `Dress-Out %`) optionally tappable to open a 2-sentence plain-English explanation with a quick farm example — zero internet required.
- **Why:** Lowers the learning curve for new breeders and 4-H youth without forcing veteran breeders to read clutter.

### 102. Custom Dashboard "Hide / Pin Quiet Cards" Presets
- **Complexity note:** 3 preset layout masks reusing existing dashboard block visibility.
- **Where:** `src/components/SpeciesDashboardScreen.tsx`
- **Idea:** Offer 3 one-tap **Dashboard Layouts** (`Daily Chores`, `Show Season`, `Minimal`) alongside existing block ordering so keepers can hide noisy cards without manually rearranging every block.
- **Why:** Keeps small phone screens calm and focused on the season's real work.

### 103. "Quick-Action Thumb Bar" on the Species Dashboard
- **Complexity note:** Configurable 4-button shortcut row at top of SpeciesDashboardScreen.
- **Where:** `src/components/SpeciesDashboardScreen.tsx`
- **Idea:** Add a customizable 4-button thumb strip at the top of the species hub (e.g., `Bench`, `Add Animal`, `Add Task`, `Snap Photo`) so the most common daily taps stay right under the thumb with zero scrolling.
- **Why:** Speeds up one-handed phone use during quick morning and evening barn checks.

### 104. "Missing Photo" Herd Filter & Weekend Photo-Session Queue
- **Complexity note:** Filter chip for missing/stale animal photos in useHerdFilterState.
- **Where:** `src/components/herd/useHerdFilterState.ts`, `src/components/HerdScreen.tsx`
- **Idea:** Add a **No Photo Yet** filter chip (plus an optional `Old Photo > 6 mos` hint) so keepers can pull up a clean queue of animals needing fresh pictures during a weekend photo session.
- **Why:** Keeps herd photos, sale cards, and show catalogs current without hunting card by card.

### 107. Pedigree "Visual Completeness Progress Ring" on Herd Cards
- **Complexity note:** Small completeness count/ring derived from existing pedigree links.
- **Where:** `src/components/herd/HerdListCard.tsx`
- **Idea:** Add a quiet, optional `3G: 14/14` marker or tiny progress ring on Herd cards (when pedigree terms are enabled) so incomplete trees stand out at a glance in the list view.
- **Why:** Helps keepers prioritize missing ancestor data without opening every profile.

### 113. "Breeding Rest-Day" Soft Traffic-Light Indicator
- **Complexity note:** Configurable rest-window days + soft green/amber badge in dam picker.
- **Where:** `src/components/breeding/PairingLoggerSection.tsx`, `src/components/herd/HerdListCard.tsx`
- **Idea:** Add a configurable per-species minimum rest window (`14 / 21 / 30 days`) after kindling/weaning and display a gentle green/amber badge in the dam picker so rested females are obvious right away.
- **Why:** Protects dam health and makes picking the next pairing safer without checking calendars first.

### 114. Offline "Backup to USB / SD Card" Step-by-Step Helper Card
- **Complexity note:** Static 3-2-1 backup guide card displaying existing last-backup dates.
- **Where:** `src/components/UnifiedBackupVaultPanel.tsx`, `src/components/ImportExportHubScreen.tsx`
- **Idea:** Add a plain-English **3-2-1 Safety Check** card showing the last backup date for each tier (in-browser vault, downloaded file, external copy) with simple, novice-friendly steps for copying to a USB stick or phone SD card.
- **Why:** Protects non-technical keepers against lost phones or cleared browser data.

### 115. Optional "Custom Water-Bottle / Feeder Check" Seasonal Checklist
- **Complexity note:** 4 static seasonal chore packs inserting tasks in one tap.
- **Where:** `src/components/FacilityPenBoard.tsx`, `src/components/TasksScreen.tsx`
- **Idea:** Bundle 1-tap seasonal barn-prep task packs (**Winter Freeze Prep**, **Summer Heat Prep**, **Show Season Kickoff**, **Spring Sanitize**) that queue practical maintenance chores in one tap.
- **Why:** Keeps seasonal maintenance from slipping through the cracks when weather shifts fast.

---

## Tier 2 — Moderate (Medium Complexity · Medium Tokens) (49)
*Usually 1 focused work order · touches 1–2 screens + small helper/state*

### 8. Saved Herd Views & Remembered Filters
- **Complexity note:** Persist active filter state per species + save/load named view presets.
- **Where:** `src/components/herd/useHerdFilterState.ts` (resets to `INITIAL` every time)
- **Idea:** Remember the last active filter/sort per species and let keepers save 1-tap named filter views (e.g., `"Junior Does for Sale"`, `"Active Withdrawal"`, `"Needs Fix"`, `"Show String"`).
- **Why:** Eliminates repeatedly re-applying the same status, category, carrier, and sort selections on every visit.

### 9. "Save & Add Another" / Duplicate Littermate Flow
- **Complexity note:** Clone-littermate action preserving shared fields in two editor modals.
- **Where:** `src/components/AnimalEditorModal.tsx`, `src/components/bench/BenchQuickAddModal.tsx`
- **Idea:** Add a **Save & Clone Littermate** button that keeps breed, variety, DOB, sire/dam, cage, and source breeder filled in while clearing only name, tattoo/ear #, and sex.
- **Why:** Adding a litter of 6–10 kits or a multi-animal purchase from the same breeder is currently tedious one-by-one re-typing.

### 12. Dam / Doe Season Scorecard & Rest-Window Summary
- **Complexity note:** Aggregated production stats card on animal profile from existing litters.
- **Where:** `src/components/herd/AnimalProfileView.tsx`, `src/components/breeding/`
- **Idea:** Add a compact production summary card on breeding-female (and optionally sire) profiles showing litters count, born vs. weaned totals, survival %, average weaning weight, best litter, days since last kindling, and suggested rest window.
- **Why:** Surfaces selection decisions directly from litter and weight records breeders are already logging, without digging across multiple screens.

### 14. Recurring Barn Chore Templates
- **Complexity note:** Add repeat-interval fields + next-due creation when ticking tasks.
- **Where:** `src/components/TasksScreen.tsx`, `src/components/speciesDashboard/NewTaskForm.tsx`
- **Idea:** Extend recurring scheduling beyond cage maintenance (`facilityBoard.ts`) to everyday chores (e.g., *repeat every 14 / 30 / 90 days*): nail trims, water bottle sanitizing, nestbox inspections, scale calibration, or weigh-ins. When ticked off, it automatically queues the next due date.
- **Why:** Cuts repetitive manual task creation for routine herd upkeep.

### 16. Show-Day Packing Checklist & Truck-Load Card
- **Complexity note:** Checkable per-show packing list seeded from enteredAnimalIds.
- **Where:** `src/components/ShowsScreen.tsx`
- **Idea:** Add a reusable per-show **Packing & Travel Checklist** pre-filled from the show's `enteredAnimalIds` (carriers, feed/water gear, grooming kit, tattoo check, entry confirmation, remark cards, and active withdrawal status) with large tap-to-tick boxes.
- **Why:** Handy for 5 AM show mornings offline so nothing critical gets left behind in the barn.

### 17. One-Tap Buyer Message Templates (`Copy` / `SMS` / `Email`)
- **Complexity note:** Editable message templates wired to mailto:/sms:/copy in CRM.
- **Where:** `src/components/ClientCrmScreen.tsx`, `src/components/client-crm/`
- **Idea:** Add editable offline message templates for **Waitlist Match Found**, **Deposit Received**, **Pickup Ready**, and **Post-Sale Check-In** that auto-fill buyer name, animal name/tattoo, balance due, and pickup date (`sms:` / `mailto:` / Copy).
- **Why:** Reuses the same `mailto:` pattern already in `showDocuments.ts` and `breederShowcase.ts`, saving repetitive typing on a phone.

### 25. Wool / Fiber Harvest Leaderboard & Shear-Due Countdown
- **Complexity note:** Cross-herd fiber yield summary + shear-due countdown badge.
- **Where:** `src/components/WoolHarvestPanel.tsx`
- **Idea:** Add a herd-wide **Fiber Yield Ranking** (comparing 90-day equivalent grams, prime-to-grade ratio, and IAGARB scores across animals) plus a **"Shear Due Soon"** badge computed from each animal's last harvest date and target interval.
- **Why:** Harvest data currently only shows inside one animal at a time, making flock/herd fiber comparisons tedious.

### 27. Favorite Trips & "Log Mileage for This Show"
- **Complexity note:** Saved trip presets + 1-tap jump from Shows to MileageTaxPanel.
- **Where:** `src/components/MileageTaxPanel.tsx`, `src/components/ShowsScreen.tsx`
- **Idea:** Save repeating **Favorite Trips** (feed mill, vet, fairgrounds, show hall) with pre-filled origin, destination, round-trip miles, and vehicle — and offer a 1-tap **"Log Mileage"** shortcut right on a show entry.
- **Why:** Eliminates retyping identical trip details after every routine errand or show weekend.

### 31. Legs & Grand Champion Progress Tracker
- **Complexity note:** Read-only GC/leg summary strip in Shows linking to ELegsScreen.
- **Where:** `src/components/ShowsScreen.tsx`, `src/components/ELegsScreen.tsx`
- **Idea:** Add a compact **GC & Leg Tracker** summary inside Shows linking straight to the existing `ELegsScreen.tsx` (grouping animals at `1/3`, `2/3`, and `3/3` legs and flagging senior/weight eligibility), plus year-to-date club/sanction counts.
- **Why:** Helps exhibitors pick which animals to enter at the next show without switching screens or opening profiles one by one. *(Note: `ELegsScreen.tsx` already tracks per-animal legs and certificate attachments; see also #58 and #61.)*

### 32. Saved Medication & Treatment Presets
- **Complexity note:** Reusable medication preset CRUD + 1-tap fill in care/Bench forms.
- **Where:** `src/components/herd/HerdCareJournal.tsx`, `src/components/BenchScreen.tsx`
- **Idea:** Let keepers save reusable treatment presets (medication name, dose-per-weight guide, route, and withdrawal days) so routine preventative care auto-fills every field in one tap.
- **Why:** Faster during barn rounds and reduces typos in drug names or withdrawal countdowns.

### 34. Pedigree Gap Finder ("Biggest-Payoff Missing Ancestors")
- **Complexity note:** Rank animals by missing 3-gen ancestor slots with quick links.
- **Where:** `src/components/pedigree/PedigreeControlsPanel.tsx`, `src/components/ReportsScreen.tsx`
- **Idea:** Surface a ranked list of animals closest to a full 3-gen pedigree (e.g., *13/14 known — missing only Dam's Maternal Granddam*), grouped by breeder or bloodline.
- **Why:** Shows keepers the exact 1–2 missing paper pedigrees to ask for first to unlock the most complete records.

### 35. Judge's Notebook Fee Tracker & Unpaid-Contract Filter
- **Complexity note:** Unpaid filter chip, yearly fee summary, and mileage link in Judge Notebook.
- **Where:** `src/components/JudgeNotebookScreen.tsx`, `src/components/judge/`
- **Idea:** Add a **Pending Contract / Unpaid Fee** filter chip, a yearly **Judging Income vs. Travel Expense** summary bar, and a 1-tap **"Add Trip to Mileage Log"** link from any show assignment.
- **Why:** Ties show bookings, contracts, and travel expenses together in one place for traveling judges.

### 37. 4-H / FFA "Yearbook & Fair Packet" Completion Checklist
- **Complexity note:** Readiness checklist scoring existing 4-H/FFA project fields.
- **Where:** `src/components/economics/ProjectsTab.tsx`
- **Idea:** Add a **Project Readiness Checklist** inside each 4-H/FFA project book (feed logs entered, weigh-ins logged, show photos attached, breeding/sale records linked, final report printed) with a progress count for kids and parents preparing fair binders.
- **Why:** Turns the project book from a raw log into a stress-free fair-deadline tracker.

### 41. Monthly "Backup Drill" One-Tap Verification Prompt
- **Complexity note:** In-memory test-open of newest backup + verified timestamp stamp.
- **Where:** `src/components/UnifiedBackupVaultPanel.tsx`, `src/components/SpeciesDashboardScreen.tsx`
- **Idea:** Add an optional calm **"Test My Latest Backup"** check that opens the newest saved backup in memory, counts readable records + photos, and stamps *"Verified OK on `<date>`"* without replacing live data.
- **Why:** Gives non-technical keepers real peace of mind that their safety net actually works.

### 43. Cage-Card Photo Silhouettes & Printable Divider Tabs
- **Complexity note:** Binder divider print sheet + monochrome ink-saver CSS mode.
- **Where:** `src/components/PrintPreviewModal.tsx`, `src/components/herd/HerdBatchPrintPreview.tsx`
- **Idea:** Add printable **Binder Divider Tabs** (by breed, sex, or row/section) and an optional **High-Ink-Saver / Thermal Monochrome** print toggle that strips tinted backgrounds automatically for cheap black-and-white home printers.
- **Why:** Saves toner/ink and keeps physical barn binders organized alongside digital ones.

### 48. Multi-Animal "Litter Growth Race" Mini Card
- **Complexity note:** Button linking a breeding row straight into Growth Lab filtered to that litter.
- **Where:** `src/components/GrowthAndSurvivalLab.tsx`, `src/components/breeding/BreedingLedgerSection.tsx`
- **Idea:** Add a 1-tap **"Compare This Litter"** button directly on any breeding/litter row that opens the Growth Lab pre-loaded with just that litter's kits — showing fastest gainer, runt, and spread at 4 / 6 / 8 weeks.
- **Why:** Makes keeper selection decisions instant when choosing which junior to hold back.

### 49. Printable "Barn Poster" — Withdrawal Hold Board
- **Complexity note:** Large-print printable Withdrawal Hold poster from active meds.
- **Where:** `src/components/ReportsScreen.tsx`, `src/components/speciesDashboard/`
- **Idea:** Generate a large-print **Active Withdrawal Hold Sheet** (extra-large font, animal name, cage, medication, **CLEAR ON** date in bold) designed to tape right onto the feed-room wall or fridge.
- **Why:** Gives everyone helping in the barn an unmistakable, zero-screen safety check before processing or selling.

### 51. Optional Photo Watermark Stamp on Shared Pedigree / Sale Cards
- **Complexity note:** Canvas/CSS watermark toggle on exported cards leaving originals intact.
- **Where:** `src/components/PrintPreviewModal.tsx`, `src/domain/breederShowcase.ts`
- **Idea:** Add a toggle to stamp the farm name / year subtly across exported sale cards and shareable pedigree photos (leaving the original stored photo untouched).
- **Why:** Protects breeders' photography from being copied and reposted on social media without credit.

### 53. Show-Table "Check-In Mode" (Ultra-Big Portrait View)
- **Complexity note:** Big-font portrait check-in view for entered show animals.
- **Where:** `src/components/ShowsScreen.tsx`
- **Idea:** Add a **Show-Table Mode** toggle for entered animals that renders one giant-font card per animal (`Ear #`, `Class`, `Variety`, `Sex`, `Weight`, and quick `1st / 2nd / BOB / Leg` tap buttons) so exhibitors can read and log placements standing in a crowded showroom aisle.
- **Why:** Built specifically for one-handed phone use in loud, dimly lit fairgrounds.

### 56. Quiet "End-of-Day Barn Check" Summary Sheet
- **Complexity note:** End-of-day summary modal aggregating today's logged edits and tasks.
- **Where:** `src/components/SpeciesDashboardScreen.tsx`, `src/components/TasksScreen.tsx`
- **Idea:** Add an optional 1-tap **"Today's Barn Wrap-Up"** card showing what got logged today (weights recorded, chores ticked, breedings/births added, meds given), what slipped to tomorrow, and one button to save a quick manual backup if major edits happened.
- **Why:** Gives breeders a calm, reassuring closing ritual at night before locking up the barn.

### 66. Breed-Standard Senior Weight Range Checker
- **Complexity note:** Editable breed weight bounds + Over/Under/In Range indicator.
- **Where:** `src/domain/arbaBreeds.ts`, `src/components/herd/AnimalProfileView.tsx`, `src/components/ShowsScreen.tsx`
- **Idea:** Compare an animal's latest weight against optional user-editable breed min/max weight bounds (e.g., *"Junior min / Senior ideal / Senior max"*) and show a subtle **"Overweight / Underweight / In Range"** note before entering a show.
- **Why:** Catches DQ-level weight misses in the barn weeks before paying show entry fees.

### 67. Smart "Breeder / Source Directory" Auto-Built From Pedigrees
- **Complexity note:** Grouped read-only breeder directory aggregated from pedigree source names.
- **Where:** `src/components/ClientCrmScreen.tsx`, `src/components/ReportsScreen.tsx`
- **Idea:** Aggregate every breeder/farm name appearing across purchased animals and pedigrees into a quick **Source Breeders** view showing which animals came from each barn, average health/show outcomes from that line, and optional contact details.
- **Why:** Helps breeders remember which outside lines clicked with their herd over the years.

### 68. Optional "Memorial / Retired Hall of Fame" Shelf
- **Complexity note:** Memorial/Hall of Fame profile view + keepsake print layout.
- **Where:** `src/components/herd/AnimalProfileView.tsx`, `src/components/ReportsScreen.tsx`
- **Idea:** Give deceased or retired foundation stock a gentle **Hall of Fame / Memorial** view showing their best photo, lifespan, total offspring & GC descendants produced, and career show honors in a printable keepsake card.
- **Why:** Breeders deeply value honoring foundational animals that built their herd over years.

### 70. "Barn Chore Buddy" — Print Separate Lists by Person or Building
- **Complexity note:** Optional zone/assignee tag on tasks/cages + filtered print sheets.
- **Where:** `src/components/TasksScreen.tsx`, `src/components/FacilityPenBoard.tsx`
- **Idea:** Let tasks and cages carry a short optional **Zone / Assignee** tag (e.g., *South Barn*, *Quarantine Shed*, *Kids*, *Helper*) and print filtered chore tick sheets per zone or person.
- **Why:** Makes splitting daily chores across family members or farmhands effortless.

### 71. Quick "Add Photo Straight to Animal" Shortcut on Mobile Home/Hub
- **Complexity note:** Quick camera launcher assigning captured photo to recent/picked animal.
- **Where:** `src/components/SpeciesDashboardScreen.tsx`, `src/components/AnimalPhotoGallery.tsx`
- **Idea:** Add a 1-tap **"Snap Animal Photo"** button that opens the camera immediately, then asks which animal (defaulting to the most recently viewed or Bench-active animal) to attach it to.
- **Why:** Captures great posing shots on the fly before the animal hops away — zero menu digging first.

### 73. Automatic "Missing Pedigree" Flag When Importing New Stock
- **Complexity note:** Pending-pedigree boolean/date field + reminder list filter.
- **Where:** `src/components/ImportExportHubScreen.tsx`, `src/components/AnimalEditorModal.tsx`
- **Idea:** Add a lightweight toggle **"Waiting on Paper Pedigree"** (with optional *"Requested from breeder on `<date>`"*) that quietly surfaces a reminder list until the pedigree is scanned or entered.
- **Why:** Prevents losing track of promised pedigrees after shows or auctions.

### 75. One-Tap "Compare Two Animals Side-by-Side" Card
- **Complexity note:** Two-column comparison modal when exactly 2 animals are ticked.
- **Where:** `src/components/herd/HerdBulkActionBar.tsx` (when exactly 2 animals are ticked)
- **Idea:** Show a clean **"Compare 2"** button comparing photo, age, weight, ADG, show legs/honors, coat/variety, genotype/carriers, COI, and litter/production stats side by side in two columns.
- **Why:** The #1 decision at weaning and show entry is *"Should I keep Kit A or Kit B?"* — a 2-column compare answers it in seconds.

### 78. One-Tap "Carrier Test Needed" Action List
- **Complexity note:** Filtered carrier-test priority list sorted by offspring count.
- **Where:** `src/components/GeneticsScreen.tsx`
- **Idea:** Add a focused **Test Candidates** filter showing active breeding stock with `suspected` lineage-carrier status (no DNA/test-mating proof logged yet), sorted by how many offspring they have so keepers test the highest-impact animals first.
- **Why:** Turns raw carrier tables into a practical testing budget and breeding priority list.

### 79. Printable "Gantt Wall Schedule" (2-Week & 30-Day Barn Sheet)
- **Complexity note:** Print stylesheet/HTML export converting SchedulerGantt bars to paper.
- **Where:** `src/components/SchedulerGantt.tsx`
- **Idea:** Add a 1-tap **Print Timeline** button that converts the active Gantt view into a clean black-and-white horizontal bar calendar you can pin inside the barn for helpers who don't use the app.
- **Why:** Bridges the interactive screen with paper-first barn routines.

### 80. Quick "Pair-Lock / Hold" Status for Upcoming Shows
- **Complexity note:** Show-hold date flag on animals surfaced as warning in Pairing Logger.
- **Where:** `src/components/ShowsScreen.tsx`, `src/components/breeding/PairingLoggerSection.tsx`
- **Idea:** Let keepers mark a doe/female or buck as **"On Show Hold"** until a show date — displaying a gentle reminder in Pairing Logger (*"Entered in Spring Classic on 04/12 — avoid breeding until after"*) so nobody accidentally ruins a show coat or weight class.
- **Why:** Prevents costly scheduling conflicts between show conditioning and breeding plans.

### 84. Mobile "Swipe Between Animals" in Herd Profile View
- **Complexity note:** Prev/next arrows + swipe navigation respecting active Herd sort/filter.
- **Where:** `src/components/herd/AnimalProfileView.tsx`
- **Idea:** Add subtle **Prev / Next Animal** arrows (plus optional horizontal swipe respecting the currently active Herd filter/sort) so keepers can flip straight from cage 1's full profile to cage 2 without bouncing back to the Herd list every time.
- **Why:** Eliminates dozens of back-and-forth list scrolls when checking full records on a phone.

### 87. Quick "Health Watch" Follow-Up Pin (Daily Observation Log)
- **Complexity note:** Short-term watch flag (3/7 days) with pinned Dashboard check card.
- **Where:** `src/components/herd/AnimalProfileView.tsx`, `src/components/SpeciesDashboardScreen.tsx`
- **Idea:** Let keepers flag any animal as **"Watch Closely"** for `3 / 7 days` with a short reason (e.g., *"Soft stool"*, *"Low appetite"*, *"Slight sneeze"*), pinning a compact card on the Dashboard with 1-tap `Better / Still Watching / Log Care` buttons.
- **Why:** Keeps subtle health concerns front and center during morning checks without cluttering the formal task list.

### 88. Automatic "Duplicate Check Before Adding" Inline Hint
- **Complexity note:** Fuzzy name/tattoo duplicate check inline inside add modals.
- **Where:** `src/components/AnimalEditorModal.tsx`, `src/components/bench/BenchQuickAddModal.tsx`
- **Idea:** While typing a **name** or **tattoo/ear #** for a new animal, quietly show a small non-blocking hint if a very similar existing record (active or archived) already exists — with a 1-tap **"Open existing"** link (e.g., catching *"Stormy"* vs. *"Stormie"* or a typo'd ear tag).
- **Why:** Stops accidental duplicate animal profiles before they split breeding history and pedigree links.

### 89. Optional "Privacy Blur" Mode for Screenshots & Screen Shares
- **Complexity note:** Global privacy-blur CSS/mask toggle hiding PII and dollar fields.
- **Where:** `src/components/SettingsAndSyncScreen.tsx`, `src/components/ClientCrmScreen.tsx`, `src/components/EconomicsLedgerScreen.tsx`
- **Idea:** Add a quick toggle that masks **buyer names, emails, phones, street addresses, and dollar prices** on screen (replaced with `••••`) while leaving animal names, pedigrees, and genetics visible.
- **Why:** Lets breeders safely take screenshots or show their pedigree screen at clubs/shows without exposing personal or customer info.

### 91. "Expected Kindling / Births This Month" Nestbox Planner Strip
- **Complexity note:** Monthly kindling count vs. nestbox count strip on Breeding/Dashboard.
- **Where:** `src/components/BreedingScreen.tsx`, `src/components/SpeciesDashboardScreen.tsx`
- **Idea:** Show a simple visual **Nestboxes Needed This Month** count (e.g., *Week 1: 2 · Week 2: 4 · Week 3: 1*) compared against available nestboxes/cages so keepers don't get surprised by 4 litters due on the same weekend.
- **Why:** Practical physical-equipment planning directly from breeding dates already entered.

### 92. One-Tap "Re-Order Photo Gallery" & Custom Cover-Photo Crop Position
- **Complexity note:** Gallery photo reorder controls + thumbnail object-position selector.
- **Where:** `src/components/AnimalPhotoGallery.tsx`
- **Idea:** Let keepers drag or tap ↑/↓ to reorder gallery photos and pick a simple **Focal Point** (`Top / Center / Left / Right`) for square/card thumbnails so an animal's head or ear carriage isn't accidentally cropped out on Herd cards.
- **Why:** Fixes awkward auto-crops on wide or tall posing photos without editing the original image.

### 93. Smart "Age-Out & Show Class Transition" Calendar Alerts
- **Complexity note:** Compute class-change dates from DOB + show on Calendar.
- **Where:** `src/components/CalendarScreen.tsx`, `src/components/ShowsScreen.tsx`
- **Idea:** Based on each animal's birth date and species class rules (e.g., 6-month Junior → Intermediate/Senior), show upcoming **Class Change Dates** on the calendar so exhibitors know the exact week a rabbit ages out of Junior or into Senior before entering a show.
- **Why:** Entering the wrong age class is one of the easiest avoidable mistakes on show day.

### 97. One-Tap "Save Import Mapping Recipe" for Repeat Spreadsheets
- **Complexity note:** Persist named CSV column-mapping presets in ExternalImporterPanel.
- **Where:** `src/components/ExternalImporterPanel.tsx`
- **Idea:** Let keepers save custom CSV column mappings as named recipes (e.g., *"Show Secretary Entry Sheet"*, *"Old Excel Herd Book"*) so recurring imports auto-map every column in one tap.
- **Why:** Eliminates re-matching the same spreadsheet columns over and over.

### 99. Feed Recall "Instant Impact List" & Buyer Heads-Up
- **Complexity note:** Flag batch recalled and list exposed cages/animals/buyers from allocations.
- **Where:** `src/components/FeedLedgerScreen.tsx`, `src/components/feed-ledger/FeedLedgerInventoryTab.tsx`
- **Idea:** When flagging a feed batch as **Recalled**, automatically generate an **Exposure Summary** listing affected cages, litters, dams, animals, and recent buyers so the keeper can check every animal and send alerts in minutes.
- **Why:** Turns a stressful feed-recall emergency into one clear checklist.

### 100. Feed Batch "Price-Per-Pound Trend" Chart
- **Complexity note:** Unit-price trend mini-chart across repeat feed batch purchases.
- **Where:** `src/components/FeedLedgerScreen.tsx`
- **Idea:** Plot unit price (`$/lb` or `$/bag`) across repeat purchases of the same brand and product so keepers can spot quiet price creeps, shrinkflation, or bulk-buy savings at a glance.
- **Why:** Helps homesteaders and breeders control their biggest ongoing barn expense.

### 101. "Mill / Feed Store Shopping List" Builder
- **Complexity note:** Combine low-stock feed + Memo Pad items into printable run checklist.
- **Where:** `src/components/FeedLedgerScreen.tsx`, `src/components/SpeciesMemoScreen.tsx`
- **Idea:** Add a 1-tap **Build Feed Run List** action that combines low-stock feed batches and pinned Memo Pad barn supply items into a big-print phone checklist or printable store sheet.
- **Why:** Saves forgotten bags and extra trips back to the feed mill.

### 105. Printable "Show Entry Fee & Budget Check" Per Show
- **Complexity note:** Auto-tally entry/coop fees per show + 1-tap Economics Ledger post.
- **Where:** `src/components/ShowsScreen.tsx`, `src/components/EconomicsLedgerScreen.tsx`
- **Idea:** Automatically tally estimated entry fees, coop/sanction charges, and class counts for a show's entered animals, with a 1-tap **Post to Economics Ledger** button once paid.
- **Why:** Prevents show-entry sticker shock and keeps show expenses accurately logged.

### 106. "Open Show-Entry Check" — Verify Breed, Ear #, Variety & Sex Before Sending
- **Complexity note:** Pre-flight entry checklist flagging missing fields or withdrawal holds.
- **Where:** `src/components/ShowsScreen.tsx`
- **Idea:** Add a pre-flight entry checklist that flags entered animals missing an Ear #, Variety, Sex, or recent Weight — or carrying an active withdrawal hold — before the keeper mails or emails entries.
- **Why:** Catches silly entry-form errors and DQs before paying non-refundable fees.

### 108. "Quick-Log Deceased / Culled / Sold" One-Step Exit Flow
- **Complexity note:** Unified Record Exit dialog combining archive, reason, price, and cage clear.
- **Where:** `src/components/herd/AnimalProfileView.tsx`
- **Idea:** Combine archiving, exit date, exit reason (`Sold / Deceased / Culled / Rehomed`), optional sale price (queued for Economics Ledger), cause-of-loss note, and automatic cage clearing into one clean **Record Exit** dialog.
- **Why:** Replaces 4–5 separate taps across multiple modals during hard or busy barn days.

### 110. "Quick Split-Sex Growout Calculator" for Litters
- **Complexity note:** Live sex-ratio and growout pen-count calculator inside LitterOutcomeModal.
- **Where:** `src/components/breeding/LitterOutcomeModal.tsx`
- **Idea:** Show live **sex ratio**, holdback counts, and a quick **growout pen space check** (e.g., *4 bucks, 3 does → needs 2 pens at 8–10 wks*) directly inside the litter screen.
- **Why:** Helps keepers plan cages well before litter separation week hits.

### 111. Printable "Thermal Label Designer" Presets (Logo, QR, Big Ear #)
- **Complexity note:** 3 ready-made thermal label layout presets in PrintPreviewModal.
- **Where:** `src/components/PrintPreviewModal.tsx`, `src/domain/syncAndExports/thermalCageCard.ts`
- **Idea:** Add 3 ready-made thermal label presets — **Minimal Big-Print**, **QR Barn Card**, and **Show Carrier Tag** — so keepers can switch label styles in one tap without tweaking layout knobs.
- **Why:** Makes cheap thermal printers immediately useful for barn rows and show carriers.

### 116. "Year-in-Review" Printable Farm Summary Card
- **Complexity note:** 1-page annual printable summary pulling stats from species stores.
- **Where:** `src/components/ReportsScreen.tsx`
- **Idea:** Generate a clean 1-page annual keepsake recap per species — animals cared for, litters born, legs/GCs earned, best-gaining junior, top dam/sire, feed purchased, and net P&L — ready to print or save.
- **Why:** Gives keepers a proud, meaningful annual milestone snapshot from records they already keep.

---

### 119. Quarantine Viewer for Set-Aside Copies
- **Muse addition (2026-12-25):** developer-page self-rescue tool.
- **Complexity note:** List/download/delete over existing quarantined copies; one diagnostics surface.
- **Where:** Developer page / storage diagnostics
- **Idea:** Show corrupt or set-aside database/image copies that quarantine already preserves, with date, size, reason, and download/delete choices.
- **Why:** Quarantined copies are currently invisible, so keepers cannot recover or clean them up.

### 120. Storage Forecast ("You Fill Up Around…")
- **Muse addition (2026-12-25):** developer-page self-rescue tool.
- **Complexity note:** Quota/growth estimation + contributor ranking; display only.
- **Where:** Settings / developer page storage diagnostics
- **Idea:** Show quota used, recent growth rate, a plain-English fill-up estimate, and the biggest photo/record contributors, with choices to trim.
- **Why:** Quota-full is a data-loss trigger; warning weeks ahead beats rescuing after.

## Tier 3 — Substantial (High Complexity · High Tokens) (43)
*Usually 2–3 slices · multi-component UI, cross-screen data joins, print/PDF builders, or visual engines*

### 1. Text-Size Scale & High-Contrast "Barn Sunlight" Theme
- **Complexity note:** Root CSS typography scale + high-contrast palette audited across screens.
- **Where:** `src/components/settings-sync/AppearanceSection.tsx`, `src/domain/themePalette.ts`, `src/index.css`
- **Idea:** Add a saved text-size preset (`100% / 112% / 125% / 140%`) that scales typography cleanly via a root variable, plus a high-contrast outdoor/sunlight preset (crisp dark ink on bright paper, stronger borders).
- **Why:** Several core screens (`BenchScreen`, `PrimaryNav`, `MobileBottomNav`) rely on `10px–11px` micro-labels that are hard to read on small phones, outdoors in sun, or with weaker eyesight.

### 2. Customizable Mobile Bottom Bar + "More" Drawer
- **Complexity note:** Customizable mobile bottom bar + More drawer + tablet overflow menu.
- **Where:** `src/components/MobileBottomNav.tsx`, `src/components/PrimaryNav.tsx`
- **Idea:** Replace the fixed 6-button phone bar (`All Species`, `Dashboard`, `Herd`, `Breeding`, `Pedigree`, `Reports`) with 4–5 customizable slots plus a **More** sheet for `Bench`, `Tasks`, `Feed`, `Journal`, `CRM`, `Economics`, `Memo`, and `Growth`. Also surface `Bench`, `Growth`, and `Memo` in a compact overflow menu on tablets (`md`–`lg`), where they are currently hidden until `xl` (1280px).
- **Why:** Phone users walking barn rows shouldn't need multiple detours to reach their daily chore screens.

### 4. Built-In Voice Dictation Button for Barn Notes
- **Complexity note:** Progressive-enhancement SpeechRecognition dictation hook across 3 screens.
- **Where:** `src/components/BenchScreen.tsx`, `src/components/herd/HerdCareJournal.tsx`, `src/components/JournalScreen.tsx`
- **Idea:** Add a large tap-target **Dictate** button next to note inputs using the browser's `SpeechRecognition` API (progressive enhancement; hidden when unsupported), with a quick preview before saving.
- **Why:** Makes logging observations easy with gloved or dusty hands and plays naturally to voice-to-text phone users.

### 6. Bench Mode Session Upgrades
- **Complexity note:** Persist Bench session map + live weight deltas + repeat-last-entry flow.
- **Where:** `src/components/BenchScreen.tsx`
- **Idea:**
  - Persist `loggedSessionMap` per species so green session checkmarks survive phone tab reloads or kills.
  - Show a live **weight delta badge** next to `Current:` (e.g., `+4 oz since 12/01` or a highlighted drop alert).
  - Add a one-tap **"Repeat last entry/note"** button (e.g., logging nail trims or identical weights down a whole row).
- **Why:** Turns Bench from a single-sitting checklist into a resilient, feedback-rich barn-walk tool.

### 7. Expanded Bulk Herd Actions
- **Complexity note:** Bulk cage assign, status change, and group care/weight logging modal.
- **Where:** `src/components/herd/HerdBulkActionBar.tsx` (currently only Batch Print, Tick Sheet, Compare Rate of Gain, Archive/Restore, Move to Species, and Delete)
- **Idea:** Add bulk **Assign Cage**, **Set Status / For Sale**, and **Log Group Care / Dewormer / Weight** for selected animals.
- **Why:** Processing a weaned litter or moving a rack of growouts today means opening and saving each animal individually.

### 15. Mobile-Friendly "Pick Up → Place Here" Cage Moves & Pen Swap
- **Complexity note:** Tap-to-pickup/place move mode + swap-two-pens action on FacilityPenBoard.
- **Where:** `src/components/FacilityPenBoard.tsx`
- **Idea:** Add a **Move** mode on pen cards (tap an animal to pick it up, tap a destination pen to drop it — with the existing capacity warning) plus a 1-tap **Swap Two Pens** helper.
- **Why:** Much faster and clearer on a phone than opening edit dropdowns when rearranging racks or splitting weaned litters across growout pens.

### 18. Feed Burn-Rate & "Days of Feed Left" Reorder Alert
- **Complexity note:** Burn-rate estimator from batches/allocations + run-out alert on Dashboard.
- **Where:** `src/components/FeedLedgerScreen.tsx`, `src/components/feed-ledger/`
- **Idea:** Estimate daily feed usage from logged `feedBatches` and `feedAllocations` to display **estimated days remaining**, **projected run-out date**, and **cost per animal per day**, with an optional calm reorder heads-up on the Species Dashboard.
- **Why:** Turns existing feed receipts into an early warning before feed runs out unexpectedly.

### 19. One-Click Complete Herd Binder Pack
- **Complexity note:** Full-binder cover, TOC, roster, withdrawals, cages, and pedigrees builder.
- **Where:** `src/components/ReportsScreen.tsx`, `src/domain/binder.ts`
- **Idea:** Add a single **Build Full Binder** preset generating a printable cover sheet (farm name + date), table of contents, active herd roster, active withdrawal summary, cage layout, and optional 3-gen pedigrees in one pass.
- **Why:** Great for vet visits, inspections, fair check-ins, or keeping a printed emergency backup binder in the barn.

### 20. Weekend Barn-Sitter Care Sheet
- **Complexity note:** Privacy-stripped caregiver sheet export ordered by cage row.
- **Where:** `src/components/ReportsScreen.tsx`, `src/components/FacilityPenBoard.tsx`
- **Idea:** Export a stripped-down, cage-row-ordered **Caregiver Sheet** (printable or standalone `.html`) showing only animal photo/name, feed scoop amount, water/diet notes, active medications & dosing times, and emergency contacts — hiding all financials, CRM, and genetics data.
- **Why:** Lets keepers hand off safe, clear daily instructions to a helper or family member in one tap.

### 21. Calendar Filter Pills, Direct Links & "Add on This Day"
- **Complexity note:** Interactive Calendar filters, withdrawal/pickup overlays, and quick-add.
- **Where:** `src/components/CalendarScreen.tsx` (currently read-only with only shows linking out)
- **Idea:** Add toggle pills (`Shows`, `Tasks`, `Breedings`), overlay **withdrawal clear** and **CRM pickup** dates, link tasks/breedings directly from the day panel, and add a **"+ Add Task"** button pre-filled with the tapped date.
- **Why:** Turns the month view from a passive viewer into a real planning hub.

### 22. Journal "On This Day" Flashbacks & Photo Attachments
- **Complexity note:** On-This-Day flashback query + photo attachment storage in Journal.
- **Where:** `src/components/JournalScreen.tsx`
- **Idea:** Show an optional **"On This Day (Past Years)"** card above the timeline and allow attaching a barn/weather/facility photo directly to a journal entry.
- **Why:** Helps keepers spot seasonal patterns (molts, heat stress, feed shifts, forage growth) across years without tying every note to a single animal.

### 23. Annual Tax-Prep Bundle (Economics + Mileage + Receipts)
- **Complexity note:** Multi-source year-end tax bundle (PDF + CSV + optional receipts).
- **Where:** `src/components/EconomicsLedgerScreen.tsx`, `src/components/economics/`
- **Idea:** Combine `ledgerEntries`, `mileageTaxLog`, `feedBatches`, and `processingLogs` into a single **Year-End Tax Bundle** (category totals PDF summary, accountant-ready CSV, and optional receipt-image appendix).
- **Why:** Eliminates stitching together multiple exports at tax time.

### 24. Guided "What Color Is This Kit?" Variety Identifier
- **Complexity note:** 3-step guided color picker tied to breed varieties and genetics hints.
- **Where:** `src/components/CoatExplorerSandbox.tsx`, `src/components/AnimalEditorModal.tsx`
- **Idea:** Add a quick 3-step visual picker (`Base shade → Pattern/broken → Belly/eyes/ears`) right from the variety field that suggests matching breed-standard variety names (and optional starting genotype hints when Genetics is on).
- **Why:** Saves beginners and tired eyes from memorizing tricky variety terminology when logging new nestbox litters.

### 26. Pedigree OCR Side-by-Side Reference & "Swap Sire ↔ Dam"
- **Complexity note:** Pinned zoomable OCR scan preview + suspicious-slot check + Swap Sire/Dam.
- **Where:** `src/components/PedigreeOcrScannerPanel.tsx`
- **Idea:** Pin a zoomable reference preview of the scanned page next to the 15-slot draft grid, visually flag empty or suspicious slots, and add a 1-tap **"Swap Sire ↔ Dam"** button when a scan layout flips parent branches.
- **Why:** Makes proofreading scanned paper pedigrees dramatically faster on a phone screen.

### 29. Guided "Wean & Split Litter" Wizard
- **Complexity note:** Batch Wean & Split Litter table creating multiple animal records at once.
- **Where:** `src/components/breeding/LitterOutcomeModal.tsx`
- **Idea:** Add a single **Wean Litter** flow where keepers mark kept vs. sale/growout kits, assign sexes, provisional varieties, cages, and sequential IDs in one compact table — creating individual records in a single batch.
- **Why:** Turns weaning a litter of 6–10 kits into one quick pass instead of opening the Add Animal modal repeatedly.

### 33. "What If I Sell / Downsize?" Capacity & Feed Preview
- **Complexity note:** Non-destructive what-if downsizing simulator across cages and feed.
- **Where:** `src/components/FacilityPenBoard.tsx`, `src/components/FeedLedgerScreen.tsx`
- **Idea:** Let keepers temporarily check off animals as *"planned sale/cull"* to preview **cages freed**, **estimated feed saved per month**, and **projected sale value** without actually modifying any records.
- **Why:** Gives instant planning clarity before seasonal herd reductions or winter feed buys.

### 38. Growth Chart Target-Weight "On Track / Behind" Alerts
- **Complexity note:** Species target-weight curve alerts + SVG/PNG chart export.
- **Where:** `src/components/GrowthAndSurvivalLab.tsx`
- **Idea:** When a species has a saved target/goal weight curve, flag any junior/growout animal sitting more than a chosen `%` below the target curve for its age, and allow exporting the chart as a crisp standalone `.SVG`/`.PNG` image for buyers or club meetings.
- **Why:** Spots slow gainers and potential health issues at a glance instead of manually reading curves.

### 39. Pair-Level "Founder Diversity" Quick Score
- **Complexity note:** Founder diversity label computed per candidate pair in Pairing matrix.
- **Where:** `src/components/FounderAndHeritabilityPanel.tsx`, `src/components/PairingComparisonMatrix.tsx`
- **Idea:** Show a simple plain-English **Genetic Diversity label** alongside COI (e.g., *"Preserves rare founder line"* vs. *"Concentrates top-used sire"*) so breeders balancing show type and rare-line preservation can spot valuable outcrosses immediately.
- **Why:** Makes the rich founder analytics actionable during actual mate selection.

### 40. Backup Vault "Compare With Current Herd" Preview
- **Complexity note:** Read-only diff/peek engine comparing a backup blob to the live herd.
- **Where:** `src/components/UnifiedBackupVaultPanel.tsx`
- **Idea:** Before clicking Restore on an OPFS vault backup or fallback copy, offer a read-only **Peek / Diff** summary showing animal count difference, newest edit date in the backup, and which animals would be added or lost vs. today's live workspace.
- **Why:** Takes the guesswork and anxiety out of picking the right backup to restore.

### 42. One-Tap "Before & After" Photo Compare Slider
- **Complexity note:** Two-photo before/after drag slider + dated photo-card export.
- **Where:** `src/components/AnimalPhotoGallery.tsx`
- **Idea:** Let keepers pick two dated photos of the same animal (e.g., *8 wks vs. 6 mos*, or *before/after molt*) and view them side by side or with a drag slider — plus a **Date Stamp** option when exporting a photo card.
- **Why:** Breeders love judging type, bone, coat development, and conditioning progression visually over time.

### 44. "Clean Up My Herd" Guided Data-Health Wizard
- **Complexity note:** Interactive step-by-step fixer wizard wrapping dataHealthCheck rules.
- **Where:** `src/domain/dataHealthCheck.ts`, `src/components/ReportsScreen.tsx`
- **Idea:** Turn data-health findings into a step-by-step **5-Minute Tidy Card** (*"3 active animals missing birth dates · 2 missing cage · 4 with old 'needs fix' tags"*) with inline quick-fix inputs so keepers never have to hunt through profiles one by one.
- **Why:** Turns record hygiene into quick, satisfying taps.

### 45. Seasonal Environment / Heat-Stress & Cold-Snap Log Overlay
- **Complexity note:** Daily barn weather log + overlay onto survival charts and Journal.
- **Where:** `src/components/CalendarScreen.tsx`, `src/components/JournalScreen.tsx`
- **Idea:** Let keepers record quick daily barn high/low temps or humidity notes and optionally overlay extreme-weather days onto the breeding/kindling survival charts and journal timeline.
- **Why:** Helps diagnose seasonal fertility dips, heat-related missed breedings, or winter kit losses using real farm history.

### 50. "Sale-Ready" Public Showcase Card Builder (No Website Needed)
- **Complexity note:** Multi-animal standalone HTML showcase sheet with popups and contact CTA.
- **Where:** `src/components/herd/HerdBulkActionBar.tsx`, `src/domain/breederShowcase.ts`
- **Idea:** Let keepers tick 2–8 `"For Sale"` animals and export one mobile-friendly standalone `.html` **Available Animals Sheet** (watermarked photos, DOB, sex, variety, price, COI badge, optional 3-gen pedigree popup, and contact button) ready to attach to an email or message.
- **Why:** Makes sharing a polished, accurate sale list effortless without maintaining a separate website.

### 54. Smart Quarantine / Biosecurity Isolation Timer
- **Complexity note:** Quarantine status/timer with pen badges, calendar dates, and warnings.
- **Where:** `src/components/FacilityPenBoard.tsx`, `src/components/AnimalEditorModal.tsx`
- **Idea:** Let keepers mark a new purchase or returning show animal as **"In Quarantine"** with a species default duration (e.g., 14 / 21 / 30 days) — adding a clear pen badge, automatic Calendar/Task check-in date, and a gentle reminder not to mix it into breeding pens early.
- **Why:** Protects whole herds from bringing home illness after shows or auctions.

### 55. Herd Milestone & "Lifetime Highlights" Timeline
- **Complexity note:** Unified cross-record chronological lifetime timeline with category filters.
- **Where:** `src/components/herd/AnimalProfileView.tsx`
- **Idea:** Combine key dates into one clean chronological story on each animal's page (*Born → Weaned → First Weight → First Leg → Bred → Litter → GC → Retired*), filterable by category (`Health / Show / Breeding / Weights`).
- **Why:** Makes an animal's entire life history readable in seconds — great for older foundation stock and memories.

### 57. Printable "Freezer & Processing Day" Batch Worksheet
- **Complexity note:** Batch processing worksheet + dress-out % comparison by sire/bloodline.
- **Where:** `src/components/economics/ProcessingTab.tsx`
- **Idea:** Add a **Batch Processing Sheet** that groups scheduled animals by litter or sire/dam, prints a clipboard-ready live-weight / dressed-weight / pelt-grade fill-in table, and lets keepers compare **average dress-out % by sire or bloodline** afterward.
- **Why:** Meat-line breeders judge lines by yield and feed conversion, not just single-animal logs.

### 58. "E-Leg Ready to Mail / Submit" Grand Champion Application Packet
- **Complexity note:** Submission-ready GC PDF packet bundling 3 legs + full-size cert photos.
- **Where:** `src/components/ELegsScreen.tsx`
- **Idea:** When an animal hits `3/3` legs, offer a 1-tap **Build GC Packet** button that bundles the animal's registration summary, all 3 leg dates/judges/certificate numbers, and full-size certificate photos into one neat printable PDF.
- **Why:** Turns scattered certificate photos into an instant submission-ready Grand Champion packet.

### 59. Cold Store "Peek Inside" & Reason Tagging
- **Complexity note:** Searchable animal preview inside .cold.zip + user-editable archive tags.
- **Where:** `src/components/ColdStoreModal.tsx`
- **Idea:** Show a searchable **animal list preview** inside each `.cold.zip` bundle before restoring it, and let keepers tag archived bundles (e.g., *"2025 Foundation Line"*, *"Sold Group"*) so old herds are easy to recognize a year later.
- **Why:** Today keepers only see the bundle date and counts, making it hard to know which archive holds a specific past ancestor.

### 60. Quick "Export Selected Animals Only" (Subset Backup / Share)
- **Complexity note:** Subset exporter preserving ancestor graphs for ticked animals/lines.
- **Where:** `src/components/ImportExportHubScreen.tsx`, `src/components/herd/HerdBulkActionBar.tsx`
- **Idea:** Allow exporting a **selected subset** (one breed, one bloodline, or ticked animals plus their ancestor trees) instead of only the entire workspace or a single animal.
- **Why:** Great for splitting a partnership herd, passing a bloodline to a family member, or trimming down a second phone.

### 62. Processing Cost-Per-Pound Calculator (Meat & Pelt ROI)
- **Complexity note:** Link litter feed + processing fees to dressed weight for true $/lb ROI.
- **Where:** `src/components/economics/ProcessingTab.tsx`, `src/components/economics/LedgerTab.tsx`
- **Idea:** Link allocated litter feed + processing fees to dressed weight to show **true cost per pound of meat** (and break-even sale price per pelt/fryer), right beside dress-out %.
- **Why:** Helps homesteaders and small producers know whether feed choices or harvest ages actually pay off.

### 64. Foster-Kit Tracking Between Simultaneous Litters
- **Complexity note:** Separate genetic dam from nurse dam fields across litter & survival stats.
- **Where:** `src/components/breeding/LitterOutcomeModal.tsx`
- **Idea:** Add a **"Fostered In / Out"** count and optional linked dam picker when two does kindle within a few days of each other, so **genetic parents** stay accurate on the pedigree while **nursing doe** load stays accurate for barn checks.
- **Why:** Fostering kits is standard practice — separating genetic dam from nurse dam prevents pedigree mix-ups and mis-scored maternal survival.

### 69. Multi-Language Print Output Option (Pedigree & Sale Cards)
- **Complexity note:** Print-only multi-language label dictionary across pedigree/sale exports.
- **Where:** `src/components/PrintPreviewModal.tsx`, `src/domain/shareablePedigreeCard.ts`
- **Idea:** Let keepers toggle a print-only language/label dictionary (e.g., English, Spanish, French, German) for exported `.HTM` / PDF pedigree labels (`Sire/Dam`, `DOB`, `Weight`, `Color`, `Reg #`) while leaving stored data untouched.
- **Why:** Handy for international buyers, exchanges, and bilingual clubs.

### 72. Keyboard-Friendly "Quick Entry Table" for Batch Weights
- **Complexity note:** Keyboard-friendly spreadsheet batch weight grid alongside Bench cards.
- **Where:** `src/components/BenchScreen.tsx`, `src/components/ReportsScreen.tsx`
- **Idea:** Offer an optional **Spreadsheet Mode** toggle beside the card-by-card Bench view — showing one compact editable row per animal (`Cage | Name | Last Wt | New Wt | BCS | Notes`) for rapid `Enter`-key / Tab entry on laptops or tablets when a helper calls out weights from the scale.
- **Why:** Two-person weigh-ins are way faster in a compact table than advancing one full-screen card at a time.

### 74. Interactive "Linebreeding Map" Highlighting Shared Ancestors in Color
- **Complexity note:** Color-coded shared ancestor highlighting + branch counts on PedigreeCanvas.
- **Where:** `src/components/pedigree/PedigreeCanvas.tsx`
- **Idea:** When an ancestor appears more than once in a 4–8 generation tree, assign it a distinct soft color stripe and let tapping one copy **dim everything else** and highlight every branch it appears in (with a path count like *"3× on Sire, 1× on Dam"*).
- **Why:** Makes spotting linebreeding patterns intuitive visually without parsing COI formulas.

### 82. "Co-Owned / Leased Animal" Tag & Contact Link
- **Complexity note:** Co-owned/leased status, CRM contact link, lease calendar & pedigree line.
- **Where:** `src/components/AnimalEditorModal.tsx`, `src/components/ClientCrmScreen.tsx`
- **Idea:** Let keepers mark an animal as **Co-Owned**, **Stud Service**, or **On Lease** with a linked contact from Client CRM, lease return date (Calendar reminder), and custom attribution line printed on pedigrees (`Owned by Farm A / Leased to Farm B`).
- **Why:** Co-ownership and leased breeding stock are very common in rabbits, goats, sheep, and dogs.

### 83. Printable "Buyer Care Packet" Customized by Species
- **Complexity note:** Go-home buyer packet pulling pedigree, feed, weight, meds, and care tips.
- **Where:** `src/components/client-crm/CompleteSaleDialog.tsx`, `src/components/ReportsScreen.tsx`
- **Idea:** When completing a sale, offer a 1-tap **Print Go-Home Sheet** combining the animal's pedigree/birth summary, current feed brand & scoop amount (from Feed Ledger), last weight, last treatment/withdrawal clearance, and editable species care tips.
- **Why:** Sends new owners home with accurate, trustworthy info tailored to the exact animal they bought.

### 86. Printable "Blank Barn Intake Sheet" for Shows & Auctions
- **Complexity note:** OCR-aligned printable auction/show intake card matching parser fields.
- **Where:** `src/components/PedigreeOcrScannerPanel.tsx`, `src/components/ReportsScreen.tsx`
- **Idea:** Provide a crisp, OCR-friendly printable **Buy / Intake Card** with clean boxes for Name, Ear #, Breed, Variety, Sex, DOB, Price, Sire/Dam, and Breeder Contact — designed so filling it in with a pen at an auction scans cleanly back into the app later.
- **Why:** Closes the loop between paper buying in the field and accurate digital entry at home.

### 90. "Sire Progeny Report" — Compare One Buck/Sire Across Multiple Dams
- **Complexity note:** Sire/dam cross progeny report comparing outcomes across partner lines.
- **Where:** `src/components/ReportsScreen.tsx`, `src/components/herd/AnimalProfileView.tsx`
- **Idea:** Add a dedicated **Sire / Dam Cross Summary** grouping offspring by *other parent* (e.g., *Sire X × Dam A vs. Sire X × Dam B*) showing average litter size, survival %, average 8-week weight, coat varieties actually produced, and show legs earned.
- **Why:** Reveals which specific *nick* (bloodline cross) consistently throws keepers' best animals.

### 94. Printable "Pedigree Family Tree Poster" (Descendant View)
- **Complexity note:** Forward descendant-tree layout renderer & poster print view.
- **Where:** `src/components/pedigree/PedigreeOffspringStrip.tsx`, `src/components/PrintPreviewModal.tsx`
- **Idea:** Flip the tree forward to render a clean **Descendant Chart** (Foundation Animal → Sons/Daughters → Grandkids, tagged with show wins/GC) for printing or celebrating a top brood doe or herd buck's legacy.
- **Why:** Pedigrees only look backward today — a forward view instantly proves which foundation lines actually built your barn.

### 109. Cause-of-Loss & Morbidity Trend Summary
- **Complexity note:** Cause-of-loss trend breakdown by season, age group, and cage zone.
- **Where:** `src/components/ReportsScreen.tsx`, `src/components/economics/ProcessingTab.tsx`
- **Idea:** Summarize optional exit and loss tags by season, age group (kit / junior / senior), and cage zone so keepers can spot recurring health patterns early instead of guessing from memory.
- **Why:** Turns difficult losses into practical husbandry improvements for future litters.

### 112. Optional "Veterinary Visit Packet" (One Animal or Whole Herd)
- **Complexity note:** 1-page printable Vet Visit Packet combining meds, weights, BCS, and notes.
- **Where:** `src/components/ReportsScreen.tsx`, `src/components/herd/AnimalProfileView.tsx`
- **Idea:** Generate a crisp 1-page **Vet Summary PDF** showing signalment, age, weight trend, BCS, recent treatments and dosages, active withdrawal dates, and the last 14 days of care notes.
- **Why:** Hands a veterinarian the exact timeline they need in seconds — especially useful during stressful emergencies.

---

### 117. One-Tap Rescue Bundle for a Helper
- **Muse addition (2026-12-25):** developer-page self-rescue tool.
- **Complexity note:** Multi-source bundle assembly (DB image, mirror, rolling copies, log, lane/epoch state) + download path.
- **Where:** Developer page / `UnifiedBackupVaultPanel.tsx`
- **Idea:** One tap downloads a single zip with the database image, JSON mirror, rolling safety copies, error log, and storage-lane/epoch state, so a keeper can hand everything to whoever is helping them — even if the app will not boot normally.
- **Why:** Today's rescue tools save pieces; a panicked keeper should not have to know which pieces matter.

### 121. Scoped Cache & Service-Worker Reset
- **Muse addition (2026-12-25):** developer-page self-rescue tool.
- **Complexity note:** Deployment-scoped cache/SW clearing with sibling-safety proof + preview.
- **Where:** Developer page
- **Idea:** Clear only this deployment's caches and service worker — never a sibling deployment on the same origin — with a plain-English preview of exactly what will be cleared.
- **Why:** A stuck shell needs a reset button that cannot reach the live herd next door.

## Tier 4 — Architectural / XL (Very High Complexity · Very High Tokens) (8)
*Multi-work-order · cross-layer contracts, new protocols/camera APIs, schema extensions, or rollback/undo infrastructure*

### 3. Global Quick-Jump Finder (`/` or Single Tap)
- **Complexity note:** Shared cross-module offline search index + modal UI + keyboard shortcut.
- **Where:** `src/components/ShortcutsHelpDialog.tsx` (14 single-letter route jumps today, no cross-app search)
- **Idea:** Add an offline quick-jump sheet triggered by `/` / `Ctrl+K` on desktop or a magnifier icon on mobile that searches animals (name, ear #, tattoo, cage), cages, open tasks, clients, and screens in one list.
- **Why:** Lets keepers jump straight from anywhere to `"4B"` or `"Hutch R-06"` without navigating to the right screen first.

### 5. In-App Camera QR Scanner for Printed Cage Cards
- **Complexity note:** In-app camera BarcodeDetector scanner + fallback handling + deep-link routing.
- **Where:** `src/domain/qrCode.ts` (already generates offline deep-link QR codes via `buildAnimalProfileDeepLink` / `buildCageBoardDeepLink`)
- **Idea:** Add a **Scan Card** camera button (using `BarcodeDetector` when available, with a clear fallback) inside the header, Herd, and Bench screens to open the scanned animal profile or cage directly inside the active app.
- **Why:** External phone camera apps can open QR links in a separate browser context instead of the installed PWA, breaking the offline barn workflow.

### 10. Single-Animal Offline Transfer Packet (Phone-to-Phone Sale Handoff)
- **Complexity note:** Versioned single-animal portable transfer envelope + QR/JSON import flow.
- **Where:** `src/domain/qrCode.ts` (explicitly notes record transfer isn't built yet), `src/components/pedigree/PedigreeControlsPanel.tsx`
- **Idea:** Add a **Buyer Transfer Packet** export containing one animal's 3–4 gen pedigree, photo, genotype/carrier disclosures, and show legs as a tiny self-contained `.pedigree-transfer.json` (plus a compact QR option when data fits without photos) that another copy of the app imports in one tap.
- **Why:** Lets breeders hand over complete, importable pedigrees at shows with zero cell service, cloud storage, or accounts.

### 11. Genetic Goal Finder ("Work Backward From a Variety")
- **Complexity note:** Whole-herd mate-pair combinatorial search ranked by target trait & COI.
- **Where:** `src/components/PairingComparisonMatrix.tsx` (currently compares 1 fixed anchor animal against candidate mates)
- **Idea:** Add a **Goal Finder** mode where a keeper picks a target coat variety, trait, or `"carrier-free"` / `"max COI"` ceiling and sees the best active male × female pairs across the herd ranked by probability and lowest COI.
- **Why:** Reuses the existing genetics and COI engines to answer the real question breeders ask at breeding time: *"Which pair in my barn gives me the best shot at this variety safely?"*

### 36. Consistent 8-Second "Undo" Toast on Reversible Barn Edits
- **Complexity note:** Reusable reversible-action / Undo toast framework across multiple stores.
- **Where:** `src/components/herd/HerdBulkActionBar.tsx`, `src/components/BenchScreen.tsx`, `src/components/SpeciesDashboardScreen.tsx`
- **Idea:** Extend the existing `Undo` pattern from `TasksScreen` to routine reversible actions — **archive/restore**, **cage moves**, **status changes**, and **quick Bench saves** — via an 8-second Undo button on the confirmation notice.
- **Why:** Makes single-thumb phone use in the barn far more forgiving when a gloved tap hits the wrong animal or button.

### 52. Custom Fields / Breeder Traits Per Species
- **Complexity note:** Dynamic per-species custom-field schema flowing into editors, search, and CSV.
- **Where:** `src/components/SpeciesEditorModal.tsx`, `src/components/animalEditor/`
- **Idea:** Let each species define 2–5 custom optional fields (e.g., *Horn Status*, *Ear Carriage*, *Fleece Micron*, *Temperament Score*, *A2A2 Milk Gene*, or *Leg Band Color*) that appear automatically in the editor, Herd search, and CSV export.
- **Why:** Makes the app naturally fit goats, sheep, cavies, poultry, dogs, and specialty rabbit breeds without bloating the default form.

### 98. "Undo Last Import" Batch Rollback History
- **Complexity note:** Persistent importBatchId stamping + safe multi-record rollback engine.
- **Where:** `src/components/ExternalImporterPanel.tsx`
- **Idea:** Stamp every external import with a lightweight batch ID and add an **Undo This Import** button inside the Import Receipt so keepers can safely reverse a messy spreadsheet test or double-import without digging through backups.
- **Why:** Makes importing outside spreadsheets stress-free and forgiving for non-technical users.

### 118. Read-Only Safe Mode (Export First, Writes Off)
- **Muse addition (2026-12-25):** developer-page self-rescue tool.
- **Complexity note:** Cross-layer write gating at boot; every save path must honour it.
- **Where:** Boot / developer page
- **Idea:** Boot with all writes disabled when storage looks corrupt or conflicting: browse and export the herd with zero risk of a save making things worse, then exit safe mode deliberately.
- **Why:** A keeper in a storage crisis needs a way to look and get data out without touching it.
