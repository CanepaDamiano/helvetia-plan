# HelvetiaPlan Sync Server

A lightweight, zero-dependency Node.js server that syncs **HelvetiaPlan** data across Debian Linux and Android on **any Linux or Docker host** (VPS, home server, mini PC, NAS, or Raspberry Pi).

Features:
- Bearer token authentication (`timingSafeEqual` over SHA-256)
- Atomic state persistence (`state.json`) and optimistic-locking conflict detection (`409 Conflict`)
- Rotating JSON backup snapshots
- Read-only subscribable iCalendar (`.ics`) feeds (`all.ics`, `classes.ics`, `tasks.ics`) with a separate HMAC-derived token
- Optional real-time **Google Calendar API (OAuth 2.0)** push sync with per-category filters and automatic calendar cleanup on disconnect

## Option 1: Docker Compose (Recommended)

On any Linux server (x86_64 or ARM64):

```bash
cd helvetia-plan-sync
cp .env.example .env

# Generate a strong random secret token:
openssl rand -hex 24
# Paste it as SYNC_TOKEN=... inside .env

docker compose up -d --build
```

Verify it is running:

```bash
curl http://localhost:8787/api/health
```

Data and rotating snapshots are stored in `./data/` (`state.json`, `backups/`, and optional `google-calendar.json`). Note: the container runs as non-root user `node` (`uid 1000`), so ensure `./data` is writable by `1000:1000` (`sudo chown -R 1000:1000 ./data`).

## Option 2: systemd (Without Docker)

```bash
sudo mkdir -p /opt/helvetia-sync
sudo cp package.json server.mjs ics.mjs googleCalendar.mjs .env.example helvetia-sync.service /opt/helvetia-sync/
cd /opt/helvetia-sync
sudo cp .env.example .env
sudo nano .env  # set SYNC_TOKEN

# Adjust User= in /opt/helvetia-sync/helvetia-sync.service as needed
sudo cp helvetia-sync.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now helvetia-sync
sudo systemctl status helvetia-sync
```

## HTTPS Reverse Proxy & Remote Access

Expose the sync server over HTTPS rather than raw HTTP (see [`Caddyfile.example`](Caddyfile.example)):

- **Caddy + Port Forwarding / Domain**: reverse-proxy `https://sync.example.com` (or a subpath like `/helvetia-sync/*`) to `127.0.0.1:8787` / `helvetia-sync:8787`.
- **Tailscale / WireGuard / Cloudflare Tunnel**: reach your server securely from mobile without opening router ports.

## Optional: Real-Time Google Calendar API (OAuth 2.0)

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable **Google Calendar API**.
2. Configure the **OAuth consent screen** (External, add your Google account as a Test user).
3. Create an **OAuth Client ID** (Web application) with redirect URI:
   ```text
   https://<your-public-base-url>/api/google/callback
   ```
4. Set these variables in `.env` and restart the server:
   ```env
   PUBLIC_BASE_URL=https://sync.example.com/helvetia-sync
   GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=your-client-secret
   TIMEZONE=Europe/Zurich
   ```
5. Open **HelvetiaPlan → Settings → Google Calendar Integration** and click **Connect Google Calendar**.

## Automated Backups

Use [`backup_helvetia.sh`](backup_helvetia.sh) with cron to archive `./data` to an external disk or NAS (SMB/NFS mount):

```cron
10 3 * * * BACKUP_ROOT=/mnt/backup /path/to/helvetia-plan-sync/backup_helvetia.sh >> /path/to/helvetia-plan-sync/backup.log 2>&1
```

## API Overview

- `GET /api/health` — Public health check
- `GET /api/sync` / `PUT /api/sync` — Authenticated pull/push with optimistic locking (`409` on stale `baseRevision`)
- `GET /api/backups` — Authenticated list of backup snapshots
- `GET /api/calendar/feeds` — Authenticated list of read-only `.ics` feed URLs
- `GET /api/calendar/:calendarToken/{all,classes,tasks}.ics` — Read-only RFC 5545 feeds
- `GET /api/google/status`, `POST /api/google/auth-url`, `GET /api/google/callback`, `POST /api/google/sync`, `PUT /api/google/preferences`, `POST /api/google/disconnect` — Real-time Google Calendar API sync

## Running Tests

```bash
npm test
```
