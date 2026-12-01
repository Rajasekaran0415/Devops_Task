# Git and GitHub

**Where:** Git Bash on your PC unless stated. Branch model: `development` (daily work, tested) and `production` (what Jenkins deploys).

## 1. First-time setup
```bash
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```
*Does:* labels your commits. No output is normal.

## 2. Create the repository and branches
1. On github.com click **New repository** → name `devops-intermediate`, **Private**, no README (we have one) → Create.
2. In the project folder:
```bash
git init -b development
git add .
git status
```
*Check:* `.env`, `node_modules/` and `.pem` files must **not** be listed (`.gitignore` blocks them). `.env.development` and `.env.production` are listed on purpose: they hold no secrets.
```bash
git commit -m "feat: initial React dashboard with Docker, Nginx and Jenkins pipeline"
git remote add origin https://github.com/<you>/devops-intermediate.git
git push -u origin development
git checkout -b production
git push -u origin production
git checkout development
```
*Expected:* `Branch 'development' set up to track 'origin/development'`. *Error:* `Authentication failed` → GitHub no longer accepts account passwords: create a **Personal Access Token** (Settings → Developer settings → Fine-grained tokens, access to this repo, Contents: read/write) and paste it as the password, or use GitHub Desktop / `gh auth login`.

## 3. Workflow

```
feature/xyz ──► development ──(pull request, tests pass)──► production ──► Jenkins deploys
```
```bash
git checkout development
git pull
git checkout -b feature/update-footer      # 1 new branch per change
# ...edit files...
git add src/App.jsx
git commit -m "feat(ui): show deployment time in footer"
git push -u origin feature/update-footer
```
Open a **Pull Request** into `development`, review, merge. When development is stable:
```bash
git checkout production
git pull
git merge --no-ff development -m "chore(release): v1.0.1"
git push origin production      # triggers the webhook -> Jenkins
```
In GitHub → Settings → Branches add a rule for `production`: require a pull request and block force pushes.

## 4. Meaningful commit messages
Format: `type(scope): what and why` (imperative, under 72 chars). Types: `feat`, `fix`, `docs`, `chore`, `ci`, `test`, `refactor`.

```
feat(ui): add health status panel with auto-refresh
fix(nginx): return JSON content-type from /health
ci(jenkins): stop pipeline when unit tests fail
docs(aws): explain security group rules for SSH
chore(docker): pin nginx base image to 1.27-alpine
```
Bad: `update`, `fix stuff`, `asdf`.

## 5. GitHub webhook
Done after Jenkins is running: see `docs/JENKINS_SETUP.md`, section 6.

## 6. Resolving a merge conflict
A conflict happens when two branches changed the same lines.
```bash
git checkout production
git merge development
```
*Expected on conflict:* `CONFLICT (content): Merge conflict in src/App.jsx` and `Automatic merge failed`.
```bash
git status        # files under "Unmerged paths" need your attention
```
Open the file; Git marked it:
```
<<<<<<< HEAD
<h1>Production title</h1>
=======
<h1>Development title</h1>
>>>>>>> development
```
Keep the correct text (or combine), **delete the three marker lines**, save. Then:
```bash
npm test                      # make sure it still works
git add src/App.jsx
git commit                    # accept the default merge message
git push origin production
```
Changed your mind? `git merge --abort` returns to the state before the merge.
*Prevent conflicts:* pull often (`git pull`), keep branches short-lived, avoid several people editing the same file.

## 7. Never commit secrets
See `docs/SECURITY.md` and Scenario 4 in `docs/TROUBLESHOOTING.md`.
