# Monitoring and Log Commands

**Where:** the app server's EC2 terminal (as `deploy` or `ubuntu`). The app's Nginx runs **inside the container**, so `systemctl status nginx` only works if you installed a host Nginx (HTTPS option).

## Docker

| Command | What it tells you | Expected / meaning |
|---|---|---|
| `docker ps` | Running containers | `devops-intermediate ... Up 5 minutes (healthy)` |
| `docker ps -a` | Including stopped | `Exited (1)` = crashed |
| `docker logs --tail 50 devops-intermediate` | Last 50 log lines (Nginx access/error) | `GET / 200` lines |
| `docker logs -f devops-intermediate` | Follow live (Ctrl+C) | |
| `docker inspect devops-intermediate` | Full JSON config/state | search `"Health"`, `"RestartCount"` |
| `docker inspect --format '{{.State.Health.Status}}' devops-intermediate` | Just the health | `healthy` |
| `docker stats --no-stream` | CPU/memory per container | tiny: ~5 MB, <1% CPU |
| `docker system df` | Space used by images | clean with `docker image prune -a` |
| `docker exec devops-intermediate nginx -t` | Validate the Nginx config | `syntax is ok` |

## System and host Nginx
| Command | Meaning |
|---|---|
| `systemctl status docker` | Docker daemon running? |
| `systemctl status nginx` | Host Nginx (only with HTTPS option); `Active: active (running)` |
| `sudo journalctl -u docker -n 100 --no-pager` | Docker daemon logs |
| `sudo journalctl -u nginx -f` | Follow host Nginx service log |
| `sudo journalctl -p err -b` | All errors since last boot |
| `top` / `htop`, `free -h`, `df -h`, `uptime` | CPU / memory / disk / load (see `LINUX_SETUP.md` section 5) |
| `sudo tail -f /var/log/nginx/access.log` and `error.log` | Host Nginx logs (HTTPS option) |
| `sudo ss -tulpn \| grep -E ':80\|:443\|:8080'` | Which program listens on which port |

Container Nginx logs go to `docker logs` (the official image links them to stdout/stderr); the files in `/var/log/nginx` inside the container are symlinks.

## CloudWatch basic monitoring
1. **Free default metrics** (every 5 minutes): EC2 console → instance → **Monitoring** tab: CPUUtilization, NetworkIn/Out, StatusCheckFailed. They do **not** include memory or disk.
2. **Create an alarm:** CloudWatch → Alarms → Create alarm → Select metric → EC2 → Per-Instance → `CPUUtilization` → Threshold `> 80` for 2 periods → Notification: create an SNS topic and your email (confirm the email AWS sends). Repeat for `StatusCheckFailed`.
3. **Memory and disk (optional):** attach an IAM role with `CloudWatchAgentServerPolicy` to the instance (EC2 → Actions → Security → Modify IAM role), then on the server:
```bash
wget https://amazoncloudwatch-agent.s3.amazonaws.com/ubuntu/amd64/latest/amazon-cloudwatch-agent.deb
sudo dpkg -i -E ./amazon-cloudwatch-agent.deb
sudo tee /opt/aws/amazon-cloudwatch-agent/etc/config.json >/dev/null <<'JSON'
{"metrics":{"append_dimensions":{"InstanceId":"${aws:InstanceId}"},
 "metrics_collected":{"mem":{"measurement":["mem_used_percent"]},
                      "disk":{"measurement":["used_percent"],"resources":["/"]}}}}
JSON
sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -c file:/opt/aws/amazon-cloudwatch-agent/etc/config.json -s
```
*Does:* installs the agent and sends memory/disk to CloudWatch namespace `CWAgent`. *Check:* `sudo systemctl status amazon-cloudwatch-agent`. *Error:* no metrics after 10 min → instance role missing, or t-series ARM instance needs the `arm64` package URL.
