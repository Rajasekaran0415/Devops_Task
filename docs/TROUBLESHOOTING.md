# Scenario-Based Troubleshooting

Work from the outside in: **DNS/IP → AWS network → server firewall → Docker → Nginx → app.** Change one thing at a time and retest.

---
## Scenario 1: EC2 is running, but the website is unavailable

**Possible causes**
1. Security Group has no inbound rule for port 80/443.
2. UFW blocks the port.
3. Container is stopped/crashed/unhealthy, or not publishing port 80.
4. Another program already uses port 80 (e.g. host Nginx/Apache).
5. You use a stale public IP (instance restarted without an Elastic IP).
6. Subnet/route problem (no internet gateway route) or instance status check failed.
7. Browser forces HTTPS but only HTTP is configured.

**Commands to investigate** (run from top to bottom; "PC" = your computer)
```bash
curl -v --max-time 10 http://<IP>/health       # PC: timeout = network/firewall; connection refused = nothing listening; 200 = works
ssh deploy@<IP>                                # PC: if SSH fails too, check instance status in the console
docker ps -a                                   # EC2: is the container Up (healthy)?
docker logs --tail 50 devops-intermediate      # EC2
curl -sS http://127.0.0.1/health               # EC2: works locally but not remotely => firewall/Security Group
sudo ss -tulpn | grep ':80'                    # EC2: who owns port 80?
sudo ufw status verbose                        # EC2
```
**Step-by-step solution**
1. Console → instance → copy the *current* public IP; compare with what you typed. Use the Elastic IP.
2. Console → Security → Security group → Inbound rules: add HTTP 80 from `0.0.0.0/0`.
3. `sudo ufw allow 80/tcp` if UFW is active without the rule.
4. If `curl 127.0.0.1/health` fails: `cd /opt/devops-intermediate && docker compose up -d --no-build`; read `docker logs` for the error (see Scenario 3).
5. If another program holds port 80: `sudo systemctl stop nginx` (host) or change `HOST_PORT`.
6. If status checks fail (`1/2 checks passed`): EC2 → Actions → Monitor → Get system log; try Reboot.
7. Retest `curl http://<IP>/health` → `{"status":"ok",...}`.

**Prevention:** Elastic IP; Security Group managed as documented; `restart: unless-stopped`; CloudWatch alarm on `StatusCheckFailed`; Jenkins post-deployment health check; external uptime monitor.

---
## Scenario 2: Jenkins builds successfully but deployment fails

**Possible causes**
1. SSH problem: wrong key, user, Security Group (port 22 from the Jenkins IP missing), changed host key.
2. `ec2-host` / `ec2-ssh-key` credential wrong or missing.
3. `/opt/devops-intermediate` missing or not owned by `deploy`.
4. `deploy` user not in the `docker` group.
5. Image pull fails (typo in username, private repo, Docker Hub rate limit).
6. Out of disk space on EC2.
7. New container is unhealthy (config error), so `deploy-remote.sh` rolled back.
8. Health check stage uses the wrong URL (HTTP vs HTTPS, wrong IP).

**Commands to investigate**
```bash
# Jenkins -> Console Output: read the FIRST red line, not the last.
sudo -u jenkins ssh -o BatchMode=yes -i <key> deploy@<IP> "echo ok"   # Jenkins server (if you have the key there)
ssh deploy@<IP> "ls -ld /opt/devops-intermediate; groups; df -h /"    # EC2 checks
ssh deploy@<IP> "cd /opt/devops-intermediate && cat .env && docker compose ps"
docker pull <user>/devops-intermediate:<tag>                          # EC2: does the pull work?
docker logs --tail 50 devops-intermediate
```
**Step-by-step solution**
1. Match the error to a cause:
   * `Permission denied (publickey)` → add the Jenkins public key to `/home/deploy/.ssh/authorized_keys` (permissions 700/600).
   * `Connection timed out` → Security Group: port 22 from the Jenkins server IP/32.
   * `Host key verification failed` → `ssh-keygen -R <ip>` as the jenkins user.
   * `permission denied ... docker.sock` → `sudo usermod -aG docker deploy`, log in again.
   * `No such file or directory` for `deploy-remote.sh` → create the folder, `chown deploy:deploy`.
   * `pull access denied` / `manifest unknown` → fix `DOCKERHUB_USER`, make the repo public or `docker login` on EC2, confirm the tag was pushed on Docker Hub.
   * `no space left on device` → `docker image prune -a -f`, `sudo journalctl --vacuum-time=3d`.
2. Fix the cause, then **Build Now** again (the previous version keeps running meanwhile or is restored by the script).
3. If the last stage fails but the site works, check the health URL/credential value.

**Prevention:** test SSH once manually; keep `deploy-remote.sh` rollback; alert on failure (Slack/email); monitor disk; use access tokens, not passwords; pin image tags (`<build>-<sha>`).

---
## Scenario 3: Docker container stops immediately after deployment

**Possible causes**
1. Nginx config error (`nginx: [emerg]`), for example a missing `;`.
2. Port already in use on the host.
3. Wrong `CMD`, or a container that runs a foreground command that finishes (Nginx needs `daemon off;`).
4. Wrong architecture image (built on ARM, run on x86): `exec format error`.
5. Out-of-memory kill (exit code 137).
6. A mounted file/folder missing (not used in this project).
7. `restart` loop caused by a failing healthcheck combined with an orchestrator.

**Commands to investigate**
```bash
docker ps -a                                          # STATUS: Exited (1) / (137) / Restarting
docker logs devops-intermediate                       # the reason is almost always here
docker inspect --format '{{.State.ExitCode}} {{.State.OOMKilled}} {{.State.Error}}' devops-intermediate
docker run --rm <image> nginx -t                      # validates the Nginx configuration
docker compose config                                 # shows how compose resolved your variables
sudo ss -tulpn | grep ':80'
free -h; sudo dmesg | grep -i "killed process"
```
**Step-by-step solution**
1. Read `docker logs`. `nginx: [emerg] ... in /etc/nginx/conf.d/default.conf:NN` → fix line NN, rebuild, push.
2. `bind: address already in use` → stop the other service or set `HOST_PORT=8080`.
3. `exec format error` → build with `--platform linux/amd64` on Apple Silicon.
4. Exit 137 + `OOMKilled true` → bigger instance or add swap.
5. Reproduce on your PC: `docker run --rm -p 8080:80 <image>`; if it also fails the image is bad: fix, push, redeploy (the pipeline's `nginx -t` smoke test should have stopped it).
6. Roll back immediately if production is down: `./deploy-remote.sh rollback`.

**Prevention:** `nginx -t` in the pipeline (already in stage 5); HEALTHCHECK; test the image locally before pushing; resource monitoring; automated rollback.

---
## Scenario 4: A secret is accidentally committed to GitHub

**Rule number one: assume the secret is stolen the moment it was pushed (bots scan GitHub within minutes). Deleting the file is NOT enough because Git keeps history.**

**Possible causes:** `.env` not ignored; `git add .` without `git status`; key pasted in the Jenkinsfile/docs; no pre-commit scanning.

**Commands to investigate**
```bash
git log --all --oneline -- .env                 # was the file ever committed?
git log --all -p -S'AKIA' | head -50            # search history for a string (AWS key IDs start with AKIA)
git grep -nE 'AKIA|BEGIN (RSA|OPENSSH) PRIVATE KEY|password\s*=' $(git rev-list --all) | head
```
**Step-by-step solution**
1. **Revoke/rotate first** (minutes matter):
   * AWS key: IAM → Users → Security credentials → **Make inactive**, then delete, create a new one only if needed. Then CloudTrail → Event history → look for activity by that key; check for unknown EC2 instances in *all* regions.
   * Docker Hub token: Account settings → Personal access tokens → Delete.
   * SSH/.pem key: remove its public key from `authorized_keys`; create a new key pair.
   * Passwords/webhooks: change them; update the Jenkins credentials.
2. **Remove the secret from the current files** and add it to `.gitignore`:
```bash
git rm --cached .env
echo ".env" >> .gitignore
git commit -m "chore(security): stop tracking .env"
```
3. **Rewrite history** (needs `git-filter-repo`: `pip install git-filter-repo`), on a fresh clone:
```bash
git clone --mirror https://github.com/<you>/devops-intermediate.git
cd devops-intermediate.git
git filter-repo --invert-paths --path .env
git push --force --all
git push --force --tags
```
   *Does:* deletes `.env` from every commit and force-pushes. Tell collaborators to re-clone. If GitHub still caches commits, contact GitHub Support or just delete and recreate the repository.
4. Verify: repeat the `git log -S` searches (no results); check GitHub → Security → Secret scanning alerts and close them.
5. Update Jenkins credentials with the **new** secrets and redeploy.

**Prevention:** `.gitignore` (already includes `.env`, `*.pem`); `git status` before every commit; enable GitHub **Secret scanning + Push protection**; pre-commit scanner (`gitleaks protect --staged`); secrets only in Jenkins credentials/AWS roles; short-lived credentials; least-privilege IAM; no secrets in `VITE_` variables.

---
## Scenario 5: Zero-downtime deployment (blue-green)
Full procedure with the 4 headings (causes, commands, solution, prevention) is in **`docs/ZERO_DOWNTIME_DEPLOYMENT.md`**.
