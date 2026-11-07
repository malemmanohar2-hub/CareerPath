# Deploying CampusHire to production

A step-by-step guide for a college IT person. You do not need to be a Docker expert: you will copy and paste commands, and fill in one settings file.

> **Status of these files:** the Docker, Caddy and CI files were written carefully but could not be build-tested on the machine where they were authored (Docker was not installed there). Do the first deployment on a test server or a test domain, and tick through the checklist in section 6 before real students and companies use it.

Contents

1. [Recommended architecture and why](#1-recommended-architecture-and-why)
2. [Prerequisites](#2-prerequisites)
3. [First-time setup](#3-first-time-setup)
4. [Email (SMTP) setup](#4-email-smtp-setup)
5. [Day-to-day operations](#5-day-to-day-operations) (update, rollback, backups, restore, monitoring, logs, where data lives)
6. [Pre-launch security checklist](#6-pre-launch-security-checklist)
7. [Troubleshooting](#7-troubleshooting)
8. [Alternative: no Docker](#8-alternative-no-docker)
9. [Deploying on a college intranet only (no public domain)](#9-deploying-on-a-college-intranet-only-no-public-domain)

---

## 1. Recommended architecture and why

**One small Linux server, Docker Compose, one domain name, automatic HTTPS.**

```
   Browser
      |  https://placement.college.edu     (ports 80 and 443 only)
      v
 +-----------+  /api/*            +-----------+        +-----------+
 |   web     | -----------------> |  backend  | -----> |    db     |
 |  (Caddy)  |                    | (Spring)  |        |  (MySQL)  |
 |  HTTPS +  |  everything else   +-----------+        +-----------+
 |  website  |  = the React site         |                   |
 +-----------+                           v                   v
       |                         volume "storage"      volume "db_data"
       v                         (resumes, photos)     (all records)
 volume "caddy_data" (certificates)
```

Only `web` is reachable from the internet. The backend and the database live on a private Docker network and have no public ports.

Recommended size: **2 vCPU and 2 GB RAM at the very least; 4 GB RAM is comfortable**, and 20+ GB of SSD disk (resumes and backups grow over time).

### Why this shape

* **One domain for the website and the API.** Login uses secure cookies marked `SameSite=Strict`. Browsers only send such cookies when the website and the API are on the same site. If you put the website on one host (for example `campushire.vercel.app`) and the API on another (`api.example.com`), logins break or loop. Here Caddy serves the website and forwards `/api/*` to the backend, so the browser only ever sees one address.
* **A persistent disk for uploads.** Resumes, photos and documents are stored as files on disk, not in the database. The server needs a disk that survives restarts. That is what the `storage` Docker volume provides.
* **Why not free "platform as a service" hosting** (Render/Railway/Heroku/Vercel/Netlify free tiers): most of them give an *ephemeral* disk, which is wiped on every restart or deploy, so every uploaded resume would silently vanish. They also usually put the frontend and backend on different hosts (see the first point), and free tiers sleep, which makes the first login of the day very slow.
* **Why Docker Compose:** the same three containers run the same way on any machine, an update is one command, and nothing has to be installed by hand except Docker.

### Suitable hosts

| Option | Notes |
|---|---|
| **A server in the college data centre** | Best if IT already runs servers. Needs a public IP or a reverse proxy in front, and a DNS name. Fully under your control. |
| **Hetzner Cloud** (CX22 / CPX11) | Cheapest good option, about 4-6 EUR a month for 2 vCPU / 4 GB. Data centres in Europe and the USA. |
| **DigitalOcean** (Basic droplet, 2 GB or 4 GB) | Simple UI, good tutorials. About 12-24 USD a month. Has a Bangalore region. |
| **AWS Lightsail** (2 GB or 4 GB plan) | Fixed monthly price, Mumbai region, easy snapshots. |
| **Oracle Cloud "Always Free"** (Ampere A1 ARM VM) | Free, but capacity can be hard to get and the free tier is for experiments. The images in this repo are multi-architecture, so ARM works. Do not rely on it for a launch without a backup plan. |

Choose a region close to your students (India: Mumbai/Bangalore/Hyderabad if available). Choose **Ubuntu 22.04 or 24.04 LTS** as the operating system.

---

## 2. Prerequisites

### 2.1 A domain name and a DNS record

1. Decide the address, for example `placement.yourcollege.edu`. Ask whoever manages the college DNS, or use a domain you bought.
2. Create an **A record** (and an AAAA record if the server has a public IPv6 address) for that name pointing to the server's public IP address.
3. Check it from your own computer: `nslookup placement.yourcollege.edu` must print the server's IP. Do not continue until it does (DNS can take from minutes to a few hours).

### 2.2 Ports

The server must be reachable from the internet on **TCP 80** (needed to obtain the certificate), **TCP 443** (the website) and, optionally, **UDP 443** (faster HTTP/3). Also keep **TCP 22** (SSH) open for yourself. In the cloud provider's firewall/security-group settings, allow exactly these.

On the server itself:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw enable
sudo ufw status
```

> Docker publishes ports in a way that bypasses `ufw`. That is why this setup publishes **only** 80 and 443 and never the database or backend ports. Do not add `ports:` entries to `db` or `backend`.

### 2.3 Install Docker and the Compose plugin (Ubuntu 22.04 / 24.04)

Log in over SSH and run these, one block at a time (this is Docker's official install method):

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
```

Let your user run Docker without `sudo` (log out and back in afterwards):

```bash
sudo usermod -aG docker $USER
```

Check:

```bash
docker --version
docker compose version
docker run --rm hello-world
```

### 2.4 Get the code onto the server

```bash
sudo mkdir -p /opt/CampusHire && sudo chown $USER: /opt/CampusHire
git clone <YOUR-REPOSITORY-URL> /opt/CampusHire
cd /opt/CampusHire
```

No Git? Copy the project folder with `scp` or an SFTP program into `/opt/CampusHire`. The folder must contain `docker-compose.yml`, `backend/`, `frontend/` and `deploy/`.

---

## 3. First-time setup

### 3.1 Create and fill in the settings file

```bash
cd /opt/CampusHire
cp .env.production.example .env
chmod 600 .env
nano .env
```

Every line is explained inside the file. The ones you must change:

| Setting | What to put |
|---|---|
| `SITE_ADDRESS` | Your domain, e.g. `placement.yourcollege.edu` (no `https://`). |
| `FRONTEND_URL` | `https://` plus the same domain, no trailing slash. |
| `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD` | Two different strong passwords, letters and digits only. Generate with `openssl rand -hex 16`. |
| `JWT_SECRET` | Run `openssl rand -base64 48` and paste the result. At least 32 characters. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The first Placement Officer account. Password: 10-64 characters with an uppercase letter, a lowercase letter, a digit and a special character. |
| `MAIL_*` | SMTP details, see [section 4](#4-email-smtp-setup). |

`COOKIE_SECURE=true` stays as it is. `MAIL_DEV_CONSOLE` and `DEMO_DATA` are deliberately locked to `false` in `docker-compose.yml`.

**Optional: the AI assistant.** Students get a chat assistant and the resume builder an "Improve with AI" button. Without a key they run in **BASIC mode**
(a built-in guide to the portal and placement preparation, no network calls), so you can skip this entirely. To switch on full AI, add one line to `.env`
and run `docker compose up -d` again:

| Setting | Meaning |
|---|---|
| `ANTHROPIC_API_KEY` | An API key from console.anthropic.com. Empty or missing = BASIC mode. Read only by the backend (the same name is read from `backend/.env` in local development); it is never logged and never sent to a browser. Usage is billed by Anthropic to the key's owner. |
| `CAMPUSHIRE_AI_MODEL` | Optional. Model id, default `claude-opus-5-5`. Any Anthropic model id works (for example a cheaper one). |
| `CAMPUSHIRE_AI_MAX_TOKENS` | Optional. Longest answer in tokens, default `2000`. |
| `CAMPUSHIRE_AI_EFFORT` | Optional. `low` (default), `medium`, `high`, `xhigh` or `max`; blank uses the model's own default. Some older models do not accept an effort setting: leave it blank for those. |

Each student is limited to 12 assistant messages a minute and 100 a day (per server, in memory). The status line on the assistant shows `AI` or `BASIC`.
The server needs outbound HTTPS to `api.anthropic.com`; if it cannot reach it, the chat shows a friendly error and the rest of the portal is unaffected.

Compose refuses to start if a required value is missing, and tells you which one.

### 3.2 Start everything

```bash
docker compose up -d --build
```

The first run downloads images and compiles the backend and the website: expect **5 to 15 minutes**. Later starts take seconds.

### 3.3 Check that it works

```bash
docker compose ps
```

After a minute or two `db` and `backend` must show `healthy` and `web` must be `running`. If `backend` is still `starting`, wait: the first start creates all database tables.

```bash
docker compose logs --tail 50 backend
```

Look for a line like `Started CampusHireApplication` and `Seeded initial admin account for <your email>`.

From the server:

```bash
curl -I https://placement.yourcollege.edu            # expect HTTP/2 200
docker compose exec backend curl -fsS http://127.0.0.1:8085/actuator/health    # expect {"status":"UP"}
```

(The health URL is intentionally **not** reachable from the internet: `https://your-domain/actuator/health` returns 404. That is correct.)

The first request to a new domain can take 10-30 seconds while Caddy obtains the certificate. Watch it with `docker compose logs -f web`.

### 3.4 First login

1. Open `https://placement.yourcollege.edu/login` in a browser.
2. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
3. The admin account is created **only if no admin exists yet** and only if the password meets the policy. If you cannot sign in, check `docker compose logs backend | grep -i admin`: the message `ADMIN_PASSWORD does not meet the password policy` means you must fix the password in `.env` and run `docker compose up -d` again.
4. Go to **Account Settings** and change the password to a new one that only you know.
5. Remove the `ADMIN_PASSWORD` line from `.env` and run `docker compose up -d` (this recreates the backend without the password in its environment). The admin account stays.

---

## 4. Email (SMTP) setup

CampusHire sends verification links, password resets, interview and offer emails over SMTP (STARTTLS on port 587 by default). If email does not work, nobody can verify their account or reset a password, so test it before launch.

**Option A: Gmail / Google Workspace**

1. Use a dedicated account such as `placement.noreply@gmail.com` (or a Workspace mailbox).
2. Turn on 2-Step Verification, then create an **App password** (Google Account > Security > App passwords). Copy the 16 characters.
3. In `.env`:

```
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USERNAME=placement.noreply@gmail.com
MAIL_PASSWORD='abcdefghijklmnop'
MAIL_FROM="CampusHire <placement.noreply@gmail.com>"
```

Gmail limits free accounts to roughly 500 emails a day and rewrites the From address to the account's own. That is fine for a pilot but not for a large college.

**Option B: a generic SMTP provider** (college mail server, Brevo, SendGrid, Amazon SES, Mailgun, Zoho...)

Copy the values from the provider's "SMTP settings" page:

```
MAIL_HOST=smtp.your-provider.com
MAIL_PORT=587
MAIL_USERNAME=<smtp username or api login>
MAIL_PASSWORD='<smtp password or api key>'
MAIL_FROM="CampusHire <no-reply@yourcollege.edu>"
```

Ask the provider to verify your sending domain (SPF and DKIM records) or emails will land in spam.

After editing `.env`: `docker compose up -d` (this restarts the backend with the new values).

**Verify delivery**

1. Open `https://your-domain/register/student` in a private/incognito window and register a test student using a mailbox you can read.
2. Check that the verification email arrives (also look in spam).
3. Sign in as the admin and open **Email Delivery** in the menu. Every email the system tried to send is listed with a status: `SENT` is good; `FAILED` shows the error and when the next automatic retry will happen; `DEAD` means automatic retries were used up and you can press the retry button after fixing the cause.
4. If a row says *"Development mode: printed to the server log, not sent"*, the mail console mode is on. In this deployment that is impossible by design; you would only see it if you changed the compose file.

Common SMTP errors in the "Detail" column: `Authentication failed` (wrong username or app password), `Could not connect` (wrong host/port, or the server's provider blocks outgoing port 587, which some clouds do by default; ask them to unblock it or use their relay).

---

## 5. Day-to-day operations

All commands are run in `/opt/CampusHire`.

### 5.1 Updating to a new version

```bash
cd /opt/CampusHire
./scripts/backup.sh                          # ALWAYS back up first
docker tag campushire-backend:latest campushire-backend:previous   # keep the old images for a quick rollback
docker tag campushire-web:latest campushire-web:previous
git pull                                     # or copy the new files over
docker compose up -d --build
docker compose ps                            # wait until backend is healthy
docker compose logs --tail 50 backend
```

Database changes (Flyway migrations) are applied automatically when the backend starts. They only go forward. Unused old images can be removed later with `docker image prune -f`.

### 5.2 Rolling back

If the new version misbehaves:

* **No database change in the new version (most updates):** go back to the previous code and rebuild:

  ```bash
  git log --oneline -5            # find the previous version
  git checkout <previous-commit-or-tag>
  docker compose up -d --build
  ```

  (Or, without rebuilding: `docker tag campushire-backend:previous campushire-backend:latest`, the same for `campushire-web`, then `docker compose up -d --no-build`.)
* **The new version changed the database** (the logs show Flyway ran new migrations): the old code may not work with the new tables. Roll the code back **and** restore the backup you took just before updating (see 5.4).

### 5.3 Backups

Back up **both** the database and the uploaded files; they belong together.

```bash
./scripts/backup.sh                           # writes to ./backups, keeps the newest 14 of each kind
BACKUP_DIR=/mnt/backup KEEP=30 ./scripts/backup.sh   # custom folder and retention
```

It creates `campushire-db-<timestamp>.sql.gz` (a `mysqldump --single-transaction --routines`, safe to run while the site is live) and `campushire-storage-<timestamp>.tar.gz`.

**Schedule it with cron** (every night at 02:30):

```bash
crontab -e
# add this line:
30 2 * * * /opt/CampusHire/scripts/backup.sh >> /var/log/campushire-backup.log 2>&1
```

(If the log file cannot be created by your user, use `$HOME/campushire-backup.log`.)

On a **Windows** host use `scripts\backup.ps1` and schedule it with Task Scheduler:

```
schtasks /Create /SC DAILY /ST 02:30 /TN "CampusHire backup" /TR "powershell -NoProfile -ExecutionPolicy Bypass -File C:\CampusHire\scripts\backup.ps1"
```

**Copy backups off the server.** A backup that lives only on the same disk is lost with the server. Use `rsync`/`scp` to another machine, a college NAS, or a cloud bucket, and/or switch on your cloud provider's automatic snapshots (Hetzner/DigitalOcean/Lightsail all offer them for a small fee).

### 5.4 Restoring

```bash
ls backups/
./scripts/restore.sh backups/campushire-db-20250101-023000.sql.gz backups/campushire-storage-20250101-023000.tar.gz
```

The script shows a warning and only continues if you type `RESTORE`. It stops the website, **deletes the current database and files**, loads the backup, and starts everything again. **Practise a restore on a test server** before you depend on it; an untested backup is only a hope.

Restoring onto a brand-new server: do sections 2 and 3 (use the same `.env`; keeping the same `JWT_SECRET` is optional, it only decides whether people stay logged in), run `docker compose up -d --build` once, copy the two backup files over, then run `restore.sh`.

### 5.5 Monitoring

* `docker compose ps` shows whether each service is `healthy`.
* `docker stats` shows memory and CPU use per container. If the backend is constantly near its limit, give the server more RAM and raise `BACKEND_MEM_LIMIT` in `.env`.
* `df -h /` shows free disk. `docker system df` shows what Docker is using.
* Free external uptime check: add `https://your-domain/api/auth/session` to UptimeRobot, Better Stack or similar (it is public and returns HTTP 200 while the backend and website are up) and have it email the IT team.
* The restart policy (`unless-stopped`) restarts containers after crashes and after a server reboot.

### 5.6 Viewing logs

```bash
docker compose logs -f --tail 100 backend    # application log (follow with -f, stop with Ctrl+C)
docker compose logs --since 1h web           # web/proxy access log, one JSON object per request
docker compose logs db
```

Container logs are capped (5 files of 10 MB per service) so they cannot fill the disk.

### 5.7 Where the data lives

| Docker volume | Contains | Loss means |
|---|---|---|
| `campushire_db_data` | the MySQL database (all users, jobs, applications...) | everything is lost |
| `campushire_storage` | uploaded resumes, photos, documents | files lost; database rows would point at missing files |
| `campushire_caddy_data` | HTTPS certificates and keys | certificates are re-issued (but Let's Encrypt limits how often) |
| `campushire_caddy_config` | Caddy's saved config | nothing important |

List them with `docker volume ls`. On Linux the files are under `/var/lib/docker/volumes/<name>/_data`.

> **Never run `docker compose down -v` (or `docker volume rm`) on the live server.** The `-v` flag deletes the volumes, i.e. all your data. Plain `docker compose down` / `docker compose stop` is safe.

---

## 6. Pre-launch security checklist

Tick every box before real users arrive.

- [ ] `https://your-domain` opens with a valid padlock (no warning), and `http://your-domain` redirects to https.
- [ ] `COOKIE_SECURE=true` in `.env` (and you can log in; if you cannot, see troubleshooting).
- [ ] `JWT_SECRET` is random, at least 32 characters, generated with `openssl rand -base64 48`, and not the placeholder.
- [ ] `MYSQL_PASSWORD` and `MYSQL_ROOT_PASSWORD` are strong, different, and not the placeholders.
- [ ] `DEMO_DATA` is not set anywhere (it is locked to `false` in `docker-compose.yml`); no `*@demo.campushire.example` users exist.
- [ ] `MAIL_DEV_CONSOLE` is not enabled (locked to `false`), and a real test email was delivered (section 4).
- [ ] The database is not reachable from outside: `docker compose ps` shows **no** `0.0.0.0:3306` for `db` and none for `backend`. From another computer, `nc -vz <server-ip> 3306` and `... 8085` must fail.
- [ ] `https://your-domain/actuator/health` returns 404.
- [ ] Firewall allows only 22, 80, 443 (`sudo ufw status`), plus the provider's cloud firewall.
- [ ] SSH uses keys only: in `/etc/ssh/sshd_config` set `PasswordAuthentication no` and `PermitRootLogin no`, then `sudo systemctl reload ssh`. Test a second SSH session before closing the first.
- [ ] Automatic OS security updates are on: `sudo apt-get install -y unattended-upgrades && sudo dpkg-reconfigure -plow unattended-upgrades`.
- [ ] The first admin password was changed in Account Settings and `ADMIN_PASSWORD` was removed from `.env`.
- [ ] `.env` is `chmod 600`, owned by your admin user, and is not committed to Git or emailed around. Store a copy in the college password manager.
- [ ] Backups run every night, are copied off the server, and a **restore was tested** on a test machine.
- [ ] Only trusted staff have SSH/Docker access to the server (members of the `docker` group effectively have root).
- [ ] If you enabled the AI assistant: `ANTHROPIC_API_KEY` is only in `.env` (`chmod 600`), a spending limit is set on the key in the Anthropic console, and it is not shared or committed.
- [ ] Time is correct on the server (`timedatectl`; NTP on). Wrong time breaks HTTPS and login tokens.
- [ ] A named person owns updates: check for new versions and OS updates at least monthly.

---

## 7. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| **Browser says the connection is not private / certificate not issued** | DNS does not point to this server yet, port 80 or 443 is blocked (cloud firewall or `ufw`), or you used an IP address instead of a domain. Run `docker compose logs web` and look for lines mentioning "error" or "challenge". Fix DNS or the firewall, then `docker compose restart web`. Let's Encrypt allows only a few failed attempts per hour; wait if you hit the limit. |
| **502 Bad Gateway** (or "Service unavailable") from the website | The backend is not up yet or crashed. `docker compose ps`, then `docker compose logs --tail 100 backend`. Typical causes: wrong `MYSQL_PASSWORD`, `JWT_SECRET` shorter than 32 characters, out of memory. It also happens for ~1 minute while the backend restarts. |
| **Backend keeps restarting; log says "Access denied for user"** | The database volume was created earlier with a different password. `MYSQL_*` values only apply when the volume is first created. Either put the old password back in `.env`, or change it inside MySQL: `docker compose exec db sh -c 'MYSQL_PWD=$MYSQL_ROOT_PASSWORD mysql -u root -e "ALTER USER '\''campushire_app'\''@'\''%'\'' IDENTIFIED BY '\''NEW_PASSWORD'\'';"'`. On a brand-new install with no data you can instead start clean (deletes the database!): `docker compose down -v` then `docker compose up -d`. |
| **Login loops: you sign in and are thrown back to the login page** | Cookies are being refused. Check that (a) you open the site over **https** and `COOKIE_SECURE=true`, (b) the site is on the same domain as the API (do not put another proxy/CDN that rewrites the host in between), (c) `FRONTEND_URL` is exactly the address in the browser bar, (d) the server clock is correct. If you test over plain `http://` with `COOKIE_SECURE=true`, the browser silently drops the cookies: use https. |
| **Emails not arriving** | Open admin > **Email Delivery** and read the error. Wrong app password / username, provider blocks port 587, `MAIL_FROM` not allowed by the provider, or the message is in spam. After fixing `.env` run `docker compose up -d`; failed mails are retried automatically, or press retry. |
| **"Request entity too large" / 413 when uploading** | The resume limit is 5 MB. Ask the user for a smaller file. |
| **Out of disk space** | `df -h /` and `docker system df`. Free space: `docker image prune -af` (old images), `docker builder prune -f` (build cache), delete old files in `backups/` (and copy them off first), `sudo journalctl --vacuum-time=7d`. Then consider a bigger disk. Never delete files in `/var/lib/docker/volumes` by hand. |
| **Out of memory; backend killed** | `docker stats` and `docker compose logs backend`. Use a bigger server, or raise `BACKEND_MEM_LIMIT` in `.env` (for 4 GB RAM: `BACKEND_MEM_LIMIT=1536m`, `DB_MEM_LIMIT=1g`). |
| **Forgot the admin password** | Use **Forgot password?** on the login page: a reset link is emailed (email must be working). If email is not working yet, fix email first. |
| **Someone's account is locked** | After 5 wrong passwords an account locks for 15 minutes. It unlocks by itself. |
| **Changed `.env` but nothing changed** | Run `docker compose up -d` (it recreates containers whose settings changed). `docker compose restart` does **not** re-read `.env`. |
| **`docker compose up` says a variable "is required"** | The message names the missing setting in `.env`. |
| **Website shows a blank page after an update** | Hard refresh (Ctrl+F5). Check `docker compose logs web`. |

---

## 8. Alternative: no Docker

Docker is the recommended path because it is repeatable. If your college standard forbids it, you can run the pieces by hand. This is more work to keep correct and secure, and the files in this repo were written for the Docker route; treat the steps below as an outline.

1. **Install** Ubuntu packages: `openjdk-21-jre-headless`, `mysql-server` (8.x), plus Node 20 and `openjdk-21-jdk-headless` + `maven` on the build machine (the server needs only the JRE).
2. **Database:** create the `campushire` database and a limited user. `docs/db-setup.sql` does this (edit the password first). Use `utf8mb4` / `utf8mb4_unicode_ci`.
3. **Build:** `cd backend && mvn -B -DskipTests package` gives `target/campushire-backend-0.1.0.jar`. Copy it to `/opt/campushire/app.jar`. `cd frontend && npm ci && npm run build` gives `frontend/dist`; copy its contents to `/var/www/campushire/`.
4. **Settings:** create `/etc/campushire.env` (owner root, mode 600) with the variables from `.env.production.example` (`DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_NAME=campushire`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET`, `ADMIN_*`, `FRONTEND_URL`, `CORS_ORIGINS`, `COOKIE_SECURE=true`, `MAIL_*`, `APP_TIMEZONE`, `STORAGE_ROOT=/var/lib/campushire/storage`, `SPRING_PROFILES_ACTIVE=prod`). Plain `KEY=value` lines, no `export`, no quotes needed. Create the storage folder owned by a dedicated user: `sudo useradd --system --home /var/lib/campushire campushire && sudo mkdir -p /var/lib/campushire/storage && sudo chown -R campushire: /var/lib/campushire`.
5. **Service:** `/etc/systemd/system/campushire.service`

   ```ini
   [Unit]
   Description=CampusHire backend
   After=network.target mysql.service
   Requires=mysql.service

   [Service]
   User=campushire
   EnvironmentFile=/etc/campushire.env
   ExecStart=/usr/bin/java -XX:MaxRAMPercentage=75 -jar /opt/campushire/app.jar
   Restart=on-failure
   RestartSec=5
   SuccessExitStatus=143
   NoNewPrivileges=true
   ProtectSystem=full
   PrivateTmp=true

   [Install]
   WantedBy=multi-user.target
   ```

   Then `sudo systemctl daemon-reload && sudo systemctl enable --now campushire` and watch `journalctl -u campushire -f`. The backend listens on port 8085; **bind it to localhost only** (add `SERVER_ADDRESS=127.0.0.1` to `/etc/campushire.env`) and do not open that port in the firewall.
6. **Web server:** Caddy is the simplest (automatic HTTPS). `/etc/caddy/Caddyfile`:

   ```
   placement.yourcollege.edu {
       encode zstd gzip
       handle /actuator/* {
           respond "Not found" 404
       }
       handle /api/* {
           request_body {
               max_size 7MB
           }
           reverse_proxy 127.0.0.1:8085
       }
       handle {
           root * /var/www/campushire
           try_files {path} /index.html
           file_server
       }
   }
   ```

   Copy the security headers from `deploy/Caddyfile` too (note that file has a placeholder, `__CSP_INLINE_SCRIPT_HASHES__`, that the Docker build fills in; run `node deploy/csp-hash.mjs frontend/dist/index.html deploy/Caddyfile /tmp/Caddyfile.out` to produce a ready-made copy and adapt its `reverse_proxy` and `root` lines). With nginx you need the same three things: HTTPS (certbot), `location /api/ { proxy_pass http://127.0.0.1:8085; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme; proxy_set_header Host $host; client_max_body_size 7m; }`, and `try_files $uri /index.html;` for everything else. Also set `server.forward-headers-strategy=framework` (the `prod` profile already does).
7. **Backups:** `scripts/backup.sh` assumes Docker. Without Docker use `mysqldump --single-transaction --routines campushire | gzip > ...` and `tar -czf ... -C /var/lib/campushire/storage .` on a cron schedule, with the same retention idea.
8. **Updates:** build the new jar and website, copy them over, `sudo systemctl restart campushire`. Flyway migrates the database at start-up.

---

## 9. Deploying on a college intranet only (no public domain)

If CampusHire is only for use inside the campus network, you do not need a public domain or Let's Encrypt (Let's Encrypt cannot issue certificates for private names).

1. Pick an internal host name and have campus DNS (or each lab's hosts file) point it to the server's internal IP, for example `placement.college.local`.
2. In `.env`:

   ```
   SITE_ADDRESS=placement.college.local
   FRONTEND_URL=https://placement.college.local
   ```

   Keep `COOKIE_SECURE=true`. Cookies marked Secure work over https only, so you still need https.
3. Caddy then creates certificates from its own **internal certificate authority**. Browsers do not trust it by default, so every user would see a warning. To fix that, install Caddy's root certificate on the campus computers (for example through Group Policy / MDM) or have each user trust it once. Export it from the server:

   ```bash
   docker compose cp web:/data/caddy/pki/authorities/local/root.crt ./campushire-root.crt
   ```

   then install `campushire-root.crt` as a trusted root CA. (If your college already runs its own CA, you can instead mount that certificate and key; ask for help with Caddy's `tls` directive.)
4. Everything else (firewall allowing 443 from campus only, backups, updates) is the same. Email still needs an SMTP server the backend can reach: use the college mail relay if the server has no internet access, and remember that links in emails only work for people who can reach the internal name.
5. Do not use a bare IP address or `http://` addresses: the secure cookies would not work.

---

### Quick command reference

```bash
docker compose up -d --build        # start or update
docker compose ps                   # status
docker compose logs -f backend      # logs
docker compose stop                 # stop (data kept)
docker compose up -d                # start / apply .env changes
./scripts/backup.sh                 # backup now
./scripts/restore.sh DB.sql.gz FILES.tar.gz   # restore (destructive!)
```
