#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

STACK_NAME="${STACK_NAME:-cskh_vip_cms}"
IMAGE_NAME="${IMAGE_NAME:-cskh_vip_cms}"
NETWORK_NAME="${NETWORK_NAME:-cskh-vip-net}"
GIT_BRANCH="${GIT_BRANCH:-main}"
KEEP_IMAGES="${KEEP_IMAGES:-3}"

echo "==> [CMS] Deploying $STACK_NAME from $APP_DIR"

if [ ! -f .env ]; then
  cp .env.example .env
  echo "==> Created .env from .env.example"
fi

if [ "${SKIP_GIT_PULL:-0}" != "1" ]; then
  echo "==> Pulling latest code ($GIT_BRANCH)..."
  git fetch origin "$GIT_BRANCH"
  git pull --ff-only origin "$GIT_BRANCH"
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo 'nogit')"
TIMESTAMP="$(date +%Y%m%d%H%M%S)"
export IMAGE_TAG="${GIT_SHA}-${TIMESTAMP}"

echo "==> Ensuring Docker Swarm and overlay network ($NETWORK_NAME)..."
if [ "$(docker info --format '{{.Swarm.LocalNodeState}}')" != "active" ]; then
  docker swarm init --advertise-addr 127.0.0.1
fi
docker network inspect "$NETWORK_NAME" >/dev/null 2>&1 || \
  docker network create --driver overlay --attachable "$NETWORK_NAME"

echo "==> Building image ${IMAGE_NAME}:${IMAGE_TAG} (VITE_API_BASE_URL=${VITE_API_BASE_URL:-})..."
DOCKER_BUILDKIT=1 docker build \
  --pull \
  --build-arg "VITE_API_BASE_URL=${VITE_API_BASE_URL:-https://api.cskhvip.app}" \
  -t "${IMAGE_NAME}:${IMAGE_TAG}" \
  -t "${IMAGE_NAME}:latest" \
  .

echo "==> Deploying stack $STACK_NAME (image tag: ${IMAGE_TAG})..."
docker stack deploy --detach=false --prune -c docker-compose.yml "$STACK_NAME"

echo "==> Current service status:"
docker stack services "$STACK_NAME"

echo "==> Cleaning old ${IMAGE_NAME} images (keeping latest ${KEEP_IMAGES})..."
docker images "${IMAGE_NAME}" --format '{{.Repository}}:{{.Tag}}' \
  | grep -v ':latest$' \
  | grep -v ":${IMAGE_TAG}$" \
  | tail -n +"$((KEEP_IMAGES))" \
  | xargs -r docker rmi >/dev/null 2>&1 || true

echo "==> [CMS] Deploy completed successfully (${IMAGE_NAME}:${IMAGE_TAG})!"
