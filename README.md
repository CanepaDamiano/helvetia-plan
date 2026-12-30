# HelvetiaPlan

A clean student planner built for the **Swiss academic & 1.0–6.0 grading system**, targeting **Debian/Ubuntu Linux (`.deb` via Electron)** and **Android (APK via Capacitor + PWA)**.

HelvetiaPlan starts completely clean (no demo data) and works offline-first with optional **self-hosted Cloud Sync**, **real-time Google Calendar API integration**, and **native desktop/Android notifications**.

---

## Screenshots

![HelvetiaPlan Dashboard](docs/screenshots/dashboard.png)

| Swiss 1.0–6.0 Gradebook & Double Compensation | Weekly Timetable |
| :---: | :---: |
| ![HelvetiaPlan Grades](docs/screenshots/grades.png) | ![HelvetiaPlan Timetable](docs/screenshots/timetable.png) |
| **Tasks & Exams (Calendar View)** | **Analytics & Dark Mode** |
| ![HelvetiaPlan Tasks](docs/screenshots/tasks.png) | ![HelvetiaPlan Analytics Dark Mode](docs/screenshots/analytics-dark.png) |

<p align="center">
  <img src="docs/screenshots/mobile.png" alt="HelvetiaPlan Mobile View" width="280" /><br />
  <sub>Mobile / Android layout</sub>
</p>

---

## Features

- **Swiss 1.0–6.0 Gradebook & Double Compensation** — Per-subject weighted categories, rounding modes (`0.5` half-up, `0.25`, `0.1`, exact), ECTS credits / coefficients, live **What-If** grades, and an inline **"What Do I Need?"** target-grade solver.
- **Dashboard** — High-contrast KPI strip (Overall Average, Promotion Status, ECTS Progress, Weekly Focus), today's classes with 1-tap attendance check-in (`P / L / A / E`), upcoming deadlines, exam countdowns, and Quick Add.
- **Timetable** — Interactive Mon–Fri (optional Saturday) weekly schedule with automatic overlap/conflict detection and optional Week A/B rotation (off by default for standard university timetables; toggleable in Settings).
- **Tasks & Exams (Calendar-First)** — Opens in **Calendar** view by default, with **List** and **Kanban** (`To Do`, `In Progress`, `Done`) toggles, search/filters, priorities, and subtask checklists.
- **Attendance Tracking** — Dedicated Attendance view with overall rate, per-subject target % (`75%`–`100%`), excused absences excluded from the denominator, automatic spare-absence / recovery-class math, and filterable history.
- **Subjects Manager** — Manage courses, rooms, teachers, ECTS, coefficients, color accents, rounding overrides, target grades, notes, and weighted grade categories.
- **Focus Timer** — Minimalist Pomodoro & custom study timer linked to subjects and tasks, with automatic session logging and weekly stats.
- **Analytics** — Recharts grade progression line chart, subject averages, study hours breakdown, and cross-semester comparison.
- **Exam Points → Grade Calculator** — Linear and piecewise (custom pass threshold %, default `60% = 4.0`) conversion with full interactive scale table and direct "Save to Gradebook".
- **Native Notifications & Reminders** — Class reminders (5–60 min lead time), exam/task morning & day-before alerts via Electron native notifications on Debian and `@capacitor/local-notifications` (with monochrome `ic_stat_helvetia` icon, works when closed) on Android.
- **Self-Hosted Cloud Sync** — Optional zero-dependency sync server in [`helvetia-plan-sync/`](helvetia-plan-sync/README.md) that runs on any Linux/Docker host (VPS, home server, mini PC, NAS, or Raspberry Pi) with Bearer token auth, optimistic-locking conflict resolution, and rotating backups.
- **Real-Time Google Calendar Integration** — Optional OAuth 2.0 push sync managed by your sync server: instant updates to a dedicated `HelvetiaPlan` Google Calendar, per-category sync filters (Classes, Exams, Homework, Projects, Readings, Completed), automatic calendar deletion on disconnect, and collapsible read-only `.ics` feeds for Apple Calendar / Thunderbird.
- **Data Portability & Desktop Polish** — JSON backup/restore, `.csv` grade report, `.ics` calendar export, persistent Electron window size/position & maximized state, and high-contrast Light, Dark, and System themes.

---

## Swiss 1.0–6.0 Grading & Double Compensation Rules

| Grade Range | Meaning | Status |
| :--- | :--- | :--- |
| **5.5 – 6.0** | Excellent / Very Good | Pass |
| **5.0 – 5.49** | Good | Pass |
| **4.5 – 4.99** | Satisfactory | Pass |
| **4.0 – 4.49** | Sufficient (minimum passing) | Borderline / Pass |
| **3.0 – 3.99** | Insufficient | Fail |
| **1.0 – 2.99** | Poor | Fail |

### Rounding Modes
Configured per semester (with optional per-subject override):
- **Half (`0.5`)** — Standard Swiss half-up rounding (`4.25 → 4.5`, `4.75 → 5.0`).
- **Quarter (`0.25`)** — Nearest quarter point.
- **Tenth (`0.1`)** — Nearest tenth.
- **Exact** — Two decimal places.

### Double Compensation Rule
When enabled for a semester (configurable in **Settings**):
- **Deficit Points** = sum of `(passingGrade - roundedAverage)` for all insufficient subjects (default `passingGrade = 4.0`).
- **Surplus Points** = sum of `(roundedAverage - passingGrade)` for all sufficient subjects.
- Compensation is satisfied when **`Surplus ≥ 2 × Deficit`**.
- Promotion also checks **minimum overall weighted average** (ECTS or coefficient weighting) and **maximum number of insufficient grades**.

---

## Installing on Debian / Ubuntu Linux (`.deb`)

```bash
sudo apt install ./release/helvetia-plan_1.2.2_amd64.deb
```

Launch **HelvetiaPlan** from your application menu or run `helvetia-plan` in a terminal.

To rebuild the `.deb`:

```bash
npm ci
npm run build:deb
```

---

## Building & Installing on Android

The Capacitor Android project lives in `android/` (configured in `capacitor.config.ts`).

```bash
npm ci
npm run cap:sync
cd android && ./gradlew assembleDebug
# Output: android/app/build/outputs/apk/debug/app-debug.apk
```

Or open the project in Android Studio with `npx cap open android`.

You can also install HelvetiaPlan directly from Chrome on Android as an offline-capable **PWA**.

---

## Self-Hosted Cloud Sync & Google Calendar

See [`helvetia-plan-sync/README.md`](helvetia-plan-sync/README.md) for full setup instructions covering:
- Docker Compose & `systemd` deployment on any Linux host
- HTTPS reverse proxy (`Caddyfile.example`)
- Real-time Google Calendar API (OAuth 2.0) setup
- Automated backup script (`backup_helvetia.sh`)

Configure the server URL and token inside **Settings → Cloud Sync (Self-Hosted)**.

---

## Automated CI Builds

[`.github/workflows/build.yml`](.github/workflows/build.yml) runs all frontend and sync-server tests and builds both artifacts automatically on push/PR/tag:
- **`helvetia-plan-linux-deb`** — Electron Debian `.deb` installer
- **`helvetia-plan-android-debug-apk`** — Android debug APK

Pushing a `v*` tag (for example `git tag v1.1.0 && git push origin v1.1.0`) also automatically creates or updates the corresponding **GitHub Release** with both binaries attached.

---

## Development & Testing Commands

```bash
npm install                               # Install dependencies
npm run dev                               # Start Vite dev server
npm run electron:dev                      # Run Electron desktop app in dev
npm test                                  # Run Vitest unit tests (37 tests)
node --test helvetia-plan-sync/server.test.mjs  # Run sync server tests (6 tests)
npm run build                             # Type-check & build dist/
npm run build:deb                         # Build Debian .deb package
npm run cap:sync                          # Build web app & sync Android assets
```

---

## Project Structure

```text
helvetia-plan/
├── .github/workflows/build.yml   # CI workflow for tests, .deb, and Android APK
├── android/                      # Capacitor Android project & notification icon
├── build/icon.png                # 512x512 desktop packaging icon
├── docs/screenshots/             # README screenshots
├── electron/                     # Electron main process (window state + IPC notifications)
├── helvetia-plan-sync/           # Zero-dependency self-hosted sync & Google Calendar server
├── public/                       # Vector/PNG icons, PWA manifest, service worker
├── src/
│   ├── components/               # Shared UI primitives & responsive AppShell
│   ├── data/                     # Clean initial workspace state (no demo data)
│   ├── lib/notifications/        # Reminder planner & Electron/Capacitor service + tests
│   ├── lib/swiss/                # Grading, compensation, attendance, calculator, exports + tests
│   ├── lib/sync/                 # Sync client & config storage
│   ├── pages/                    # Dashboard, Timetable, Tasks, Subjects, Grades, Attendance, Focus, Analytics, Calculator, Settings
│   ├── store/                    # Zustand stores (app state & sync state)
│   └── types/                    # Shared TypeScript domain models
├── capacitor.config.ts
├── electron-builder.json
├── LICENSE                       # MIT License
└── package.json
```

---

## License

Released under the [MIT License](LICENSE).
