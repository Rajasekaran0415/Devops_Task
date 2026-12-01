# Scenario 5: Zero-Downtime Deployment with Blue-Green

**Status:** designed for this project and syntax-checked (`scripts/bluegreen-deploy.sh`), **not executed on a real server**. Test on a spare instance first. The standard pipeline (`deploy-remote.sh`) restarts the container, which causes a few seconds of downtime; blue-green removes it.

## Idea
Two identical copies run side by side: **blue** (port 8081) and **green** (port 8082). Nginx on the host sends visitors to the *active* one. A new version starts in the *idle* colour, is health-checked, and only then does Nginx switch. If it fails, visitors never notice. Rollback = switch back.

```
Visitors ─► host Nginx :80/:443 ──► upstream app_backend ──► blue  127.0.0.1:8081  (live, v41)
                                                         └──► green 127.0.0.1:8082  (idle -> new v42, tested first)
```

## Possible causes of downtime (what this prevents)
* `docker compose up -d` recreates the container: requests fail for 1–10 s.
* The new version is broken and replaces a good one.
* Nginx reloaded with a bad config.

## One-time setup (EC2, as ubuntu)
```bash
sudo apt-get install -y nginx curl
sudo rm -f /etc/nginx/sites-enabled/default
echo "upstream app_backend { server 127.0.0.1:8081; }" | sudo tee /etc/nginx/conf.d/app_upstream.conf
sudo tee /etc/nginx/sites-available/devops-intermediate >/dev/null <<'CONF'
server {
    listen 80;
    server_name _;
    location / {
        proxy_pass http://app_backend;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
CONF
sudo ln -sf /etc/nginx/sites-available/devops-intermediate /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```
*Does:* installs Nginx on the host and defines the switchable upstream. *Expected:* `syntax is ok` / `test is successful`.

Allow the `deploy` user to test/reload Nginx **only** (not full sudo):
```bash
echo 'deploy ALL=(root) NOPASSWD: /usr/bin/tee /etc/nginx/conf.d/app_upstream.conf, /usr/sbin/nginx -t, /usr/bin/systemctl reload nginx' | sudo tee /etc/sudoers.d/deploy-nginx
sudo chmod 440 /etc/sudoers.d/deploy-nginx
sudo visudo -cf /etc/sudoers.d/deploy-nginx
```
*Expected:* `parsed OK`. (A mistake in sudoers can lock sudo: always validate with `visudo -cf`.)

Copy the script to the server (**your PC**), then stop the compose stack, which uses port 80, and start the first (blue) version (**EC2 as deploy**):
```bash
# PC: scp -i ~/.ssh/devops_deploy scripts/bluegreen-deploy.sh deploy@<IP>:/opt/devops-intermediate/
chmod 750 /opt/devops-intermediate/bluegreen-deploy.sh
cd /opt/devops-intermediate && docker compose down
mkdir -p /opt/devops-intermediate && echo green > /opt/devops-intermediate/active_color   # so the first deploy goes to blue
./bluegreen-deploy.sh <user>/devops-intermediate:latest
```

## Deploying a new version
```bash
scp scripts/bluegreen-deploy.sh deploy@<IP>:/opt/devops-intermediate/    # PC, or let Jenkins do it
ssh deploy@<IP> "chmod 750 /opt/devops-intermediate/bluegreen-deploy.sh && /opt/devops-intermediate/bluegreen-deploy.sh <user>/devops-intermediate:<tag>"
```
*What the script does:* detects the live colour → starts the other colour on its own port → waits for `/health` (60 s) → rewrites the upstream → `nginx -t` → `reload` (existing connections finish) → stops the old container but keeps it for rollback. If the health check fails it removes the new container and **never touches live traffic**.
*Expected output:* `Active: blue -> deploying to: green (port 8082)` … `Traffic now served by green.`

**Use it from Jenkins:** in stage 7 replace the call to `deploy-remote.sh` with the `scp`/`ssh` lines above (same credentials).

## Verify zero downtime
```bash
# PC: run this in one terminal while you deploy in another
while true; do curl -s -o /dev/null -w "%{http_code} " http://<IP>/health; sleep 0.2; done
```
*Expected:* only `200 200 200 ...` during the switch. Any `502`/`000` means traffic was interrupted.

## Rollback
```bash
docker start app-blue                       # EC2: the previous colour (stopped, not deleted)
echo "upstream app_backend { server 127.0.0.1:8081; }" | sudo tee /etc/nginx/conf.d/app_upstream.conf
sudo nginx -t && sudo systemctl reload nginx && echo blue > /opt/devops-intermediate/active_color
docker stop app-green
```
(Swap the colours/ports if green was the previous one.)

## Troubleshooting
| Symptom | Cause → fix |
|---|---|
| `sudo: a password is required` | sudoers entry missing/typo → recheck the file with `sudo -l -U deploy` |
| `502 Bad Gateway` after switching | Active container not running: `docker ps`, `docker logs app-<colour>` |
| `bind: address already in use` on 8081/8082 | Old process: `sudo ss -tulpn \| grep 808` |
| New colour never healthy | Same as Scenario 3; run `docker logs app-<colour>` |
| Host Nginx fails to start | Port 80 still held by the compose container → `docker compose down` |

## Prevention / good practice
* Health-check **before** switching (done). Keep the previous version for instant rollback (done).
* Only backward-compatible changes when a database exists (not applicable here: static app).
* Cost note: two containers use little memory on this app. For real production scale use ALB + Auto Scaling or ECS.
