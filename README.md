# JajaRent - Nigeri-n Real Estate Platform

A modern, architectural Nigerian real estate marketplace and multi-role management platform built with **React 19 + TypeScript + Tailwind CSS v4** and **FastAPI + SQLModel**.

serchable reeaste and sharable realeastate

## future implementations
https://pusher.com/ for websockets??
add it as a toggle btw that and

## Highlights

- **Tailwind CSS v4** (`@tailwindcss/vite` + CSS-first `@theme` tokens in `frontend/src/index.css`):
  - **Public Marketplace**: Editorial Light Monochrome design inspired by modern architectural studios (`#FFFFFF` / `#F6F6F3` / `#0A0A0A`).
  - **Role Dashboards**: Arden-inspired frosted-glass bento widgets (`backdrop-blur-xl`) on neutral stone (`#EFEFE9`).
- **Universal Searchable Comboboxes**: Every dropdown/popup selector across search bars, property editors, partner pickers, RBAC tables, and Buyer Ledger filters uses custom accessible `<Combobox />` / `<MultiCombobox />` components (zero native `<select>` tags).
- **Backend-Driven RBAC (`admin`, `landlord`, `agent`, `customer`)**: Enforced on FastAPI via `require_permission(...)` and served dynamically to the frontend via `GET /api/auth/rbac`.
- **Property Draft & Admin Review Pipeline**: Uploaders (`landlord` / `agent`) create `draft` listings, link each other, and submit for Admin review. Only `published` (and `reserved`) listings appear publicly, and editing a `published` property automatically moves it back to `pending_review` until Admin re-approves.
- **Nigerian Domain Features**: `â‚¦` (NGN) fee breakdowns (base + agency + legal + caution + service charge), State â†’ City â†’ Area locations, Title Document verification (`C of O`, `Governor's Consent`, `Deed of Assignment`), Inspection scheduling, and live WebSocket property inquiry chat.
- **Admin Buyer & Tenant Ledger ("Who Bought What")**: Customers place offers; Agents/Landlords mark offline payments as `payment_pending_verification`; Admins finalize deals into the immutable Buyer Ledger or log direct offline sales/rentals.

## Running Locally

### Backend
```bash
cd backend
.venv\Scripts\activate
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

## Local Development Demo Seeding

Demo accounts are **disabled by default** (`REALESTATE_SEED_DEMO_DATA=false`) so production deployments never expose default passwords. For local development only, set `REALESTATE_SEED_DEMO_DATA=true` in `backend/.env`.

---

## Environment Setup

Copy the example templates before configuring environment variables:
- **Monorepo reference**: [`.env.example`](.env.example)
- **Backend (`REALESTATE_*`)**: copy [`backend/.env.example`](backend/.env.example) to `backend/.env`
- **Frontend (`VITE_*`)**: copy [`frontend/.env.example`](frontend/.env.example) to `frontend/.env`

---

## Third-Party Services & Production API Keys

Local development runs out-of-the-box with zero paid keys (SQLite, OpenStreetMap, Photon, local `/uploads`, and simulated notification logs). For **production**, configure the following third-party services and API keys:

| Service | Purpose | Required Env Var(s) | Dev Fallback vs. Production Recommendation |
| :--- | :--- | :--- | :--- |
| **PostgreSQL (+ PostGIS)** | Primary relational & geospatial database | `REALESTATE_DATABASE_URL` | **Dev**: SQLite (`sqlite:///./realestate.db`)<br>**Prod**: Managed PostgreSQL (Neon, Supabase, AWS RDS, or Railway) |
| **Object Storage + CDN** | Property photography, payment proofs & title certificates | *(Infra: S3 / R2 bucket & CDN URL)* | **Dev**: Local `backend/uploads` (`REALESTATE_UPLOADS_DIR`)<br>**Prod**: Cloudflare R2 or AWS S3 + CloudFront so media survives container restarts |
| **Resend** | Transactional emails (cancellation apologies, priority rebook, search alerts, ops notices) | `REALESTATE_RESEND_API_KEY`<br>`REALESTATE_RESEND_FROM_EMAIL` | **Dev**: Simulated & logged in `NotificationDeliveryLog`<br>**Prod**: Verified domain + API key from [resend.com](https://resend.com) |
| **Firebase Cloud Messaging (FCM)** | Official Web Push notifications (viewing alerts, review prompts, priority rebooking) | `REALESTATE_FIREBASE_CREDENTIALS_JSON`<br>`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY` | **Dev**: Skipped cleanly if unconfigured<br>**Prod**: Firebase Console service account JSON + Web App VAPID key |
| **Map Provider** | Interactive Results Split Map & *"Where you'll be"* listing map | `VITE_MAP_PROVIDER` (`osm` \| `google` \| `mapbox`)<br>`VITE_GOOGLE_MAPS_API_KEY` or `VITE_MAPBOX_TOKEN` | **Dev/Default**: `osm` (Leaflet + OpenStreetMap, free, no key)<br>**Prod**: Google Maps JS API or Mapbox GL tiles (auto-falls back to OSM â†’ List View on failure) |
| **Geocoding / Places Autocomplete** | All-Nigeria street, estate & landmark lookup (`GET /api/catalog/places`), cached in `GeocodeCache` | `REALESTATE_GEOCODE_PROVIDER` (`photon` \| `google` \| `mapbox` \| `none`)<br>`REALESTATE_GOOGLE_MAPS_API_KEY` or `REALESTATE_MAPBOX_TOKEN` | **Dev/Default**: `photon` (free OSM Photon bounded to Nigeria)<br>**Prod**: Google Geocoding API or Mapbox Geocoding API for highest Nigerian estate/street accuracy |
| **Monitoring & Edge Protection** *(Recommended)* | Error tracking, rate limiting & WAF | *(Infra: `SENTRY_DSN`, `REDIS_URL`)* | **Prod**: Sentry (FastAPI + React SDKs) + Cloudflare WAF / Redis rate limiting |

---

## Paystack & Mono Setup (Required for Paid Promotions & Automated KYC)

### 1. Paystack (Paid Featured / Premium Sale Promotions)
Rentals, shortlets, and basic sale listings are **free**. Paid **Featured Sale** (`₦25,000 / 30 days`) and **Premium Sale** (`₦50,000 / 60 days`) promotions require a live or test **Paystack** account (there is no demo bypass; unconfigured servers return a `503` error).

1. Create an account at [dashboard.paystack.com](https://dashboard.paystack.com) and copy your **Secret Key** and **Public Key** from **Settings → API Keys & Webhooks**.
2. Set the following variables in `backend/.env`:
   ```env
   REALESTATE_PAYSTACK_SECRET_KEY=sk_live_or_test_xxxxxxxxxxxxx
   REALESTATE_PAYSTACK_PUBLIC_KEY=pk_live_or_test_xxxxxxxxxxxxx
   REALESTATE_PAYSTACK_CALLBACK_URL=https://jajarent.com/studio/properties
   ```
3. In the Paystack Dashboard, set your **Webhook URL** to:
   `https://<your-api-domain>/api/payments/paystack/webhook`

### 2. Mono Identity Verification (Advertiser KYC)
Advertiser KYC attempts automated identity verification via **Mono** (`NIN`, `BVN`, `Passport`, `Driver's License`, `CAC`). If Mono is unconfigured or fails, submissions automatically enter **manual admin review** (with a 3-business-day notice to the advertiser).

Set in `backend/.env`:
```env
REALESTATE_MONO_SECRET_KEY=live_sk_xxxxxxxxxxxxx
REALESTATE_MONO_BASE_URL=https://api.withmono.com
```

See [`docs/ARCHITECTURE_AND_API_STRATEGY.md`](docs/ARCHITECTURE_AND_API_STRATEGY.md) for the full technology stack, database ERD, hosting plan, and mobile app integration strategy.

---

## Deploying to cPanel (Git + SSH)

See [`docs/CPANEL_DEPLOYMENT.md`](docs/CPANEL_DEPLOYMENT.md) for the complete step-by-step setup and GitHub Actions deployment workflow (static React/Vite frontend in `public_html/` + FastAPI Python App via Phusion Passenger on `api.jajarent.com`).

---

####
we need passlib with argon2 not just argon2
we need to move the routes to it's own file
why s auth route not in route folder in the b.e
<!-- should regular users see admins?? -->
some endpoints are connected to the frontend.

play:
https://uxplanet.org/redesigning-airbnbs-mobile-app-6df477b633fd
