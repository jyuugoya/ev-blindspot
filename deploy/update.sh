#!/usr/bin/env bash
# 코드 수정 후 서버 반영: bash deploy/update.sh
set -euo pipefail
SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO=sudo
cd "$HOME/app" && git pull && npm ci && npm run build && $SUDO systemctl restart ev-web
