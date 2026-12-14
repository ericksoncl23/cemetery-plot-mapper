# Rocky Linux 9 Installation & Nginx Deployment Guide

Step-by-step instructions to deploy **PlotMapper GIS** on a **Rocky Linux 9** server behind **Nginx** with **Let's Encrypt HTTPS** on your domain (e.g., `cemetery.example.com`).

---

## 1. Point DNS

In the DNS records for your domain (`example.com`), create an **A record**:

| Type | Host / Name | Value | TTL |
| :--- | :--- | :--- | :--- |
| `A` | `cemetery` | `<your-rocky-linux-server-IPv4>` | `300` (or Auto) |

*(Optional: Add an `AAAA` record if your server also uses IPv6.)*

---

## 2. Install Node.js 22 LTS, Git, and Nginx

Next.js 16 requires **Node.js 20.9+** (Node.js 22 LTS recommended):

```bash
sudo dnf update -y
curl -fsSL https://rpm.nodesource.com/setup_22.x | sudo bash -
sudo dnf install -y nodejs git nginx openssl

# Verify versions
node -v
npm -v
```

---

## 3. Create Service User, Clone Repository & Build

Running the app under a dedicated `plotmapper` system user ensures SQLite has proper write permissions for `prod.db` and its journal/WAL files inside `prisma/`:

```bash
sudo useradd -r -m -d /var/www/plot-mapper -s /bin/bash plotmapper
sudo -u plotmapper git clone https://github.com/ericksoncl23/cemetery-plot-mapper.git /var/www/plot-mapper/app
```

### Configure Environment Variables (`.env`)

Replace `ADMIN_EMAIL` and `ADMIN_PASSWORD` below with your initial Sexton/Admin login credentials:

```bash
sudo -u plotmapper tee /var/www/plot-mapper/app/.env > /dev/null <<EOF
DATABASE_URL="file:./prod.db"
AUTH_SECRET="$(openssl rand -hex 32)"
ADMIN_EMAIL="admin@example.com"
ADMIN_PASSWORD="ChangeThisStrongPassword!"
EOF

sudo chmod 600 /var/www/plot-mapper/app/.env
```

### Install Dependencies, Initialize SQLite & Build Next.js

```bash
sudo -u plotmapper bash -c '
  cd /var/www/plot-mapper/app
  npm install
  npx prisma generate
  npx prisma db push
  npm run build
'
```

---

## 4. Create `systemd` Service (Auto-Start on Boot)

Bind Next.js exclusively to `127.0.0.1:3000` so public traffic only enters through Nginx:

```bash
sudo tee /etc/systemd/system/plot-mapper.service > /dev/null <<'EOF'
[Unit]
Description=PlotMapper GIS
After=network.target

[Service]
Type=simple
User=plotmapper
Group=plotmapper
WorkingDirectory=/var/www/plot-mapper/app
Environment=NODE_ENV=production
Environment=HOSTNAME=127.0.0.1
Environment=PORT=3000
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now plot-mapper
sudo systemctl status plot-mapper
```

---

## 5. Configure Nginx for Your Domain

Create `/etc/nginx/conf.d/plot-mapper.conf` (replace `cemetery.example.com` with your domain). This includes edge rate limiting on `/api/auth/login` and hides the Nginx version banner:

```bash
sudo tee /etc/nginx/conf.d/plot-mapper.conf > /dev/null <<'EOF'
limit_req_zone $binary_remote_addr zone=plotmapper_login:10m rate=10r/m;

server {
    listen 80;
    listen [::]:80;
    server_name cemetery.example.com;

    server_tokens off;

    # Allow larger CSV roster & photo uploads
    client_max_body_size 20M;

    # Strict rate limiting on staff sign-in endpoint
    location = /api/auth/login {
        limit_req zone=plotmapper_login burst=5 nodelay;
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
EOF
```

---

## 6. Configure Rocky Linux 9 SELinux & Firewall

On Rocky Linux 9, **SELinux is Enforcing by default** and blocks Nginx from connecting to local port `3000` (`502 Bad Gateway`) unless `httpd_can_network_connect` is enabled:

```bash
# Allow Nginx reverse proxy connections in SELinux
sudo setsebool -P httpd_can_network_connect 1

# Open HTTP (80) & HTTPS (443) in firewalld
sudo firewall-cmd --permanent --add-service=http
sudo firewall-cmd --permanent --add-service=https
sudo firewall-cmd --reload

# Validate config and enable Nginx
sudo nginx -t
sudo systemctl enable --now nginx
```

---

## 7. Enable HTTPS with Let's Encrypt (Certbot)

Once your domain (`cemetery.example.com`) resolves to your server's IP:

```bash
sudo dnf install -y epel-release
sudo dnf install -y certbot python3-certbot-nginx

sudo certbot --nginx -d cemetery.example.com
sudo systemctl enable --now certbot-renew.timer
```

Certbot automatically installs the SSL certificate, configures HTTP → HTTPS redirects, and schedules automatic renewals.

---

## 8. How to Update the Site

Because `.env`, `prisma/*.db`, and `/uploads/` are excluded in `.gitignore`, updating code from GitHub **preserves all live plots, deeds, burials, staff accounts, and uploaded plot pictures** on your server.

### Step 1 — Push Changes from Your Local Machine (Windows)

After making and testing changes locally in your `plot-mapper` directory:

```powershell
git status
git add -A
git commit -m "Describe your update"
git push origin main
```

### Step 2 — Pull, Rebuild & Restart on Rocky Linux 9

SSH into your Rocky Linux 9 server and run:

```bash
# 1. Back up live SQLite database & uploaded plot photos first
sudo mkdir -p /var/backups/plot-mapper
sudo cp /var/www/plot-mapper/app/prisma/prod.db "/var/backups/plot-mapper/prod-$(date +%F-%H%M).db"
sudo cp -r /var/www/plot-mapper/app/uploads "/var/backups/plot-mapper/uploads-$(date +%F-%H%M)" 2>/dev/null || true

# 2. Fetch latest code, sync schema, and rebuild production bundle
sudo -u plotmapper bash -c '
  set -e
  cd /var/www/plot-mapper/app
  git fetch origin main
  git reset --hard origin/main
  npm install
  npx prisma generate
  npx prisma db push
  npm run build
'

# 3. Restart the Next.js systemd service
sudo systemctl restart plot-mapper
sudo systemctl status plot-mapper --no-pager
```

> **Note:** Using `git fetch origin main` + `git reset --hard origin/main` prevents `package-lock.json` merge conflicts while leaving untracked server files (`.env`, `prisma/prod.db`, and `uploads/`) completely untouched.

### Optional: Create a 1-Command `update-cemetery` Shortcut on Rocky Linux

Run this once on your server so future updates only take `sudo update-cemetery`:

```bash
sudo tee /usr/local/bin/update-cemetery > /dev/null <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

echo "==> Backing up SQLite database & uploaded photos..."
mkdir -p /var/backups/plot-mapper
cp /var/www/plot-mapper/app/prisma/prod.db "/var/backups/plot-mapper/prod-$(date +%F-%H%M).db" 2>/dev/null || true
cp -r /var/www/plot-mapper/app/uploads "/var/backups/plot-mapper/uploads-$(date +%F-%H%M)" 2>/dev/null || true

echo "==> Pulling latest code from GitHub & building..."
sudo -u plotmapper bash -c '
  set -e
  cd /var/www/plot-mapper/app
  git fetch origin main
  git reset --hard origin/main
  npm install
  npx prisma generate
  npx prisma db push
  npm run build
'

echo "==> Restarting plot-mapper service..."
systemctl restart plot-mapper
systemctl is-active --quiet plot-mapper && echo "✓ PlotMapper GIS updated and running!"
EOF

sudo chmod +x /usr/local/bin/update-cemetery
```

Then anytime you push to GitHub, just SSH in and run:

```bash
sudo update-cemetery
```

---

## 9. URLs, Logs & Troubleshooting

### Live URLs
- **Public Visitor Grave Search**: `https://cemetery.example.com/`
- **Staff GIS Admin Panel**: `https://cemetery.example.com/adminpanel`
- **Staff Sign-In**: `https://cemetery.example.com/login`

### Viewing Live Application Logs
```bash
sudo journalctl -u plot-mapper -f
```

---

## 10. Full Backup & Restore Procedures

### What Needs to Be Backed Up

All live cemetery data lives outside of Git in three locations on the server:

| Component | Path on Server | Contains |
| :--- | :--- | :--- |
| **SQLite Database** | `/var/www/plot-mapper/app/prisma/prod.db` | All sections, plot polygons/coordinates, burials/interments, ROI deeds, and staff accounts |
| **Uploaded Photos** | `/var/www/plot-mapper/app/uploads/` | All uploaded plot & headstone photographs (`/api/uploads/...`) |
| **Environment Config** | `/var/www/plot-mapper/app/.env` | `DATABASE_URL`, `AUTH_SECRET`, and initial admin credentials |
| **Server Config *(optional)*** | `/etc/systemd/system/plot-mapper.service` & `/etc/nginx/conf.d/plot-mapper.conf` | Systemd service and Nginx reverse-proxy config for bare-metal rebuilds |

> **Important (SQLite Integrity):** Always use `sqlite3`'s online `.backup` command (or stop `plot-mapper` first) rather than raw `cp` on an active database. Online `.backup` guarantees a clean, transactionally consistent database snapshot with zero downtime.

---

### A. Install the 1-Command Full Backup Script (`backup-cemetery`)

Install `sqlite` (if not already present) and create `/usr/local/bin/backup-cemetery`, which creates a single compressed archive containing a consistent SQLite snapshot, all uploaded photos, `.env`, and server configs, and automatically prunes archives older than 30 days:

```bash
sudo dnf install -y sqlite

sudo tee /usr/local/bin/backup-cemetery > /dev/null <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/var/www/plot-mapper/app"
BACKUP_DIR="/var/backups/plot-mapper"
RETENTION_DAYS=30
STAMP="$(date +%F-%H%M%S)"
STAGE_DIR="$(mktemp -d)"
ARCHIVE="${BACKUP_DIR}/plot-mapper-full-${STAMP}.tar.gz"

trap 'rm -rf "${STAGE_DIR}"' EXIT

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "==> Creating consistent SQLite snapshot..."
mkdir -p "${STAGE_DIR}/prisma"
sqlite3 "${APP_DIR}/prisma/prod.db" ".timeout 5000" ".backup '${STAGE_DIR}/prisma/prod.db'"

# Verify snapshot integrity before archiving
INTEGRITY="$(sqlite3 "${STAGE_DIR}/prisma/prod.db" "PRAGMA integrity_check;")"
if [[ "${INTEGRITY}" != "ok" ]]; then
  echo "ERROR: SQLite integrity check failed: ${INTEGRITY}" >&2
  exit 1
fi

echo "==> Copying uploaded headstone photos & .env..."
if [[ -d "${APP_DIR}/uploads" ]]; then
  cp -a "${APP_DIR}/uploads" "${STAGE_DIR}/uploads"
else
  mkdir -p "${STAGE_DIR}/uploads"
fi

if [[ -f "${APP_DIR}/.env" ]]; then
  cp -a "${APP_DIR}/.env" "${STAGE_DIR}/.env"
fi

echo "==> Copying systemd & Nginx configs (if present)..."
mkdir -p "${STAGE_DIR}/server-config"
cp -a /etc/systemd/system/plot-mapper.service "${STAGE_DIR}/server-config/" 2>/dev/null || true
cp -a /etc/nginx/conf.d/plot-mapper.conf "${STAGE_DIR}/server-config/" 2>/dev/null || true

echo "==> Packaging full backup archive..."
tar -czf "${ARCHIVE}" -C "${STAGE_DIR}" .
chmod 600 "${ARCHIVE}"

echo "==> Pruning backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -maxdepth 1 -name "plot-mapper-full-*.tar.gz" -mtime +"${RETENTION_DAYS}" -delete

echo "✓ Full backup saved: ${ARCHIVE} ($(du -h "${ARCHIVE}" | cut -f1))"
EOF

sudo chmod +x /usr/local/bin/backup-cemetery
```

Run a manual full backup anytime with:

```bash
sudo backup-cemetery
```

---

### B. Automate Daily Backups & Copy Off-Site

#### Schedule Automatic Daily Backups (2:30 AM)

```bash
sudo tee /etc/cron.d/plot-mapper-backup > /dev/null <<'EOF'
30 2 * * * root /usr/local/bin/backup-cemetery >> /var/log/plot-mapper-backup.log 2>&1
EOF
sudo chmod 644 /etc/cron.d/plot-mapper-backup
```

#### Copy Backups Off-Site (Recommended)

Local backups protect against accidental edits or bad updates, but **off-site copies** protect against server hardware failure.

From your Windows PC (PowerShell), pull the latest backup archive down via `scp`:

```powershell
mkdir C:\Backups\plot-mapper -Force
scp root@<your-server-ip-or-domain>:/var/backups/plot-mapper/plot-mapper-full-*.tar.gz C:\Backups\plot-mapper\
```

*(You can also download portable **GeoJSON** and **CSV** snapshots anytime from the top bar of `/adminpanel` for spreadsheet / QGIS archival.)*

---

### C. Verify a Backup Archive Before Relying on It

Check archive contents and verify SQLite integrity without touching the live site:

```bash
BACKUP_FILE="/var/backups/plot-mapper/plot-mapper-full-YYYY-MM-DD-HHMMSS.tar.gz"

# 1. List archive contents
tar -tzf "${BACKUP_FILE}" | head -n 40

# 2. Test SQLite database integrity inside a temporary directory
TEST_DIR="$(mktemp -d)"
tar -xzf "${BACKUP_FILE}" -C "${TEST_DIR}" prisma/prod.db
sqlite3 "${TEST_DIR}/prisma/prod.db" "PRAGMA integrity_check;"
sqlite3 "${TEST_DIR}/prisma/prod.db" "SELECT (SELECT COUNT(*) FROM Section) AS sections, (SELECT COUNT(*) FROM Plot) AS plots, (SELECT COUNT(*) FROM Interment) AS burials, (SELECT COUNT(*) FROM Deed) AS deeds;"
rm -rf "${TEST_DIR}"
```

A healthy backup returns `ok` followed by your expected section, plot, burial, and deed counts.

---

### D. Restore Procedure 1 — Rollback on the Same Server

Use this to restore the database, uploaded headstone photos, and `.env` from a full `.tar.gz` backup archive on your existing Rocky Linux 9 server:

```bash
# Set the exact backup archive you want to restore
BACKUP_FILE="/var/backups/plot-mapper/plot-mapper-full-YYYY-MM-DD-HHMMSS.tar.gz"
APP_DIR="/var/www/plot-mapper/app"

# 1. Take a safety backup of the current state first
sudo backup-cemetery

# 2. Stop the application before modifying SQLite or uploads
sudo systemctl stop plot-mapper

# 3. Extract the backup archive into a temporary staging folder
STAGE_DIR="$(mktemp -d)"
sudo tar -xzf "${BACKUP_FILE}" -C "${STAGE_DIR}"

# 4. Verify the backup's SQLite database is healthy
sudo sqlite3 "${STAGE_DIR}/prisma/prod.db" "PRAGMA integrity_check;"

# 5. Remove any stale SQLite WAL/SHM journal files and restore prod.db
sudo rm -f "${APP_DIR}/prisma/prod.db" "${APP_DIR}/prisma/prod.db-wal" "${APP_DIR}/prisma/prod.db-shm" "${APP_DIR}/prisma/prod.db-journal"
sudo cp "${STAGE_DIR}/prisma/prod.db" "${APP_DIR}/prisma/prod.db"

# 6. Restore uploaded headstone photos
sudo rm -rf "${APP_DIR}/uploads"
if [[ -d "${STAGE_DIR}/uploads" ]]; then
  sudo cp -a "${STAGE_DIR}/uploads" "${APP_DIR}/uploads"
else
  sudo mkdir -p "${APP_DIR}/uploads/plots"
fi

# 7. (Optional) Restore .env if secrets/credentials also need rollback
if [[ -f "${STAGE_DIR}/.env" ]]; then
  sudo cp "${STAGE_DIR}/.env" "${APP_DIR}/.env"
  sudo chmod 600 "${APP_DIR}/.env"
fi

# 8. Fix file ownership for the plotmapper service user and clean up temp dir
sudo chown -R plotmapper:plotmapper "${APP_DIR}/prisma" "${APP_DIR}/uploads" "${APP_DIR}/.env"
sudo rm -rf "${STAGE_DIR}"

# 9. Sync Prisma schema (safe if code is newer than the backup) and restart
sudo -u plotmapper bash -c 'cd /var/www/plot-mapper/app && npx prisma db push'
sudo systemctl start plot-mapper
sudo systemctl status plot-mapper --no-pager
```

*(If you only need to restore a standalone `.db` file from the older update-script backup format, follow steps 2, 5, 8, and 9 using `/var/backups/plot-mapper/prod-YYYY-MM-DD-HHMM.db`.)*

---

### E. Restore Procedure 2 — Full Disaster Recovery to a Brand-New Server

Use this if your original server is lost and you need to rebuild your PlotMapper GIS server from scratch using an off-site `.tar.gz` backup:

1. **Provision the new Rocky Linux 9 server** and complete **Sections 1–2** above (point DNS A record to the new IP, install Node.js 22 LTS, Git, Nginx, OpenSSL, and `sqlite`):
   ```bash
   sudo dnf install -y sqlite
   ```
2. **Create the `plotmapper` user and clone the repository**:
   ```bash
   sudo useradd -r -m -d /var/www/plot-mapper -s /bin/bash plotmapper
   sudo -u plotmapper git clone https://github.com/ericksoncl23/cemetery-plot-mapper.git /var/www/plot-mapper/app
   ```
3. **Upload your off-site backup archive** to the new server (from Windows PowerShell):
   ```powershell
   scp C:\Backups\plot-mapper\plot-mapper-full-YYYY-MM-DD-HHMMSS.tar.gz root@<new-server-ip>:/tmp/restore.tar.gz
   ```
4. **Extract database, uploaded photos, `.env`, and server configs on the new server**:
   ```bash
   APP_DIR="/var/www/plot-mapper/app"
   STAGE_DIR="$(mktemp -d)"
   sudo tar -xzf /tmp/restore.tar.gz -C "${STAGE_DIR}"

   sudo cp "${STAGE_DIR}/prisma/prod.db" "${APP_DIR}/prisma/prod.db"
   sudo rm -rf "${APP_DIR}/uploads"
   sudo cp -a "${STAGE_DIR}/uploads" "${APP_DIR}/uploads"
   sudo cp "${STAGE_DIR}/.env" "${APP_DIR}/.env"

   sudo chown -R plotmapper:plotmapper "${APP_DIR}/prisma" "${APP_DIR}/uploads" "${APP_DIR}/.env"
   sudo chmod 600 "${APP_DIR}/.env"

   # Restore systemd & Nginx configs if included (otherwise follow Sections 4 & 5)
   sudo cp "${STAGE_DIR}/server-config/plot-mapper.service" /etc/systemd/system/ 2>/dev/null || true
   sudo cp "${STAGE_DIR}/server-config/plot-mapper.conf" /etc/nginx/conf.d/ 2>/dev/null || true

   sudo rm -rf "${STAGE_DIR}" /tmp/restore.tar.gz
   ```
5. **Install dependencies, generate Prisma client, and build**:
   ```bash
   sudo -u plotmapper bash -c '
     set -e
     cd /var/www/plot-mapper/app
     npm install
     npx prisma generate
     npx prisma db push
     npm run build
   '
   ```
6. **Enable `systemd`, SELinux, Firewall, Nginx, and HTTPS**:
   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now plot-mapper

   sudo setsebool -P httpd_can_network_connect 1
   sudo firewall-cmd --permanent --add-service=http
   sudo firewall-cmd --permanent --add-service=https
   sudo firewall-cmd --reload

   sudo nginx -t
   sudo systemctl enable --now nginx
   ```
   Then run **Section 7 (Certbot)** to issue a fresh Let's Encrypt HTTPS certificate on the new server, and re-install the daily backup script from **Section 10A–B**.
7. **Post-Restore Verification Checklist**:
   - Open `https://cemetery.example.com/` and verify sections, plots, memorials, and Walk-to-Plot directions load cleanly.
   - Click a plot with a headstone photo to confirm `/uploads/plots/` images render properly.
   - Sign in at `https://cemetery.example.com/login` with your restored staff credentials and confirm `/adminpanel` shows all plots, deeds, and burials.
