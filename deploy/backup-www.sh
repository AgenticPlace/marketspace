#!/usr/bin/env bash
# backup-www.sh: keeps a local copy of the Marketspace site files (www/), outside the repository.
#   deploy/backup-www.sh           a dated archive, and a plain mirror of the latest copy
# Archives: ~/backups/agenticplace/marketspace/www-<UTC time>.tar.gz   (the newest 40 are kept)
# Mirror:   ~/backups/agenticplace/marketspace/latest/
# Run it before every upload to the live site. It reads www/ only and sends nothing anywhere.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd); DEST=${BACKUP_DIR:-$HOME/backups/agenticplace/marketspace}
mkdir -p "$DEST/latest"; STAMP=$(date -u +%Y-%m-%dT%H%MZ)
tar -C "$ROOT" -czf "$DEST/www-$STAMP.tar.gz" www
rsync -a --delete "$ROOT/www/" "$DEST/latest/"
(cd "$ROOT/www" && find . -type f | sort | xargs sha256sum) > "$DEST/www-$STAMP.sha256"
ls -1t "$DEST"/www-*.tar.gz | tail -n +41 | while read -r f; do rm -f "$f" "${f%.tar.gz}.sha256"; done
echo "$DEST/www-$STAMP.tar.gz  $(du -h "$DEST/www-$STAMP.tar.gz" | cut -f1)  $(wc -l < "$DEST/www-$STAMP.sha256") files"
