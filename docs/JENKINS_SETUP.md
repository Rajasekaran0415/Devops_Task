# Jenkins Setup (CI/CD)

## 1. Architecture: where Jenkins lives and how it talks to EC2

```
GitHub ──webhook (HTTP 8080)──► Jenkins server (EC2 #1, own instance)
                                   │  runs: npm ci, build, test, docker build
                                   ├──docker push (HTTPS)──► Docker Hub
                                   └──SSH/SCP (port 22, key from Jenkins credentials)──► App server (EC2 #2)
                                                                   user "deploy" runs deploy-remote.sh
Jenkins ──curl http://EC2-2/health──► App server
```
* **Jenkins runs on a separate small EC2 instance** (Ubuntu, **t3.small / 2 GB RAM minimum**; a 1 GB micro instance runs out of memory during builds). Keeping it apart means a heavy build can never take down the website.
* Jenkins reaches the app server only through **SSH as the `deploy` user** with a key stored in Jenkins credentials. The app server can pull the image from Docker Hub itself.
* Jenkins Security Group: port 22 from *My IP*, port **8080** from *My IP* and from GitHub webhook addresses (get the current list: `curl https://api.github.com/meta` → `hooks`). App server Security Group: add port 22 from the Jenkins server's IP.
* Fallback if webhooks cannot reach Jenkins: job setting **Poll SCM** with `H/2 * * * *`.

## 2. Install Jenkins (Jenkins EC2 terminal, as ubuntu)
```bash
sudo apt-get update
sudo apt-get install -y fontconfig openjdk-17-jre git curl
sudo wget -O /usr/share/keyrings/jenkins-keyring.asc https://pkg.jenkins.io/debian-stable/jenkins.io-2023.key
echo "deb [signed-by=/usr/share/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/" | sudo tee /etc/apt/sources.list.d/jenkins.list > /dev/null
sudo apt-get update
sudo apt-get install -y jenkins
```
*Does:* installs Java and Jenkins LTS. If `apt` complains about a signature/key, copy the current commands from jenkins.io → Documentation → Installing Jenkins → Linux (Jenkins sometimes rotates its signing key).
```bash
sudo systemctl enable --now jenkins
sudo systemctl status jenkins
```
*Expected:* `Active: active (running)`.

Install Docker on this same server using `docs/AWS_DEPLOYMENT.md` section 5, then:
```bash
sudo usermod -aG docker jenkins
sudo systemctl restart jenkins
sudo -u jenkins docker ps
```
*Does:* lets Jenkins run `docker build/push`. *Expected:* an empty table. *Error `permission denied ... docker.sock`:* the restart was skipped.

## 3. First login
Browser: `http://<jenkins-ip>:8080`.
```bash
sudo cat /var/lib/jenkins/secrets/initialAdminPassword
```
*Does:* prints the unlock password. Paste it, choose **Install suggested plugins**, create your admin user. Then **Manage Jenkins → Plugins → Available** and install: **NodeJS**, **GitHub** (usually already there), **Credentials Binding**, **SSH Credentials**, **Timestamper** (usually already there). Restart if asked.

## 4. Tools and credentials
**Manage Jenkins → Tools → NodeJS installations → Add**: Name exactly `node-20`, install automatically, version NodeJS 20.x → Save.

**Manage Jenkins → Credentials → System → Global → Add Credentials:**

| Kind | ID (must match Jenkinsfile) | Content |
|---|---|---|
| Username with password | `dockerhub-creds` | Docker Hub username + **access token** |
| SSH Username with private key | `ec2-ssh-key` | Username `deploy`, private key → *Enter directly* → paste the **Jenkins-only** private key (see below) |
| Secret text | `ec2-host` | Elastic IP (later the domain) of the app server |
| Secret text (optional) | `slack-webhook` | Slack incoming-webhook URL |
| Username with password (private repo only) | `github-pat` | GitHub username + fine-grained token (read-only Contents) |

**Create a key just for Jenkins** (your PC):
```bash
ssh-keygen -t ed25519 -C "jenkins-deploy" -f ~/jenkins_deploy -N ""
```
Add `~/jenkins_deploy.pub` to `/home/deploy/.ssh/authorized_keys` on the app server (`LINUX_SETUP.md` section 2); paste `~/jenkins_deploy` (private) into the Jenkins credential, then delete the local private file.

Test the connection from the Jenkins server (as jenkins, once, also saves the host fingerprint):
```bash
sudo -u jenkins ssh -i /path/to/key deploy@<app-ip> "docker ps"
```
(Only if you copied the key there temporarily; otherwise the first pipeline run uses `StrictHostKeyChecking=accept-new`.) *Error `Permission denied (publickey)`* → public key missing in `authorized_keys`, or wrong permissions.

## 5. Create the pipeline job
1. Edit the `Jenkinsfile`: set `DOCKERHUB_USER` to your Docker Hub username; commit and push to `production`.
2. **New Item** → name `devops-intermediate` → **Pipeline** → OK.
3. **Build Triggers:** tick **GitHub hook trigger for GITScm polling**.
4. **Pipeline → Definition:** *Pipeline script from SCM* → SCM *Git* → Repository URL (`https://github.com/<you>/devops-intermediate.git`) → credentials (`github-pat` if private) → Branch Specifier `*/production` → Script Path `Jenkinsfile` → Save.
5. **Build with Parameters → Build**. For the first run untick `DEPLOY_TO_EC2` to test checkout/build/test only.

*Expected console end:* `Finished: SUCCESS`; stages 1–5 green (6–8 skipped when unticked).

## 6. GitHub webhook
GitHub repo → **Settings → Webhooks → Add webhook**:
* Payload URL: `http://<jenkins-ip>:8080/github-webhook/` (trailing slash required)
* Content type: `application/json`; Events: *Just the push event*; Active ✓.

*Expected:* after saving, **Recent Deliveries** shows a green tick with response `200`. *Errors:* red cross/timeout → Security Group 8080 blocks GitHub; `403` → Jenkins CSRF/permissions misconfigured (use the GitHub plugin URL exactly as above); delivery OK but no build → job is missing the *GitHub hook trigger* tick or the pushed branch is not `production`.

## 7. What the pipeline does (Jenkinsfile)

| # | Stage | Fails when | Result |
|---|---|---|---|
| 1 | Checkout | repo/credentials wrong | stop |
| 2 | `npm ci` | lock file out of sync | stop |
| 3 | `npm run build` | code error | stop |
| 4 | `npm test` | **any test fails** | stop: no image, no deploy |
| 5 | `docker build` + `nginx -t` | **Docker build fails** or Nginx config invalid | stop: nothing pushed |
| 6 | `docker push` | wrong token | stop |
| 7 | SSH deploy | key/host/Docker error, or container never healthy | `deploy-remote.sh` restores the previous version, build fails |
| 8 | curl `/health` ×10 | no `"status":"ok"` | build fails; `post` block runs **rollback** |

Jenkins stops at the first failing stage by default, which is exactly what blocks bad deployments. Image tags are `<build>-<git sha>`, so every deployment is traceable.

## 8. Notifications
* **Slack:** Slack → create an *Incoming Webhook* app → copy the URL → add as `slack-webhook` credential. The `notify()` function in the Jenkinsfile posts success/failure. Without the credential the build simply skips it.
* **Email:** Manage Jenkins → System → *E-mail Notification* (SMTP server, e.g. Gmail with an app password), then add to the `post` block: `mail to: 'you@example.com', subject: "Build ${currentBuild.currentResult}: ${env.JOB_NAME} #${env.BUILD_NUMBER}", body: env.BUILD_URL`.

## 9. Common Jenkins errors

| Message | Fix |
|---|---|
| `npm: not found` / `Tool type "nodejs" does not have an install of "node-20"` | Tool name must be exactly `node-20` |
| `permission denied while trying to connect to the Docker daemon` | `sudo usermod -aG docker jenkins && sudo systemctl restart jenkins` |
| `Host key verification failed` | Remove stale entry: `sudo -u jenkins ssh-keygen -R <ip>` |
| `Could not find credentials entry with ID 'ec2-host'` | ID typo, or credential created in the wrong folder/scope |
| `denied: requested access to the resource is denied` | `DOCKERHUB_USER` in Jenkinsfile ≠ token owner |
| Build hangs / killed | Jenkins server out of memory: use t3.small or add swap |
