#!/usr/bin/env bash
# 클라우드 서버(Ubuntu 22.04/24.04, 네이버 클라우드·AWS 등)에서 한 번만 실행:  bash setup.sh <공공데이터포털_인증키(Decoding)>
set -euo pipefail
KEY="${1:?사용법: bash setup.sh <인증키> [네이버지도 Client ID] [Client Secret]}"
NMAP_ID="${2:-}"; NMAP_SECRET="${3:-}"
REPO="${REPO:-https://github.com/jyuugoya/ev-blindspot.git}"
APP="$HOME/app"
RUN_USER="$(whoami)"
SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO=sudo

# 1GB 메모리 서버에서 빌드가 멈추지 않게 스왑 2GB
if ! swapon --show | grep -q /swapfile; then
  $SUDO fallocate -l 2G /swapfile && $SUDO chmod 600 /swapfile && $SUDO mkswap /swapfile && $SUDO swapon /swapfile
  echo '/swapfile none swap sw 0 0' | $SUDO tee -a /etc/fstab
fi
$SUDO timedatectl set-timezone Asia/Seoul

# 이전 실행에서 nginx 설치가 반쯤 실패했으면 먼저 정리
[ -f /etc/nginx/sites-available/default ] && $SUDO sed -i '/listen \[::\]/d' /etc/nginx/sites-available/default
$SUDO dpkg --configure -a || true

curl -fsSL https://deb.nodesource.com/setup_22.x | $SUDO bash -
$SUDO apt-get install -y nodejs git
# IPv6가 꺼진 서버(네이버 클라우드 등)에서는 nginx 기본 설정의 [::]:80 때문에 설치가 실패함 → IPv6 줄 제거 후 마무리
$SUDO apt-get install -y nginx || true
$SUDO sed -i '/listen \[::\]/d' /etc/nginx/sites-available/default 2>/dev/null || true
$SUDO dpkg --configure -a

[ -d "$APP" ] || git clone "$REPO" "$APP"
cd "$APP" && git pull
npm ci
npm run build

$SUDO tee /etc/ev-blindspot.env >/dev/null <<ENV
DATA_GO_KR_KEY=$KEY
DB_PATH=$APP/data/ev.db
NODE_NO_WARNINGS=1
NAVER_MAP_ID=$NMAP_ID
NAVER_MAP_SECRET=$NMAP_SECRET
ENV
$SUDO chmod 600 /etc/ev-blindspot.env

for f in ev-web.service ev-collect.service ev-collect.timer; do
  sed -e "s#/home/ubuntu/app#$APP#g" -e "s#^User=ubuntu#User=$RUN_USER#" "deploy/$f" | $SUDO tee "/etc/systemd/system/$f" >/dev/null
done
$SUDO cp deploy/nginx.conf /etc/nginx/sites-available/default
$SUDO systemctl daemon-reload
$SUDO systemctl enable --now ev-web.service ev-collect.timer
$SUDO systemctl restart nginx

# 첫 수집 바로 실행 (충전기 목록 → 상태)
$SUDO systemctl start ev-collect.service
sleep 5
journalctl -u ev-collect.service -n 20 --no-pager
echo "완료! 브라우저에서 http://$(curl -s https://checkip.amazonaws.com) 접속 (방화벽/ACG에서 80번 포트 허용 필요)"
