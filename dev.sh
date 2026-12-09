#!/bin/bash

set -e

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

COMPOSE_FILE="docker-compose.dev.yml"
SERVICES=(
  cms
)

# Đảm bảo file .env tồn tại
if [ ! -f .env ]; then
  echo -e "${YELLOW}📝 .env chưa tồn tại, copy từ .env.example...${NC}"
  cp .env.example .env
fi

# Đảm bảo network chung tồn tại
docker network create cskh-vip-net 2>/dev/null || true

echo -e "${YELLOW}🔄 Pull code mới nhất từ Git...${NC}"
BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "dev")
git pull origin "$BRANCH"

echo -e "${YELLOW}🧱 Build lại các service (không dùng cache)...${NC}"
docker compose -f "$COMPOSE_FILE" build --no-cache "${SERVICES[@]}"

echo -e "${YELLOW}🚀 Khởi động lại các service...${NC}"
# Compose còn nhớ mã container đã mất thì --force-recreate báo "No such container".
docker rm -f cskh_vip_cms >/dev/null 2>&1 || true
docker compose -f "$COMPOSE_FILE" up -d --remove-orphans "${SERVICES[@]}"

echo -e "${GREEN}✅ Done!${NC}"
