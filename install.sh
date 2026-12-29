#!/usr/bin/env bash
# One-command VPS install (Docker):
#   curl -fsSL https://raw.githubusercontent.com/siddhantpashte123-hub/token-cheaker-dc/main/install.sh | bash
# Or, if you already cloned the repo:  ./install.sh
# Optional env: PORT=8080  (host port, default 8080)
set -euo pipefail

REPO_URL="https://github.com/siddhantpashte123-hub/token-cheaker-dc.git"
APP_DIR="${APP_DIR:-$HOME/token-cheaker-dc}"
export PORT="${PORT:-8080}"

echo "==> Tokencords installer (port $PORT)"

# 1) Docker engine (best-effort install on Debian/Ubuntu)
if ! command -v docker >/dev/null 2>&1; then
  echo "==> Docker not found — installing..."
  if command -v apt-get >/dev/null 2>&1; then
    sudo apt-get update -y
    sudo apt-get install -y ca-certificates curl git
    curl -fsSL https://get.docker.com | sudo sh
  else
    echo "ERROR: Docker is missing and this is not a Debian/Ubuntu system." >&2
    echo "Install Docker manually, then re-run this script." >&2
    exit 1
  fi
fi
command -v git >/dev/null 2>&1 || { sudo apt-get update -y && sudo apt-get install -y git; }

# 2) Get the code (clone fresh, or update an existing checkout)
if [ -d "$APP_DIR/.git" ]; then
  echo "==> Updating existing checkout in $APP_DIR"
  git -C "$APP_DIR" pull --ff-only
else
  echo "==> Cloning into $APP_DIR"
  git clone "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"

# 3) Build + start
echo "==> Building and starting (docker compose)..."
if docker compose version >/dev/null 2>&1; then
  docker compose up -d --build
else
  docker-compose up -d --build
fi

IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo ""
echo "✅ Tokencords is running!"
echo "   Open:  http://${IP:-YOUR_VPS_IP}:$PORT"
echo "   Logs:  cd $APP_DIR && docker compose logs -f"
echo "   Stop:  cd $APP_DIR && docker compose down"
echo ""
echo "Tip: put it behind HTTPS (Caddy/Nginx reverse proxy + cert) before"
echo "checking sensitive tokens — see README.md 'HTTPS on VPS'."
