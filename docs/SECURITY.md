# Security Guide

## Secrets: where they may live
| Allowed | Forbidden |
|---|---|
| Jenkins Credentials (`dockerhub-creds`, `ec2-ssh-key`, `ec2-host`, `slack-webhook`) | Git repository, Jenkinsfile, Dockerfile, docs |
| Your PC's `~/.ssh` with `chmod 600/400` | `VITE_*` variables (public in the browser) |
| AWS IAM roles for AWS services | Chat messages, screenshots, tickets |
| `.env` on the server (`chmod 600`, in `.gitignore`) | Docker image layers (build args are visible in image history: only non-secret build args are used here) |

This repository contains **no** AWS credentials, passwords, private keys or tokens. Placeholders such as `your-dockerhub-username` must be replaced by you.

## Checklist
- [ ] MFA on AWS root, GitHub, Docker Hub.
- [ ] SSH: key-only, no root login, no password login (`LINUX_SETUP.md`).
- [ ] SSH port 22 limited to your IP and the Jenkins IP in the Security Group, never `0.0.0.0/0`.
- [ ] Jenkins port 8080 limited to your IP + GitHub webhook ranges; Jenkins admin user has a strong password; "Allow anonymous read access" is off.
- [ ] Separate SSH key for Jenkins, used only for the `deploy` user; `deploy` has no sudo (except the optional Nginx rules).
- [ ] Docker Hub **access token** (not the account password) with the minimum scope.
- [ ] `docker logout` after pushing (done in the Jenkinsfile); credentials used through `withCredentials` so Jenkins masks them in logs; single-quoted `sh '...'` so Groovy never interpolates secrets.
- [ ] UFW enabled with only 22/80/443; automatic security updates: `sudo apt-get install -y unattended-upgrades`.
- [ ] Nginx: version hidden, security headers, hidden files blocked; HSTS only after HTTPS works.
- [ ] Container uses small Alpine images with no Node runtime; keep base images updated (rebuild regularly).
- [ ] GitHub: secret scanning + push protection, branch protection on `production`.
- [ ] IAM: no `AdministratorAccess` for daily use; no AWS keys on servers (use instance roles).
- [ ] CloudWatch alarms and billing budget configured.

## Security headers (set in `nginx/default.conf`)
| Header | Purpose |
|---|---|
| `X-Content-Type-Options: nosniff` | Stops MIME-type guessing |
| `X-Frame-Options: DENY` + CSP `frame-ancestors 'none'` | Prevents clickjacking |
| `Content-Security-Policy` | Only scripts/styles/images from your own domain |
| `Referrer-Policy` | Limits URL leakage |
| `Permissions-Policy` | Disables camera, microphone, geolocation |
| `Strict-Transport-Security` | Forces HTTPS (commented until HTTPS works) |

Check with: `curl -I http://<IP>/` (expected: the headers above in the response).

## If you suspect a leak
Follow Scenario 4 in `TROUBLESHOOTING.md`: **revoke first, clean history second**.
