# AWS EC2 Deployment Guide (beginner)

Nothing here has been run against a real AWS account by the author of this package. The expected outputs come from standard Ubuntu/Docker/AWS behaviour; if yours differ, use `docs/TROUBLESHOOTING.md`. **Never paste AWS keys, passwords or private keys into chats, Git or documents.**

## 1. Protect your AWS account first
1. Sign in as root once → **Security credentials** → enable **MFA**.
2. **Billing → Budgets** → create a monthly budget (for example 5 USD) with an email alert.
3. Do daily work with an IAM user / Identity Center user, not root (section 9).

## 2. Create the EC2 instance
Console → **EC2 → Launch instance**.

| Field | Value |
|---|---|
| Name | `devops-app-server` |
| AMI | **Ubuntu Server 22.04 LTS** (or 24.04 LTS), 64-bit x86 |
| Instance type | `t3.micro` or `t2.micro` (free-tier eligible depends on your account/region; check the label) |
| Key pair | **Create new key pair**: name `devops-key`, type `ed25519`, format `.pem`. The download happens **once**: store it safely, never commit it |
| Network → Security group | Create new: see section 3 |
| Storage | 20 GiB gp3 |
| Advanced → Tags (add later) | `Project = devops-intermediate` |

Click **Launch instance**. *Expected:* state `Running`, 2/2 checks passed after ~2 minutes. Copy the **Public IPv4 address**.

## 3. Security Group (the AWS firewall)

| Type | Port | Source | Why |
|---|---|---|---|
| SSH | 22 | **My IP** (never 0.0.0.0/0) | Your administration |
| SSH | 22 | Jenkins server's IP `x.x.x.x/32` | Jenkins deploys over SSH |
| HTTP | 80 | 0.0.0.0/0 | Public website |
| HTTPS | 443 | 0.0.0.0/0 | Website with SSL |

Outbound: leave default (all). If your home IP changes, SSH stops working: edit the rule → "My IP" again.

## 4. Connect with SSH
**Your PC, Git Bash:**
```bash
chmod 400 ~/Downloads/devops-key.pem
ssh -i ~/Downloads/devops-key.pem ubuntu@<EC2-PUBLIC-IP>
```
*Does:* logs in as `ubuntu` (the default admin user) using your key. First time it asks `Are you sure you want to continue connecting (yes/no)?` → `yes`. *Expected:* `Welcome to Ubuntu 22.04...` and prompt `ubuntu@ip-172-31-x-x:~$`.

| Error | Fix |
|---|---|
| `Connection timed out` | Security Group has no port 22 rule for your current IP, or wrong IP |
| `Permission denied (publickey)` | Wrong key or wrong user (`ubuntu`, not `ec2-user`) |
| `UNPROTECTED PRIVATE KEY FILE` | `chmod 400 file.pem` (PowerShell: `icacls devops-key.pem /inheritance:r /grant:r "$($env:USERNAME):R"`) |

## 5. Install Docker and Docker Compose (EC2 terminal)
```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```
*Does:* adds Docker's official package source and installs Docker Engine plus the Compose plugin (this is Docker's documented method; re-check docs.docker.com/engine/install/ubuntu if a step fails).
```bash
sudo systemctl enable --now docker
sudo docker run --rm hello-world
docker compose version
```
*Expected:* `Hello from Docker!` and `Docker Compose version v2.x`.

## 6. Create the deployment user and folder
Create user `deploy` and its SSH key as shown in `docs/LINUX_SETUP.md` section 1–2, then:
```bash
sudo usermod -aG docker deploy
sudo mkdir -p /opt/devops-intermediate
sudo chown deploy:deploy /opt/devops-intermediate
sudo chmod 750 /opt/devops-intermediate
```
*Does:* lets `deploy` run Docker without sudo and owns the app folder. (Members of the `docker` group are effectively root on that machine, so keep this user's key private.) Log out and in again, then as `deploy`: `docker ps` → expected empty table, no "permission denied".

## 7. First manual deployment (before Jenkins)
**Your PC:** build and push the image (see `docs/DOCKER_GUIDE.md`, "Push to Docker Hub") then copy the files:
```bash
scp -i ~/.ssh/devops_deploy docker-compose.yml scripts/deploy-remote.sh deploy@<EC2-IP>:/opt/devops-intermediate/
```
*Expected:* two lines with 100%.
**EC2 terminal as deploy:**
```bash
cd /opt/devops-intermediate
chmod 750 deploy-remote.sh
./deploy-remote.sh <dockerhub-user> latest
```
*Does:* writes `.env`, pulls the image, starts the container, waits until Docker says `healthy` (rolls back if it never does). *Expected end:* `Deployment OK.` Then from your PC `curl http://<EC2-IP>/health` → `{"status":"ok","service":"devops-dashboard"}` and open `http://<EC2-IP>/` in a browser.
*Errors:* `pull access denied` → repository is private or the name is wrong (make it public, or run `docker login` on EC2 once with an access token). `no configuration file provided` → you are not in `/opt/devops-intermediate`.

## 8. Elastic IP (a fixed address)
EC2 → **Elastic IPs → Allocate Elastic IP address → Allocate** → select it → **Actions → Associate** → pick your instance → Associate. Use this IP in Security Groups, DNS, the Jenkins `ec2-host` credential and your SSH command. AWS now charges for public IPv4 addresses, and for an Elastic IP that is not attached: release it when you finish (Actions → Release). Check the current price on the EC2 pricing page.

## 9. IAM least privilege
The deployment itself needs **no AWS API keys**: Jenkins uses SSH and Docker Hub. So Jenkins gets no AWS credentials at all.
For you (a human), create an IAM user or Identity Center user with MFA and this policy, not `AdministratorAccess`:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Sid": "ReadOnly", "Effect": "Allow",
      "Action": ["ec2:Describe*", "cloudwatch:GetMetricData", "cloudwatch:GetMetricStatistics", "cloudwatch:ListMetrics", "cloudwatch:DescribeAlarms"],
      "Resource": "*" },
    { "Sid": "ManageOnlyTaggedInstance", "Effect": "Allow",
      "Action": ["ec2:StartInstances", "ec2:StopInstances", "ec2:RebootInstances"],
      "Resource": "arn:aws:ec2:*:*:instance/*",
      "Condition": { "StringEquals": { "aws:ResourceTag/Project": "devops-intermediate" } } }
  ]
}
```
If you use the CloudWatch agent (docs/MONITORING.md), attach an **instance role** with the AWS managed policy `CloudWatchAgentServerPolicy` rather than storing keys on the server.

## 10. Securing secrets
| Secret | Lives in | Never in |
|---|---|---|
| EC2 `.pem` / deploy private key | Your PC (`chmod 400`), Jenkins credential `ec2-ssh-key` | Git, chat, screenshots |
| Docker Hub access token | Jenkins credential `dockerhub-creds` | Jenkinsfile, `.env.production` |
| EC2 address | Jenkins credential `ec2-host` | (not secret, but kept out of code for flexibility) |
| Slack webhook | Jenkins credential `slack-webhook` | Git |
More in `docs/SECURITY.md`.

## 11. HTTPS with Let's Encrypt (only when you own a domain)
The container serves HTTP only. The simple approach: a **host-level Nginx** terminates HTTPS and forwards to the container on `127.0.0.1:8080`.

1. **DNS:** create an `A` record `example.com → <Elastic IP>` (and `www`). Check: `nslookup example.com` shows your IP.
2. **Move the container off port 80 (EC2, as deploy):**
```bash
cd /opt/devops-intermediate
echo "BIND_ADDR=127.0.0.1" >> .env
echo "HOST_PORT=8080" >> .env
docker compose up -d --no-build
curl http://127.0.0.1:8080/health
```
3. **Install host Nginx and Certbot (as ubuntu):**
```bash
sudo apt-get install -y nginx
sudo snap install --classic certbot
sudo ln -sf /snap/bin/certbot /usr/bin/certbot
sudo rm -f /etc/nginx/sites-enabled/default
```
4. Copy `nginx/host-https.conf.example` to `/etc/nginx/sites-available/devops-intermediate`, replace `example.com`, then:
```bash
sudo ln -s /etc/nginx/sites-available/devops-intermediate /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d example.com -d www.example.com
```
*Does:* Certbot proves you control the domain, gets a certificate, edits the Nginx file to add port 443 and an HTTP→HTTPS redirect. *Expected:* `Congratulations! You have successfully enabled HTTPS`. *Errors:* `Timeout during connect` → port 80 not open in the Security Group or DNS not pointing here yet; `too many failed authorizations` → wait an hour (rate limit).
5. **Automatic renewal:** the snap installs a systemd timer.
```bash
systemctl list-timers | grep certbot
sudo certbot renew --dry-run
```
*Expected:* `Congratulations, all simulated renewals succeeded`. Certificates last 90 days and are renewed automatically around day 60.
6. Optional HSTS: after HTTPS works, uncomment the `Strict-Transport-Security` line in `nginx/default.conf`.
7. **Update the pipeline:** change the Jenkins health check stage URL to `https://example.com/health` (an IP address no longer matches the certificate).
