# Docker Guide

**Where:** your PC (Git Bash, Docker Desktop running) or the EC2 terminal; the guide says which.

## Why Docker?
The image bundles Nginx and the built React files. The same image runs on your laptop and on EC2, so "it works on my machine" problems disappear.

## The Dockerfile explained (multi-stage)

| Part | Meaning |
|---|---|
| `FROM node:20-alpine AS build` | Stage 1: small Linux image with Node, used only to build |
| `COPY package.json package-lock.json` then `RUN npm ci` | Install dependencies first so Docker **caches** this slow step |
| `COPY . .` / `RUN npm run build` | Copy the code and create `dist/` (uses `.env.production`) |
| `ARG VITE_BUILD_NUMBER ...` | Jenkins passes build number/commit/time to show in the dashboard |
| `FROM nginx:1.27-alpine AS production` | Stage 2: tiny web server. Node is **not** included, so the image is small and has less to attack |
| `COPY nginx/default.conf ...` | Our config (SPA routing, `/health`, security headers) |
| `COPY --from=build /app/dist ...` | Take only the finished files from stage 1 |
| `HEALTHCHECK` | Docker runs `wget http://127.0.0.1/health` every 30 s and marks the container `healthy` / `unhealthy` |

`.dockerignore` keeps `node_modules`, `.git`, `.env`, docs and keys out of the image (faster builds, no leaked secrets).

## Commands

```bash
docker build -t devops-intermediate:local .
```
*Does:* builds the image from the Dockerfile in the current folder (`.`). *Expected:* `naming to docker.io/library/devops-intermediate:local`. *Error:* `failed to read dockerfile` → run it from the project folder.

```bash
docker run -d --name web -p 8080:80 devops-intermediate:local
```
*Does:* starts a container in the background (`-d`), maps your PC port 8080 to container port 80. *Expected:* a long container ID. Open http://localhost:8080. *Error:* `port is already allocated` → pick another host port; `name already in use` → `docker rm -f web`.

```bash
docker ps                        # running containers; STATUS should include (healthy)
docker logs -f web               # follow logs, Ctrl+C to stop
docker inspect --format '{{.State.Health.Status}}' web    # healthy / starting / unhealthy
docker exec -it web sh           # shell inside the container (exit to leave)
docker rm -f web                 # stop and delete
```

### With Docker Compose
```bash
docker compose up --build -d     # build + start
docker compose ps                # status
docker compose logs -f           # logs
docker compose down              # stop + remove
```
*Compose reads `.env`* (copy `.env.example` → `.env`). Without it, safe defaults apply (`HOST_PORT=80`).

### Push to Docker Hub manually (first time)
```bash
docker login -u <your-dockerhub-username>        # paste an ACCESS TOKEN as password
docker build -t <user>/devops-intermediate:1.0.0 -t <user>/devops-intermediate:latest .
docker push <user>/devops-intermediate:1.0.0
docker push <user>/devops-intermediate:latest
```
Create the token at Docker Hub → Account Settings → Personal access tokens (Read & Write). *Expected after login:* `Login Succeeded`. *Error:* `denied: requested access to the resource is denied` → image name must start with **your** username.

## Persistent storage
**Not required.** The app is stateless static files, so there are no volumes. (Add one only when you store data, e.g. Certbot certificates or a database.)

## Common errors

| Error | Cause → fix |
|---|---|
| Container `Exited (1)` right after start | `docker logs <name>`: usually a typo in `nginx/default.conf` (`nginx: [emerg]`). Test with `docker run --rm <image> nginx -t` |
| `unhealthy` | `/health` unreachable: `docker exec <name> wget -qO- http://127.0.0.1/health` |
| Build fails at `npm ci` | `package-lock.json` missing/out of sync → run `npm install` locally and commit the lock file |
| Old version still showing | Browser cache: hard refresh `Ctrl+Shift+R`; check `docker ps` image tag |
| Disk full | `docker system df`, then `docker image prune -a` |
