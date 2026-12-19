#!/usr/bin/env bash
set -euo pipefail

DEPLOYPATH="${1:-$HOME/api.jajarent.com/}"
DEPLOY_COMMIT="${2:-unknown}"

# Ensure DEPLOYPATH always ends with a single slash
DEPLOYPATH="${DEPLOYPATH%/}/"
APP_REL="${DEPLOYPATH#$HOME/}"
APP_REL="${APP_REL%/}"

VENV_ACTIVATE="${CPANEL_VENV_ACTIVATE:-}"

if [ -z "$VENV_ACTIVATE" ]; then
  VENV_ACTIVATE="$(ls -1 "$HOME"/virtualenv/"$APP_REL"/*/bin/activate 2>/dev/null | sort -V | tail -n 1 || true)"
fi

if [ -z "$VENV_ACTIVATE" ] && [ -f "${DEPLOYPATH}.venv/bin/activate" ]; then
  VENV_ACTIVATE="${DEPLOYPATH}.venv/bin/activate"
fi

if [ -z "$VENV_ACTIVATE" ] || [ ! -f "$VENV_ACTIVATE" ]; then
  echo "ERROR: Could not find cPanel Python virtualenv under $HOME/virtualenv/${APP_REL}/*/bin/activate (or ${DEPLOYPATH}.venv/bin/activate)." >&2
  echo "Create the Python application in cPanel -> Setup Python App (Application root: ${APP_REL}) before deploying." >&2
  exit 1
fi

echo "Activating virtualenv: $VENV_ACTIVATE"
# shellcheck source=/dev/null
source "$VENV_ACTIVATE"

cd "$DEPLOYPATH"

echo "Installing Python dependencies from requirements.txt..."
python -m pip install --disable-pip-version-check --no-input -r requirements.txt

echo "Ensuring base tables exist..."
python -m app.deploy_tasks --init-tables

echo "Running Alembic migrations..."
alembic upgrade head

echo "Seeding idempotent reference catalog data..."
python -m app.deploy_tasks --seed-reference

echo "Verifying Passenger WSGI entrypoint..."
python -c "import passenger_wsgi; assert callable(passenger_wsgi.application)"

echo "Triggering Phusion Passenger restart..."
mkdir -p "${DEPLOYPATH}tmp"
touch "${DEPLOYPATH}tmp/restart.txt"

printf '{"commit":"%s","deployed_at":"%s"}\n' "$DEPLOY_COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "${DEPLOYPATH}tmp/deploy-status.json"
echo "Deployment complete for commit ${DEPLOY_COMMIT}."
