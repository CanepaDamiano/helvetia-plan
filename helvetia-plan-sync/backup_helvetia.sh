#!/bin/bash
set -e

DATA_DIR="${DATA_DIR:-$HOME/helvetia-plan-sync/data}"
BACKUP_ROOT="${BACKUP_ROOT:-/mnt/backup}"
BACKUP_DEST="${BACKUP_DEST:-$BACKUP_ROOT/Backup-HelvetiaPlan}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TMP_DIR="/tmp/helvetia-backup-tmp"
DATE=$(date +"%Y-%m-%d_%H-%M")
ARCHIVE="$BACKUP_DEST/helvetia-plan_$DATE.tar.gz"

# Verify backup destination root is reachable (also triggers systemd automounts)
if [ ! -d "$BACKUP_ROOT" ]; then
    echo "[$(date -Iseconds)] Error: Backup location $BACKUP_ROOT is not reachable. Backup aborted."
    exit 1
fi

if [ ! -d "$DATA_DIR" ]; then
    echo "[$(date -Iseconds)] Error: Data directory $DATA_DIR not found. Backup aborted."
    exit 1
fi

mkdir -p "$BACKUP_DEST"

# Stage a clean snapshot before archiving
rm -rf "$TMP_DIR" && mkdir -p "$TMP_DIR"
cp -a "$DATA_DIR/." "$TMP_DIR/"

# Create compressed archive at backup destination
tar -czf "$ARCHIVE" -C "$TMP_DIR" .

# Clean up temporary folder and prune old backups
rm -rf "$TMP_DIR"
find "$BACKUP_DEST" -name "helvetia-plan_*.tar.gz" -type f -mtime +"$RETENTION_DAYS" -delete

SIZE=$(du -h "$ARCHIVE" | cut -f1)
echo "[$(date -Iseconds)] Backup completed: $ARCHIVE ($SIZE)"
