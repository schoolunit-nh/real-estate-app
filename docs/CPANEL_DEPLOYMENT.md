# cPanel Git + SSH Deployment Guide (JajaRent)

This guide covers deploying **both** the React/Vite static frontend (`jajarent.com`) and the Python FastAPI backend (`api.jajarent.com`) to the same cPanel account (`jajarent`, home directory `/home/jajarent`) using **GitHub Actions + Git Version Control + SSH**.

## Architecture

```mermaid
flowchart LR
    A["Push to main (GitHub)"] --> B["GitHub Actions: verify job"]
    B -->|"pytest / unittest + passenger_wsgi check"| C["Backend verified"]
    B -->|"npm ci + lint + build (Node 22)"| D["Static frontend/dist + .htaccess"]
    C & D --> E["GitHub Actions: deploy job (SSH)"]
    E -->|"rsync over SSH"| F["/home/jajarent/public_html/ (jajarent.com)"]
    E -->|"git push over SSH"| G["/home/jajarent/repositories/real-estate-app"]
    G -->|"post-receive hook"| H[".cpanel.yml"]
    H --> I["rsync ./backend/ -> /home/jajarent/api.jajarent.com/"]
    I --> J["scripts/cpanel_deploy.sh (pip + tables + alembic + seed + restart)"]
    J --> K["Phusion Passenger (api.jajarent.com)"]
```

- **Frontend (`jajarent.com`)**: Built as static files in GitHub Actions (Node 22) and synced directly to `/home/jajarent/public_html/` over SSH with `rsync`. Apache serves React Router routes via `frontend/public/.htaccess`.
- **Backend (`api.jajarent.com`)**: Deployed via cPanel **Git™ Version Control** -> `.cpanel.yml` -> `backend/scripts/cpanel_deploy.sh`, wrapped with `a2wsgi.ASGIMiddleware` inside `backend/passenger_wsgi.py` for **Phusion Passenger**.

> [!IMPORTANT]
> The repository uses `.gitattributes` to force **LF (`\n`)** line endings on `*.sh`, `.cpanel.yml`, `.htaccess`, and `.github/workflows/*.yml`. Keep LF line endings when editing those files on Windows so Linux `/bin/bash` and cPanel parse them cleanly.

---

## One-Time cPanel Setup

### 1. Create the `api.jajarent.com` subdomain
1. In cPanel, open **Domains → Domains → Create A New Domain**.
2. Set **Domain** to `api.jajarent.com`.
3. **Uncheck** *Share document root (`/home/jajarent/public_html`) with "jajarent.com"*.
4. Set **Document Root** to `/home/jajarent/api.jajarent.com`.
5. Click **Submit**.

### 2. Issue SSL/TLS certificates (fix the self-signed cert warning)
Your cPanel currently shows a **Self-signed certificate** warning for `jajarent.com`.
1. Open **Security → SSL/TLS Certificates** (or **SSL/TLS Status**).
2. Run **AutoSSL** to issue free Let's Encrypt / Sectigo certificates covering:
   - `jajarent.com`
   - `www.jajarent.com`
   - `api.jajarent.com`
3. Wait until all three show a valid green certificate before running the live HTTPS smoke tests.

### 3. Create the PostgreSQL database
Your cPanel includes **PostgreSQL Databases** and **PostgreSQL Database Wizard**:
1. Open **Databases → PostgreSQL Database Wizard**.
2. Create a database (e.g. `jajarent_prod`).
3. Create a database user (e.g. `jajarent_app`) with a strong password.
4. Grant **ALL PRIVILEGES** on the database to the user.
5. Build your `REALESTATE_DATABASE_URL`:
   ```env
   REALESTATE_DATABASE_URL=postgresql+psycopg://jajarent_app:<URL_ENCODED_PASSWORD>@localhost:5432/jajarent_prod
   ```
   > **Special characters:** URL-encode characters like `@` (`%40`), `#` (`%23`), `/` (`%2F`), or `:` (`%3A`) in the password. `backend/alembic/env.py` already escapes `%` as `%%` for Alembic's INI parser.
   >
   > *(Alternative: if you prefer a managed database like Supabase or Neon, paste that `postgresql+psycopg://...` URL here instead.)*

### 4. Create the Python App in cPanel
1. Open **Software → Setup Python App → Create Application**.
2. Configure:
   - **Python version**: `3.12` (or `3.11` / `3.13` — the repo supports `>=3.11`).
   - **Application root**: `api.jajarent.com` (maps to `/home/jajarent/api.jajarent.com`).
   - **Application URL**: `api.jajarent.com` (leave the path box blank).
   - **Application startup file**: `passenger_wsgi.py`.
   - **Application Entry point**: `application`.
   - **Passenger log file**: `logs/passenger.log`.
3. Click **Create**. This creates the virtualenv under `/home/jajarent/virtualenv/api.jajarent.com/<version>/`.

### 5. Create the production `.env` file
Open **Advanced → Terminal** (or SSH) and create `/home/jajarent/api.jajarent.com/.env`:

```bash
mkdir -p ~/api.jajarent.com/logs ~/api.jajarent.com/tmp ~/api.jajarent.com/uploads
cat <<'EOF' > ~/api.jajarent.com/.env
# Database
REALESTATE_DATABASE_URL=postgresql+psycopg://jajarent_app:<URL_ENCODED_PASSWORD>@localhost:5432/jajarent_prod
REALESTATE_DB_POOL_MODE=queue
REALESTATE_RUN_STARTUP_DB_TASKS=false
REALESTATE_ECHO_SQL=false

# Local uploads directory (preserved across deploys by rsync --exclude='uploads/')
REALESTATE_UPLOADS_DIR=/home/jajarent/api.jajarent.com/uploads

# CORS (strict production frontend origins)
REALESTATE_CORS_ORIGINS=["https://jajarent.com","https://www.jajarent.com"]
REALESTATE_CORS_ALLOW_CREDENTIALS=true

# Application metadata
REALESTATE_APP_NAME=JajaRent Real Estate API
REALESTATE_APP_VERSION=2.0.0
REALESTATE_SEED_DEMO_DATA=false

# Optional: Resend email notifications
REALESTATE_RESEND_API_KEY=
REALESTATE_RESEND_FROM_EMAIL=notifications@jajarent.com

# Optional: Geocoding (photon | google | mapbox | none)
REALESTATE_GEOCODE_PROVIDER=photon
REALESTATE_GOOGLE_MAPS_API_KEY=
REALESTATE_MAPBOX_TOKEN=

# Paystack (required for paid featured/premium promotions & paid inspections)
REALESTATE_PAYSTACK_SECRET_KEY=
REALESTATE_PAYSTACK_PUBLIC_KEY=
REALESTATE_PAYSTACK_CALLBACK_URL=https://jajarent.com/studio/properties

# Mono Identity Verification (optional; falls back to manual admin review)
REALESTATE_MONO_SECRET_KEY=
REALESTATE_MONO_BASE_URL=https://api.withmono.com

# Optional: Firebase Admin SDK (service account path or single-line JSON)
REALESTATE_FIREBASE_CREDENTIALS_JSON=
EOF
chmod 600 ~/api.jajarent.com/.env
```

> `.cpanel.yml` excludes `.env`, `.env.*`, `.htaccess` (cPanel's CloudLinux Passenger config), `.well-known/`, `cgi-bin/`, `error_log`, `stderr.log`, `uploads/`, `tmp/`, `logs/`, and `*.db`, so future deployments never overwrite your production secrets, Passenger routing, AutoSSL challenges, or user uploads.

### 6. Create the cPanel Git™ Version Control repository
1. Open **Files → Git™ Version Control → Create**.
2. Toggle **Clone a Repository** to **OFF**.
3. Fill in:
   - **Repository Path**: `/home/jajarent/repositories/real-estate-app`
   - **Repository Name**: `real-estate-app`
4. Click **Create**.

### 7. Configure SSH keys for GitHub Actions
On your local machine (or in a terminal):

```bash
ssh-keygen -t ed25519 -C "github-actions-jajarent" -f ~/.ssh/jajarent_cpanel -N ""
```

1. In cPanel, open **Security → SSH Access → Manage SSH Keys → Import Key**.
2. Paste the contents of `~/.ssh/jajarent_cpanel.pub` into the **Public Key** box and click **Import**.
3. Back in **Manage SSH Keys**, find the imported key under *Public Keys*, click **Manage → Authorize**.
4. Fetch your server's host key for `CPANEL_KNOWN_HOSTS` (replace `<HOST>` and `<PORT>`, typically `22` or your host's custom SSH port):
   ```bash
   ssh-keyscan -p <PORT> <HOST>
   ```

### 8. Add GitHub Repository Secrets & Variables
In GitHub, open **Settings → Secrets and variables → Actions**.

#### Secrets
| Name | Value |
| :--- | :--- |
| `CPANEL_SSH_KEY` | Full contents of private key `~/.ssh/jajarent_cpanel` |
| `CPANEL_KNOWN_HOSTS` | Output of `ssh-keyscan -p <PORT> <HOST>` (recommended) |
| `CPANEL_HOST` | Server hostname or IP (`jajarent.com` or `91.204.209.33`) |
| `CPANEL_PORT` | SSH port (defaults to `22` if omitted) |
| `CPANEL_USER` | `jajarent` |

#### Variables (all optional if using the defaults shown)
| Name | Default | Purpose |
| :--- | :--- | :--- |
| `CPANEL_REPO_PATH` | `real-estate-app` | Folder name inside `~/repositories/` |
| `SITE_URL` | `https://jajarent.com` | Frontend URL for HTTP smoke tests |
| `API_URL` | `https://api.jajarent.com` | Backend URL for `/api/health` smoke test |
| `VITE_API_URL` | `https://api.jajarent.com` | Backend base URL baked into frontend build |
| `VITE_CDN_URL` | *(empty)* | Optional CDN base URL for `/uploads/` |
| `VITE_MAP_PROVIDER` | `osm` | `osm` \| `google` \| `mapbox` |
| `VITE_GOOGLE_MAPS_API_KEY` | *(empty)* | Optional Google Maps JS key |
| `VITE_MAPBOX_TOKEN` | *(empty)* | Optional Mapbox token |
| `VITE_FIREBASE_API_KEY` | *(empty)* | Optional FCM Web Push config |
| `VITE_FIREBASE_AUTH_DOMAIN` | *(empty)* | Optional FCM Web Push config |
| `VITE_FIREBASE_PROJECT_ID` | *(empty)* | Optional FCM Web Push config |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | *(empty)* | Optional FCM Web Push config |
| `VITE_FIREBASE_APP_ID` | *(empty)* | Optional FCM Web Push config |
| `VITE_FIREBASE_VAPID_KEY` | *(empty)* | Optional FCM Web Push VAPID key |

---

## Deploying & Verifying

Push to `main` (or run **Actions → Verify and Deploy to cPanel → Run workflow** manually).

The workflow automatically:
1. Installs backend requirements, verifies `passenger_wsgi.application` is callable, and runs `python -m unittest discover -s tests`.
2. Checks `bash -n backend/scripts/cpanel_deploy.sh`.
3. Runs `npm ci`, `npm run lint`, and `npm run build` for `frontend/` and uploads `frontend/dist` (including `.htaccess`).
4. Syncs `frontend/dist/` to `/home/jajarent/public_html/` over SSH and writes `.deploy-status.json`.
5. Pushes `HEAD:refs/heads/main` to `ssh://jajarent@<HOST>:<PORT>/home/jajarent/repositories/real-estate-app`, triggering `.cpanel.yml` -> `backend/scripts/cpanel_deploy.sh`:
   - Finds & activates the cPanel Python virtualenv.
   - Runs `pip install -r requirements.txt`.
   - Runs `python -m app.deploy_tasks --init-tables` (creates base tables safely on empty DBs since the earliest Alembic revision is a no-op).
   - Runs `alembic upgrade head`.
   - Runs `python -m app.deploy_tasks --seed-reference` (seeds Nigeria locations & amenities only — never demo users).
   - Verifies `passenger_wsgi.application` imports cleanly.
   - Touches `tmp/restart.txt` to reload Phusion Passenger and writes `tmp/deploy-status.json`.
6. Polls `~/api.jajarent.com/tmp/deploy-status.json` for the commit SHA and runs live checks on:
   - `https://api.jajarent.com/api/health` (must return `{"status":"ok", ...}`)
   - `https://jajarent.com/`
   - `https://jajarent.com/login`

### Optional: Deploy static frontend from your local machine
If you ever want to push a local frontend build directly:

```bash
cd frontend
VITE_API_URL=https://api.jajarent.com npm run build
rsync -rlvz --delete --no-perms --omit-dir-times \
  --exclude='.well-known/' --exclude='cgi-bin/' --exclude='error_log' \
  --exclude='.htaccess.bak' --exclude='api.jajarent.com/' \
  -e "ssh -i ~/.ssh/jajarent_cpanel -p <PORT>" \
  dist/ jajarent@<HOST>:/home/jajarent/public_html/
```

---

## Troubleshooting

- **Check cPanel Git deploy log** (when `.cpanel.yml` fails or times out):
  ```bash
  ls -t ~/.cpanel/logs/vc_* | head -n 1 | xargs tail -n 100
  ```
- **Check Passenger runtime log** (when `api.jajarent.com` returns 500/503):
  ```bash
  tail -n 100 ~/api.jajarent.com/logs/passenger.log
  ```
- **Manually trigger a backend redeploy / restart**:
  ```bash
  cd ~/repositories/real-estate-app
  /bin/bash ~/api.jajarent.com/scripts/cpanel_deploy.sh ~/api.jajarent.com/ "$(git rev-parse HEAD)"
  ```
- **WebSockets on shared cPanel (Phusion Passenger / WSGI)**:
  Phusion Passenger on shared cPanel serves **WSGI** (via `a2wsgi`), so raw WebSocket upgrade requests (`/ws/inquiries/...`) are not natively supported on shared hosting. The frontend chat hook (`frontend/src/hooks/useInquirySocket.ts`) already falls back automatically to the REST endpoint (`POST /api/inquiries/{thread_id}/messages`), so messaging continues to work without changes. If you later need instant push WebSockets, move the backend to a VPS/container host running Uvicorn/Gunicorn with ASGI workers.
- **Note on local `backend/.env` when running tests**:
  Running `python -m unittest discover -s tests` locally picks up `backend/.env` if present (for example, a live `REALESTATE_MAPBOX_TOKEN` can cause `test_geocoder.py` assertions expecting the default `photon` fallback to differ). GitHub Actions runs cleanly without `backend/.env`.
