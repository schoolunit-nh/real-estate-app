# JajaRent.com - Technical Architecture, Database, Hosting & Mobile App Integration Strategy

## 1. Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Web Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, React Router | Public Marketplace, Studio Workspace, Admin Console, Mobile-First Responsive UI |
| **Backend API** | Python 3.14+, FastAPI, Uvicorn, Pydantic v2 | API-first REST + WebSocket backend (`/api/*`, `/ws/*`, OpenAPI `/docs`) |
| **ORM & Migrations** | SQLModel (SQLAlchemy 2.x) + Alembic | Strongly-typed relational models & PostgreSQL migrations |
| **Database** | SQLite (Local Dev) → Managed PostgreSQL (Production) | Single source of truth for users, properties, offers, ledger, KYC, and chat |
| **Authentication** | Argon2 Password Hashing + Opaque Bearer Session Tokens (`UserSession`) | Stateless-header bearer auth across Web & Mobile apps |
| **Payments** | Paystack (`PaystackService`) | Paid `featured_sale` & `premium_sale` promotions (Rent & Basic Sale remain Free) |
| **Identity KYC** | Mono Identity API (`MonoIdentityProvider`) + Manual Admin Fallback | Automated NIN/BVN/ID verification with 3-business-day manual review fallback |
| **Real-Time & Push** | FastAPI WebSockets + Firebase Cloud Messaging (FCM) + Resend Email | Live inquiry chat, push notifications, and transactional emails |
| **Maps & Geocoding** | Leaflet / Google Maps / Mapbox + Photon/Google/Mapbox Geocoder (`GeocodeCache`) | Interactive property pins, bounding-box search, and Nigerian estate autocomplete |
| **Media Processing** | Pillow WebP Pipeline + Thumbnailer | Optimized responsive property photography & document uploads |

---

## 2. Database Structure (25 Tables)

```mermaid
erDiagram
    User ||--o{ UserSession : "has sessions"
    User ||--o{ AdvertiserKycSubmission : "submits KYC"
    User ||--o{ Property : "creates / manages"
    Property ||--o{ PropertyReviewLog : "moderation history"
    Property ||--o{ Offer : "receives offers"
    Property ||--o{ Inspection : "schedules viewings"
    Property ||--o{ InquiryThread : "inquiries"
    Offer ||--o| Transaction : "closes into ledger"
    InquiryThread ||--o{ InquiryMessage : "real-time chat"
    User ||--o{ SavedProperty : "bookmarks"
    User ||--o{ SearchAlert : "saved searches"
```

### Core Table Groups
- **Identity & Access**: `user`, `usersession`, `advertiserkycsubmission`
- **Listings & Verification**: `property` (tracks `title_document_type`, `title_verification_status`, `listing_tier`, `tier_payment_status`, `status` incl. `suspended`), `propertyreviewlog`, `amenity`, `location`, `geocodecache`
- **Transactions & Viewings**: `offer`, `transaction` (immutable buyer/tenant ledger with full NGN fee breakdown), `inspection`
- **Messaging & Notifications**: `inquirythread`, `inquirymessage`, `notification`, `notificationdeliverylog`, `pushdevicetoken`
- **Discovery & Ops**: `savedproperty`, `searchalert`, `usersearchhistory`, `agentcancellationlog`, `opssettings`, `opsreviewcase`, `review`, `reviewpromptstate`, `reviewdispute`

---

## 3. Hosting Arrangement

- **Web Frontend (`jajarent.com`)**: Deployed on **Vercel Edge CDN** (`vercel.json`) with automatic HTTPS and global caching.
- **Backend API (`api.jajarent.com`)**: Containerized FastAPI service hosted on **Render / Railway / Fly.io / AWS ECS** (or Vercel Serverless), configured with strict `REALESTATE_CORS_ORIGINS=["https://jajarent.com"]`.
- **Database**: Managed **PostgreSQL** (Neon, Supabase, or AWS RDS) via `REALESTATE_DATABASE_URL` and Alembic migrations (`alembic upgrade head`).
- **Media & Document Storage**: **Cloudflare R2 or AWS S3** behind a CDN (`REALESTATE_CDN_BASE_URL`) for property galleries, title scans, and KYC documents.

---

## 4. Shared Backend & Mobile App Integration Strategy

Both the **Web App** and future **iOS / Android Mobile Apps** (React Native or Flutter) connect to the **exact same FastAPI backend**:

1. **Unified Auth**: Mobile apps call `POST /api/auth/login` and `POST /api/auth/register`, storing the `access_token` in SecureStore/Keychain and sending `Authorization: Bearer <token>` on every request.
2. **Typed API Contract**: FastAPI auto-generates an OpenAPI 3.1 schema at `/openapi.json` (and `/docs`), allowing automatic TypeScript/Dart client generation so Web & Mobile stay 100% in sync.
3. **Real-Time Chat & Push**: Mobile apps connect to `/ws/inquiries/{thread_id}` for live messaging and register device tokens via `POST /api/notifications/devices` to receive **Firebase FCM** push notifications alongside the web app.
4. **Consistent Business Rules**: Pricing transparency (`total_initial_ngn`), Paystack promotion checkout, Mono KYC + manual fallback, and property moderation states are enforced centrally on the backend.

---

## 5. Functional Feature Demonstration Script

1. **Clean Security**: Open `/login` - no pre-filled credentials or demo switcher.
2. **Search & Mobile Map**: Search by Intent (`Rent`, `Buy`, `Shortlet`, `Land`), Location, Property Type, and Budget; toggle the floating **Map / List** pill on mobile to use the top map + pull-up listing sheet.
3. **Pricing Transparency & Verification**: Tap any property's **Airbnb-style floating fee tag** (`+ ₦X fees` / `Total upfront`) to inspect Base Rent, Agency, Legal, Caution Deposit, and Service Charge; verify that unverified title documents are clearly labeled **Declared · Unverified** until Admin verification.
4. **Advertiser KYC**: In `/studio/kyc`, submit an ID - Mono runs automated verification and gracefully queues for **3-business-day manual review** in `/admin/kyc` if automated check fails or is unconfigured.
5. **Listing Lifecycle & Paystack Tiers**: In `/studio/properties`, rentals & basic sales are free; clicking **Promote Sale** triggers real **Paystack** checkout (or returns a clear `503` configuration error when keys are not set). Admins can **Approve**, **Request Changes**, **Reject**, **Suspend**, **Restore**, or **Delete** listings from `/admin/reviews` and `/admin/properties`.

