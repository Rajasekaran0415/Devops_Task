# Linux Administration Guide (Ubuntu on EC2)

**Where:** every command here runs in the **Linux EC2 terminal** (after `ssh ubuntu@<ip>`) unless it says "your PC". `sudo` means "run as administrator". Lines starting with `#` are comments.

## 1. Create a Linux user for deployments

```bash
sudo adduser deploy
```
*Does:* creates user `deploy` with a home folder. It asks for a password and details; press Enter to skip the details. *Expected:* `Adding new user 'deploy' ...` and finally `Is the information correct? [Y/n]`.
*Error:* `The user 'deploy' already exists` → it is already created; continue.

Principle: `deploy` can run Docker but has **no sudo**. Administration is done with the `ubuntu` user.

```bash
sudo passwd -l deploy
```
*Does:* locks the password so nobody can log in with it; only an SSH key will work. *Expected:* `passwd: password expiry information changed.`

## 2. SSH key authentication

**Your PC (PowerShell or Git Bash):** create a key pair for the deploy user.
```bash
ssh-keygen -t ed25519 -C "deploy-key" -f ~/.ssh/devops_deploy
```
*Does:* creates `devops_deploy` (private, never share) and `devops_deploy.pub` (public, safe to share). Press Enter for an empty passphrase only for the Jenkins key; use a passphrase for your personal key. *Expected:* `Your public key has been saved in ...devops_deploy.pub`.

```bash
cat ~/.ssh/devops_deploy.pub
```
*Does:* prints the public key (one line starting with `ssh-ed25519`). Copy it.

**EC2 terminal (as ubuntu):**
```bash
sudo mkdir -p /home/deploy/.ssh
sudo nano /home/deploy/.ssh/authorized_keys      # paste the public key, Ctrl+O Enter, Ctrl+X
sudo chown -R deploy:deploy /home/deploy/.ssh
sudo chmod 700 /home/deploy/.ssh
sudo chmod 600 /home/deploy/.ssh/authorized_keys
```
*Does:* installs the key and sets strict permissions (SSH ignores keys with loose permissions).

**Your PC:** test (keep your existing ubuntu session open!)
```bash
ssh -i ~/.ssh/devops_deploy deploy@<EC2-IP>
```
*Expected:* `deploy@ip-...:~$`. *Errors:* `Permission denied (publickey)` → wrong key/permissions, check `ls -ld /home/deploy/.ssh` shows `drwx------`. `UNPROTECTED PRIVATE KEY FILE` → `chmod 600 ~/.ssh/devops_deploy`.

**Disable password login and root login (EC2, as ubuntu):**
```bash
sudo nano /etc/ssh/sshd_config.d/99-hardening.conf
```
Put in the file:
```
PasswordAuthentication no
PermitRootLogin no
PubkeyAuthentication yes
```
```bash
sudo sshd -t && sudo systemctl restart ssh
```
*Does:* `sshd -t` checks the syntax (no output = OK), then restarts the SSH service (called `ssh` on Ubuntu). *Danger:* test a **new** SSH window before closing the old one, otherwise a mistake locks you out.

## 3. File permissions

```bash
ls -l /opt/devops-intermediate
```
*Expected:* lines such as `-rw-r----- 1 deploy deploy 120 Jan 1 10:00 .env`. Reading it: first letter `-` file / `d` folder, then 3 groups (owner, group, others) of `r`ead `w`rite e`x`ecute.

| Command | Meaning |
|---|---|
| `chmod 600 file` | owner read/write only (private keys, `.env`) |
| `chmod 640 file` | owner rw, group read |
| `chmod 644 file` | everyone can read (public content) |
| `chmod 700 dir` / `750 dir` | private folder / group can enter |
| `chmod 750 script.sh` | owner and group may run the script |
| `chown deploy:deploy file` | change owner and group |

Never use `chmod 777`: it lets every user modify the file.

## 4. UFW firewall

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```
*Does:* allows SSH (22), HTTP, HTTPS and blocks everything else incoming; `enable` turns it on. **Allow SSH first**, or you lock yourself out. *Expected:* `Status: active` and the three rules.
*Important:* Docker writes its own iptables rules, so a port published by Docker (`-p 80:80`) can bypass UFW. That is why we only publish 80 (intended) and the AWS **Security Group** is your first firewall; UFW is the second.
Remove a rule: `sudo ufw delete allow 80/tcp`. Jenkins server only: `sudo ufw allow 8080/tcp`.

## 5. Monitor CPU, memory, disk

| Command | What it shows | Healthy sign |
|---|---|---|
| `uptime` | load averages (1/5/15 min) | below number of CPUs |
| `top` (quit `q`) or `htop` | live processes, CPU % | no process stuck at 100% |
| `free -h` | memory | `available` not near 0 |
| `df -h` | disk space per partition | `/` below 80% `Use%` |
| `du -sh /var/lib/docker` | size of Docker data | |
| `vmstat 1 5` | CPU, memory, swap each second | `si/so` (swap) near 0 |
| `ps aux --sort=-%mem \| head` | top memory users | |

## 6. Manage services (systemd)

```bash
sudo systemctl status docker      # is it running? (q to quit)
sudo systemctl start docker       # start now
sudo systemctl stop docker        # stop now
sudo systemctl restart docker     # stop + start
sudo systemctl enable docker      # start automatically at boot
sudo systemctl is-enabled docker  # expected: enabled
sudo journalctl -u docker -n 50   # last 50 log lines of that service
```
*Expected from status:* `Active: active (running)`. *Error:* `Unit xyz.service could not be found` → the package is not installed.

## 7. Automatic restart after reboot

1. `sudo systemctl enable docker containerd` → Docker itself starts at boot.
2. `restart: unless-stopped` in `docker-compose.yml` → Docker restarts the app container at boot (and after crashes) unless you stopped it manually.
3. Test it:
```bash
sudo reboot
```
Wait ~1 minute, SSH in again, then `docker ps`. *Expected:* `devops-intermediate` is `Up` seconds ago `(healthy)`.

## 8. Troubleshooting a Linux server

| Symptom | Commands | Typical fix |
|---|---|---|
| Can't SSH | AWS console → instance status checks; `ssh -v ...` | Security Group port 22 for your *current* IP; correct key and user |
| Server slow | `top`, `free -h`, `df -h` | Kill/stop heavy process; add swap or bigger instance |
| Disk full | `df -h`, `sudo du -xh / --max-depth=1 \| sort -h \| tail`, `docker system df` | `docker image prune -a`, `sudo journalctl --vacuum-time=7d` |
| Port not listening | `sudo ss -tulpn \| grep :80` | Start the container/service |
| Service failed | `systemctl status X`, `journalctl -u X -xe` | Read the error, fix config, restart |
| Out of memory | `sudo dmesg \| grep -i "killed process"` | Larger instance, fewer processes |
| Who logged in | `last -n 10`, `sudo tail /var/log/auth.log` | Look for unknown IPs |
| Network | `ping -c 3 8.8.8.8`, `curl -I https://hub.docker.com` | Check Security Group outbound rules, DNS |
