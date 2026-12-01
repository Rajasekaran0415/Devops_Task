# Technical Assessment Checklist

Tick an item only after you have **seen it work yourself**. Take a screenshot as evidence.

## React app
- [ ] `npm ci`, `npm test` (3 passed), `npm run build` succeed on my PC
- [ ] Dev mode shows "Development"; production build shows "Production"
- [ ] Dashboard shows status, environment, version, deployment info, health
- [ ] Layout works on a phone-sized window

## Docker
- [ ] `docker compose up --build -d` works; `docker ps` shows `(healthy)`
- [ ] Final image is Nginx Alpine (`docker image ls` is small, ~50 MB)
- [ ] `curl http://localhost/health` returns JSON

## Git / GitHub
- [ ] `.gitignore` works (`git status` shows no `.env`, `node_modules`)
- [ ] `development` and `production` branches exist on GitHub
- [ ] Commit messages follow `type(scope): message`
- [ ] Practiced one merge conflict

## AWS / Linux
- [ ] EC2 Ubuntu running; Security Group: 22 (my IP), 80, 443
- [ ] SSH key login works; password login disabled
- [ ] `deploy` user exists; UFW active
- [ ] Docker + Compose installed; Elastic IP attached
- [ ] `sudo reboot` → container returns automatically

## Jenkins
- [ ] Jenkins reachable; credentials created with the exact IDs
- [ ] Webhook shows green delivery (200)
- [ ] Push to `production` triggers a build automatically
- [ ] A deliberately failing test stops the pipeline before the Docker stage
- [ ] All 8 stages green; site live at `http://<Elastic IP>/`
- [ ] Failure notification received (Slack/email) – or documented why not configured

## Docs and scenarios
- [ ] I can explain each scenario in `TROUBLESHOOTING.md` in my own words
- [ ] Blue-green demo done (or clearly marked as "documented, not executed")
- [ ] No secrets anywhere in the repository (`git log -p | grep -i "BEGIN .* PRIVATE KEY"` returns nothing)

## Be honest in the presentation
State clearly what you executed and what is only documented. Interviewers value accurate answers over claims of success.
