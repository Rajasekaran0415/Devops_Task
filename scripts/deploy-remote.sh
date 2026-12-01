#!/usr/bin/env bash
# Runs ON THE EC2 SERVER (Jenkins copies it there and executes it over SSH).
#   ./deploy-remote.sh <dockerhub_user> <image_tag>   -> deploy a new version
#   ./deploy-remote.sh rollback                       -> go back to the previous version
set -euo pipefail

APP_DIR="/opt/devops-intermediate"
CONTAINER="devops-intermediate"
cd "$APP_DIR"
touch .env

set_var() {  # set_var KEY VALUE  -> create or update a line in .env
  if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
}
get_var() { grep -E "^$1=" .env | head -n1 | cut -d= -f2- || true; }

wait_healthy() {  # wait up to 90 seconds for Docker to report "healthy"
  for i in $(seq 1 30); do
    status=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$CONTAINER" 2>/dev/null || echo missing)
    echo "  health check $i/30: $status"
    [ "$status" = "healthy" ] && return 0
    sleep 3
  done
  return 1
}

start_stack() {
  docker compose pull
  docker compose up -d --no-build --remove-orphans
}

if [ "${1:-}" = "rollback" ]; then
  PREV=$(cat .previous_tag 2>/dev/null || true)
  [ -n "$PREV" ] || { echo "No previous version recorded. Nothing to roll back to."; exit 1; }
  echo "Rolling back to $PREV"
  set_var IMAGE_TAG "$PREV"
  start_stack
  wait_healthy && echo "Rollback finished." || { echo "Rollback container is not healthy."; exit 1; }
  exit 0
fi

DH_USER="${1:?usage: deploy-remote.sh <dockerhub_user> <image_tag>}"
NEW_TAG="${2:?usage: deploy-remote.sh <dockerhub_user> <image_tag>}"
OLD_TAG=$(get_var IMAGE_TAG)

echo "Deploying ${DH_USER}/devops-intermediate:${NEW_TAG} (previous: ${OLD_TAG:-none})"
[ -n "$OLD_TAG" ] && echo "$OLD_TAG" > .previous_tag
set_var DOCKERHUB_USER "$DH_USER"
set_var IMAGE_TAG "$NEW_TAG"

start_stack
if wait_healthy; then
  echo "Deployment OK."
  docker image prune -f >/dev/null
  exit 0
fi

echo "New version did not become healthy. Last container logs:"
docker logs --tail 40 "$CONTAINER" || true
if [ -n "$OLD_TAG" ]; then
  echo "Restoring previous version $OLD_TAG"
  set_var IMAGE_TAG "$OLD_TAG"
  start_stack || true
fi
exit 1
