#!/usr/bin/env bash
# Blue-green deployment on ONE EC2 server. See docs/ZERO_DOWNTIME_DEPLOYMENT.md for the one-time setup.
# Usage: ./bluegreen-deploy.sh <full image name>   e.g. myuser/devops-intermediate:42-abc1234
set -euo pipefail

IMAGE="${1:?usage: bluegreen-deploy.sh <image>}"
STATE_FILE="/opt/devops-intermediate/active_color"
UPSTREAM_FILE="/etc/nginx/conf.d/app_upstream.conf"

ACTIVE=$(cat "$STATE_FILE" 2>/dev/null || echo blue)
if [ "$ACTIVE" = "blue" ]; then NEW=green; NEW_PORT=8082; else NEW=blue; NEW_PORT=8081; fi
echo "Active: $ACTIVE  ->  deploying to: $NEW (port $NEW_PORT)"

docker pull "$IMAGE"
docker rm -f "app-$NEW" >/dev/null 2>&1 || true
docker run -d --name "app-$NEW" --restart unless-stopped -p "127.0.0.1:${NEW_PORT}:80" "$IMAGE"

ok=0
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${NEW_PORT}/health" >/dev/null 2>&1; then ok=1; break; fi
  echo "  waiting for $NEW ($i/30)"; sleep 2
done
if [ "$ok" != "1" ]; then
  echo "New version failed its health check. Live traffic was NOT touched."
  docker logs --tail 40 "app-$NEW" || true
  docker rm -f "app-$NEW" || true
  exit 1
fi

# Switch traffic: rewrite the upstream, test the config, reload (reload keeps open connections alive)
echo "upstream app_backend { server 127.0.0.1:${NEW_PORT}; }" | sudo tee "$UPSTREAM_FILE" >/dev/null
sudo nginx -t
sudo systemctl reload nginx
echo "$NEW" > "$STATE_FILE"

# Keep the old container stopped (not removed) so rollback is one command: docker start app-$ACTIVE
docker stop "app-$ACTIVE" >/dev/null 2>&1 || true
echo "Traffic now served by $NEW. Rollback: docker start app-$ACTIVE and re-run this script with the old image."
