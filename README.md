# End-to-End React Application Deployment with CI/CD Automation

A React (Vite) **DevOps Deployment Dashboard** with a modern dark console UI, built, tested, packaged in Docker, pushed to Docker Hub and deployed to an AWS EC2 Ubuntu server by Jenkins. There is **no application backend**: Node.js/npm are used only to install dependencies and to build static files. Nginx serves those files and the static JSON endpoints `/health`, `/api/deployment` and `/api/pipeline`.

## What has and has not been tested

| Item | Status |
|---|---|
| `npm ci`, `npm test` (9 tests), `npm run build` | Run successfully after the dark UI rewrite (Node 20 sandbox) |
| `bash -n` syntax check of both shell scripts | Passed |
| Dockerfile, docker-compose.yml, `nginx/default.conf`, Jenkinsfile | **Written carefully but NOT executed** (no Docker, Nginx, Jenkins or AWS available when generated) |
| AWS deployment, GitHub webhook, Jenkins run, SSL certificate, live health check | **Not tested.** You will test them yourself; the docs tell you what output to expect |

Treat the first run of each part as a test. Follow the order below and fix problems with `docs/TROUBLESHOOTING.md`.

## Architecture

```
 Developer PC            GitHub             Jenkins server (EC2 #1)                 App server (EC2 #2)
 ┌──────────┐  git push ┌────────┐ webhook  ┌──────────────────────────┐  SSH   ┌───────────────────────────┐
 │ VS Code  │──────────►│ repo   │─────────►│ 1 checkout  5 docker build│───────►│ Docker                    │
 │ git      │           │ branch:│          │ 2 npm ci    6 push        │ scp    │  └ container (nginx:alpine│
 └──────────┘           │production         │ 3 build     7 deploy      │        │     + React static files) │
                        └────────┘          │ 4 test      8 health check│        │ UFW: 22, 80, 443          │
                                            └───────┬──────────────────┘        └──────────────▲────────────┘
                                                    │ docker push                              │ docker pull
                                                    ▼                                          │
                                              ┌────────────┐──────────────────────────────────┘
                                              │ Docker Hub │            Visitors ──► http://<Elastic IP>/
                                              └────────────┘
```
More diagrams (Mermaid) are in `docs/ARCHITECTURE.md`.

## Folder structure

```
devops-intermediate/
├── src/ public/ tests/            React app, static JSON endpoints, unit tests
├── nginx/default.conf             Nginx config used inside the container (+ host-https.conf.example)
├── scripts/                       deploy-remote.sh (runs on EC2), bluegreen-deploy.sh (optional)
├── docs/                          one guide per topic (see the table below)
├── Dockerfile  docker-compose.yml  Jenkinsfile  .dockerignore  .gitignore
├── .env.example  .env.development  .env.production
└── package.json  package-lock.json  index.html  vite.config.js
```

| Read this | When |
|---|---|
| `docs/LINUX_SETUP.md` | Users, SSH keys, permissions, firewall, services, reboots |
| `docs/AWS_DEPLOYMENT.md` | Create EC2, Docker, deploy, Elastic IP, IAM, HTTPS |
| `docs/JENKINS_SETUP.md` | Install Jenkins, credentials, job, webhook, notifications |
| `docs/DOCKER_GUIDE.md` | Dockerfile, compose, health checks |
| `docs/GIT_GITHUB.md` | Branches, commits, conflicts |
| `docs/MONITORING.md` | docker/journalctl/Nginx logs/CloudWatch |
| `docs/TROUBLESHOOTING.md` | Scenarios 1–4 (+ pointer to scenario 5) |
| `docs/ZERO_DOWNTIME_DEPLOYMENT.md` | Blue-green deployment |
| `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/ASSESSMENT_CHECKLIST.md` | Diagrams, security rules, final checklist |

---

# Beginner step-by-step guide

Every command shows **where** to run it, **what** it does and the **expected output**. Windows users: use **Git Bash** (installed with Git for Windows) unless it says PowerShell.

## Step 0: Install the tools on your PC

| Tool | Download | Check (any terminal) | Expected |
|---|---|---|---|
| Node.js 20 LTS | nodejs.org | `node --version` | `v20.x.x` |
| Git | git-scm.com | `git --version` | `git version 2.x` |
| Docker Desktop | docker.com | `docker --version` | `Docker version 2x.x` |
| VS Code (optional) | code.visualstudio.com | | |

You also need free accounts on **GitHub**, **Docker Hub** and **AWS**.

*Common error:* `'node' is not recognized` → close and reopen the terminal after installing; if it persists, reinstall Node and tick "Add to PATH".

## Step 1: Run the React app on your PC

**Where:** Git Bash, inside the unzipped `devops-intermediate` folder.

```bash
cd devops-intermediate
npm ci
```
*Does:* installs the exact dependency versions from `package-lock.json`. *Expected:* `added 171 packages`. *Error:* `ENOENT package.json` → you are in the wrong folder (`ls` must show `package.json`).

```bash
npm run dev
```
*Does:* starts the development server using `.env.development`. *Expected:* `Local: http://localhost:5173/`. Open it: the dark dashboard shows a **Development** badge and Health says **Healthy** (a small Vite plugin answers `/health`, `/api/deployment` and `/api/pipeline` locally). Use the sidebar to switch between Overview, Deployment, Pipeline and Health; the top bar can refresh all data and toggle light mode. Stop with `Ctrl+C`. *Error:* `port 5173 is in use` → close the other program or run `npm run dev -- --port 5174`.

```bash
npm test
```
*Does:* runs 9 automated tests with Vitest (navigation, theme, health states, filters, history, retries and refresh buttons). *Expected:* `Tests  9 passed (9)`.

```bash
npm run build
```
*Does:* creates the production files in `dist/` using `.env.production`. *Expected:* `✓ built in ...s`.

## Step 2: Run it in Docker on your PC

**Where:** Git Bash; Docker Desktop must be running (whale icon).

```bash
docker compose up --build -d
```
*Does:* builds the image (Node build stage → Nginx stage) and starts the container in the background. *Expected:* `Container devops-intermediate  Started`. *Errors:* `Cannot connect to the Docker daemon` → start Docker Desktop. `port is already allocated` → create a `.env` file containing `HOST_PORT=8080` and run again.

```bash
docker ps
curl http://localhost/health
```
*Expected:* STATUS `Up ... (healthy)` after ~30 s, and `{"status":"ok","service":"devops-dashboard"}`. (PowerShell: use `curl.exe`.) Open http://localhost: the badge says **Production**.

```bash
docker compose down
```
*Does:* stops and removes the container.

## Step 3: Put the project on GitHub

Follow `docs/GIT_GITHUB.md`: create the repository, push the `development` and `production` branches.

## Step 4: Create the AWS server

Follow `docs/AWS_DEPLOYMENT.md` (sections 1–6): launch Ubuntu EC2, open the Security Group, SSH in, install Docker, create the `deploy` user, attach an Elastic IP. Hardening details: `docs/LINUX_SETUP.md`.

## Step 5: Install Jenkins and create the pipeline

Follow `docs/JENKINS_SETUP.md`. Replace `your-dockerhub-username` in the `Jenkinsfile` (`environment` block) with your Docker Hub username before committing.

## Step 6: Deploy

```bash
git checkout production
git merge development
git push origin production
```
*Where:* Git Bash. *Does:* the push triggers the GitHub webhook → Jenkins runs the 8 stages. *Expected:* all stages green and the site reachable at `http://<Elastic IP>/`. If something is red, open **Console Output** in Jenkins and search `docs/TROUBLESHOOTING.md`.

## Step 7: Prove it works (for the assessment)

```bash
curl http://<Elastic-IP>/health                     # JSON status ok
ssh -i devops-key.pem deploy@<Elastic-IP> "docker ps"   # container is Up (healthy)
```
Then tick every box in `docs/ASSESSMENT_CHECKLIST.md`.

---

## Data endpoints

| Endpoint | Served by | Used for |
|---|---|---|
| `/health` | Vite dev/preview plugin, Nginx | Liveness probe, latency, status cards and recent-check bars |
| `/api/deployment` | Vite dev/preview plugin, Nginx | Target, strategy, replicas, uptime and release history |
| `/api/pipeline` | Vite dev/preview plugin, Nginx | Stage names, statuses, owners and durations for the pipeline filters |

In the container these endpoints come from `public/api/*.json`, copied into the Nginx image by Vite. `nginx/default.conf` serves them with `no-store` caching.

## Environment files

| File | Used by | Contains |
|---|---|---|
| `.env.development` | `npm run dev`, `npm run build:dev` | Dev name/version, `VITE_APP_ENV=development` |
| `.env.production` | `npm run build`, Docker image | Production values |
| `.env.example` | documentation | Template, also lists compose variables |
| `.env` (not in Git) | docker-compose | `DOCKERHUB_USER`, `IMAGE_TAG`, `HOST_PORT`, `BIND_ADDR` |

`VITE_` values are visible to every visitor. **Never put secrets in them.**


## Deployment Status

### Completed
- React application deployed on AWS EC2 Ubuntu.
- Docker image built and container deployed using Docker Compose.
- Container health check configured.
- Nginx reverse proxy configured.
- HTTPS configured using a self-signed SSL certificate.
- CloudWatch Agent configured for memory and disk monitoring.
- Linux resource monitoring verified.
- Docker restart policy configured as `unless-stopped`.

### Deployment Verification
- Application: `http://32.237.95.27`
- Health check: `http://32.237.95.27/health`
- HTTPS health check: `https://32.237.95.27/health`

Note: HTTPS currently uses a self-signed certificate, so browsers may display a security warning.