# Daily Habit Tracker

A full-stack habit tracking, fitness progression, and personal analytics platform built with **Next.js 16 (App Router & Turbopack)**, **React 19**, **TypeScript**, and **MongoDB (Mongoose 9)**.

Track single-step and multi-step daily habits, log gym sessions with automatic progressive overload and layoff deload calculations, analyze performance trends and body weight history, and manage the platform through a hardened, RBAC-protected admin console with 2FA and immutable audit logging.

---

## Key Features

### Habit Tracking & Daily Workflow
- **Single-Step & Multi-Step Habits**: Flexible daily checklists with custom scheduling (weekdays, weekends, or custom days).
- **8-Day Editable History**: Check off or update progress for today and the previous 7 days, with timezone-aware streak recalculation.
- **Drag-and-Drop Reordering**: Reorder habits smoothly with `@dnd-kit`.
- **Hidden Mode**: Hide sensitive or personal habits from the default view with a dedicated toggle context.
- **Presets & Templates**: Quickly apply curated routines (Push/Pull/Legs, health, productivity, diet).
- **Daily Check-In Reminder**: Local browser notification reminder with configurable time.

### Gym Workout Logging & Showcase
- **Interactive Workout Drawer (`TrackHabitDrawer`)**: Spring-animated mode switcher between **Gym Workout** and **Quick Note** (auto-selected for `Fitness` / `Workout` habits).
- **Progressive Overload Engine (`lib/workout-progression.ts`)**:
  - Streak maintained (≤ 7 days since last session): suggests **+2.5 kg** progressive overload.
  - Break > 7 days: suggests a **-10% safety deload** to protect joints and CNS.
  - One-tap **Apply** button populates set targets across an exercise.
- **Live Session Metrics**: Real-time total volume (kg), completed sets, duration, intensity (`low` / `medium` / `high`), goal, and estimated calories burned.
- **Strength Analytics Showcase (`GymShowcaseSection`)**:
  - KPI bento grid (Sessions, Total Volume, Calories Burned, Training Time).
  - Interactive Volume & Calories trend chart (`Recharts`).
  - **PRs & Next Targets** leaderboard with Epley estimated 1RM.
  - Expandable session history feed showing every exercise and set.
- **Inline Summaries**: Completed workout rows display volume/sets/kcal pills directly in the habit list and weekly summary card (`HealthStatusCard`).

### Analytics & Reporting
- **Premium Analytics Dashboard**: Completion rates, streaks, personal bests, heatmaps, weekday patterns, gym progression, and daily/monthly body weight charts.
- **Executive Performance Report**: Printable/shareable summary view with milestones and real aggregated metrics.
- **Achievements System**: Tiered achievement badges across streak, completion, consistency, and fitness categories with celebration feedback.

### Hardened Admin Console
- **DB-Only Admin Credentials**: Admin accounts are stored strictly in MongoDB — zero hardcoded credentials or `.env` admin identifiers.
- **Role-Based Access Control (RBAC)**: `super_admin`, `admin`, `manager`, `editor`, and `viewer` roles enforced server-side.
- **Two-Factor Authentication (TOTP)**: QR setup wizard with RFC 6238 verification and **SHA-256 hashed** single-use backup codes.
- **Session Management**: Server-side sessions with 15-minute access tokens, 30-minute inactivity timeout, 24-hour absolute lifetime, cross-admin revocation protection, and automatic revocation of other sessions on password change.
- **Strict PII Masking**: Emails, usernames, phone numbers, and IP addresses are masked across admin API responses and audit logs.
- **Immutable Audit Logs**: Append-only `audit_logs` collection recording security and mutation events.
- **Operational Visibility**: System health metrics, rate-limit lockout visibility, and active session controls.

### Optional WhatsApp Integration
- API-only integration (no background scheduler or auto-connect on startup).
- Session status endpoints are strictly read-only; QR/connect actions occur only via explicit authenticated `POST` requests.
- Incoming webhooks require constant-time verification via `WHATSAPP_WEBHOOK_SECRET`.
- The optional Python sidecar (`whatsapp_server.py`) runs separately when using the `whatsapp-web` provider.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Framework** | Next.js `16.5.3` (App Router, Rust **Turbopack**, SWC) |
| **UI & Styling** | React `19.3.1`, TypeScript `5.9.3`, Tailwind CSS `3.4.19`, Framer Motion `12.43.0`, Lucide Icons |
| **Data & Charts** | MongoDB, Mongoose `9.13.6`, TanStack React Query `5`, Recharts `3.11.3`, Zustand `5` |
| **Interactions** | `@dnd-kit/core`, `@dnd-kit/sortable`, `canvas-confetti`, `react-hot-toast` |
| **Security & Auth** | `argon2`, `bcryptjs`, `jsonwebtoken`, `zod`, `qrcode`, Web Crypto (Edge proxy), CSRF double-submit cookies |
| **Tooling** | ESLint `10` + `eslint-config-next` `16`, GitHub Actions CI/CD |

---

## Prerequisites

- **Node.js** `20+` (tested on `v24.22.3`)
- **npm** `10+`
- **MongoDB** (local instance or MongoDB Atlas)

---

## Quick Start

### 1. Clone and Install
```bash
git clone https://github.com/subish-s/daily-habit-tracker.git
cd daily-habit-tracker
npm ci
```

### 2. Configure Environment Variables
Copy the template and populate required secrets:
```bash
cp .env.example .env.local
```

Generate cryptographically strong secrets (minimum 32 characters each):
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | User access/refresh token signing key (min 32 chars) |
| `ADMIN_JWT_SECRET` | Yes | Admin JWT signing key (min 32 chars) |
| `ENCRYPTION_KEY` | Yes | AES-256 key for encrypting stored PII (min 32 chars) |
| `ADMIN_SETUP_TOKEN` | Recommended | One-time token protecting `/admin/setup` and password resets (min 16 chars) |
| `WHATSAPP_WEBHOOK_SECRET` | If using webhooks | Shared secret for incoming WhatsApp webhook verification |
| `CRON_SECRET` | If using summary/reminder APIs | Shared bearer token for manual trigger endpoints |
| `WHATSAPP_SERVER_URL` | Optional | URL of the optional Python WhatsApp sidecar (default `http://127.0.0.1:8000`) |

> Never commit `.env.local` or `whatsapp_sessions/` — both are excluded by `.gitignore`.

### 3. Ensure Database Indexes (Idempotent)
Safe to run multiple times; never drops data or collections:
```bash
set -a && source .env.local && set +a
npm run ensure-indexes
```

### 4. Start Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

---

## Admin Setup, Password Policy & Login

Admin accounts live **exclusively in MongoDB**.

### Password Policy
- Minimum **14 characters**
- Must include **uppercase**, **lowercase**, **number**, and **special symbol** (or a **20+ character** passphrase)
- Rejected if present in the common breached-password blocklist

### First-Time Admin Creation

- **Option A — Web UI:** Visit `/admin/setup` while no admin exists in MongoDB. Provide your email, password, and `ADMIN_SETUP_TOKEN` (if configured).
- **Option B — CLI:**
  ```bash
  set -a && source .env.local && set +a
  npm run bootstrap-admin
  # or non-interactive:
  npm run bootstrap-admin -- --email admin@example.com --password 'YourStrong#Password14'
  ```

### Promote an Admin to `super_admin`
```bash
set -a && source .env.local && set +a
npm run promote-super-admin -- --email admin@example.com
```

### Login
1. Visit `/admin/login`.
2. Enter your admin email and password (plus your 6-digit TOTP code or backup code if 2FA is enabled).
3. On first login, enable **2FA** under `/admin/settings` and securely store your backup codes.

### Password Reset
- **Web UI:** `/admin/password` (requires `ADMIN_SETUP_TOKEN`)
- **CLI:**
  ```bash
  set -a && source .env.local && set +a
  npm run reset-admin-password -- --email admin@example.com --password 'NewStrong#Password14' --token "$ADMIN_SETUP_TOKEN"
  ```
- **Logged in:** Update directly in `/admin/settings` (automatically revokes all other active admin sessions).

---

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production bundle using Rust-based **Turbopack** |
| `npm start` | Start production server |
| `npm run typecheck` | Run TypeScript type check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint flat config (`eslint .`) |
| `npm run ensure-indexes` | Create/sync MongoDB indexes idempotently |
| `npm run bootstrap-admin` | Create the first admin account in MongoDB |
| `npm run promote-super-admin` | Promote an existing admin to `super_admin` |
| `npm run reset-admin-password` | Reset an admin password using `ADMIN_SETUP_TOKEN` |
| `npm run clear-admin` | Clear admin accounts (requires `ADMIN_SETUP_TOKEN`) |
| `npm run deploy` | Build and deploy pages via Wrangler |

---

## Key API Routes

### System
- `GET /api/health` — Public liveness/readiness probe (pings MongoDB; exposes no secrets or internal counts)

### Authentication (Users)
- `POST /api/auth/register` — Register a new user
- `POST /api/auth/login` — Sign in with email/username
- `POST /api/auth/logout` — Clear session cookies
- `POST /api/auth/refresh` — Rotate session token
- `GET /api/auth/me` — Current authenticated user
- `GET /api/auth/csrf` — Issue CSRF token

### Habits, Logs & Analytics
- `GET / POST /api/habits` — List or create habits
- `GET / PUT / DELETE /api/habits/[id]` — Manage a habit
- `POST /api/habits/reorder` — Persist drag-and-drop order
- `GET / POST /api/logs` — Fetch range logs or upsert completion & `workoutData`
- `GET /api/analytics` — Completion stats, streaks, heatmaps, weight history, and live `workoutStats` (volume, calories, PRs, recent sessions)
- `GET /api/achievements` — Achievement unlock states & points
- `GET / POST /api/user/profile`, `/api/user/weight` — Profile and body weight check-ins

### Admin (Protected by JWT + Session + RBAC + CSRF)
- `POST /api/admin/setup`, `POST /api/admin/login`, `POST /api/admin/logout`, `GET /api/admin/status`
- `POST /api/admin/password` — Token-verified password reset
- `POST /api/admin/account/password` — Authenticated password change (revokes other sessions)
- `POST /api/admin/account/2fa/setup`, `POST /api/admin/account/2fa/verify` — TOTP 2FA setup
- `GET /api/admin/sessions`, `POST /api/admin/sessions/revoke` — Active session management
- `GET / POST / PATCH /api/admin/team` — Admin team & RBAC management (`super_admin` for mutations)
- `GET / PATCH /api/admin/users` — Paginated, masked user directory (batched `$group` aggregations)
- `GET / PUT / PATCH / DELETE /api/admin/users/[id]` — Detailed stats, lockout clear, suspend, theme, delete
- `POST /api/admin/users/[id]/reset-password` — Admin-initiated user password reset
- `GET /api/admin/stats` — Platform metrics & sanitized audit logs
- `GET /api/admin/health` — Authenticated onboarding & encryption checklist

---

## Project Structure

```text
daily-habit-tracker/
├── app/
│   ├── (auth)/              # Login & registration pages
│   ├── admin/               # Admin dashboard, users, team, settings, setup
│   ├── api/                 # REST API routes (auth, habits, logs, analytics, admin, health)
│   ├── dashboard/           # User dashboard, habits, analytics, reports, achievements
│   ├── error.tsx            # App Router error boundary
│   ├── global-error.tsx     # Root error boundary
│   ├── robots.ts            # Disallows indexing /admin, /dashboard, /api
│   └── globals.css          # Global styles
├── components/              # Reusable UI, TrackHabitDrawer, GymShowcaseSection, admin widgets
├── context/                 # App, Theme, and HiddenMode React contexts
├── hooks/                   # Responsive, shortcuts, and achievement hooks
├── lib/
│   ├── models/              # Mongoose schemas & compound indexes
│   ├── store/               # Zustand admin store
│   ├── validations/         # Zod request schemas
│   ├── admin-*.ts           # Admin auth, session, setup, RBAC & CSRF middleware
│   ├── pii.ts               # Encryption/masking helpers & escapeRegex
│   ├── security.ts          # AES-256 helpers, validation, timingSafeEqualString
│   └── workout-progression.ts # Progressive overload & calorie estimation engine
├── scripts/                 # Admin CLI scripts & ensure-indexes.ts
├── types/                   # Shared TypeScript interfaces
├── proxy.ts                 # Next.js proxy middleware for /admin routes
├── server.js                # Custom Node server with graceful SIGTERM/SIGINT shutdown
└── .github/workflows/       # CI verification (audit, typecheck, build) & gated SSH deploy
```

---

## Security Highlights

- **Password hashing**: `argon2` for users, `bcryptjs` (cost 12) for admins, constant-time dummy verification on login to prevent timing-based enumeration.
- **Transport & headers**: HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and CSP configured in `next.config.js` and `proxy.ts`.
- **Input safety**: Zod validation, `mongoose.isValidObjectId` checks, regex escaping (`escapeRegex`), pagination clamps, and strict `sortBy` allowlists.
- **Cookies**: `HttpOnly`, `SameSite=Strict`, and `Secure` in production.
- **Webhook & cron auth**: Fail-closed constant-time verification via `WHATSAPP_WEBHOOK_SECRET` and `CRON_SECRET`.
- **Zero dependency vulnerabilities**: Verified via `npm audit`.

---

## CI/CD & Deployment

GitHub Actions (`.github/workflows/deploy.yml`) enforces a `verify` gate before deploying:
1. `npm ci`
2. `npm audit --audit-level=high`
3. `npm run typecheck`
4. `npm run build`
5. On pass: SSH deploy with `set -euo pipefail`, `git pull --ff-only`, `npm ci`, `npm run typecheck`, `npm run build`, `pm2 reload habit-tracker`, and live `/api/health` smoke check.

`server.js` supports graceful shutdown on `SIGTERM` and `SIGINT` with a 10-second force-exit safeguard.

---

## License

This project is licensed under the [MIT License](LICENSE).
