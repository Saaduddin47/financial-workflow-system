#!/bin/sh
# Saves the database and the stored documents to /backups/<time>.
set -eu
umask 077

# Only one backup at a time, whether it was scheduled or started by hand.
exec 9>/status/lock
flock 9

name=$(date -u +%Y%m%dT%H%M%SZ)
partial=/backups/.partial
rm -rf "$partial"
mkdir -p "$partial"
trap 'rm -rf "$partial"' EXIT

# The database goes first. A document added in between is then extra, never missing.
pg_dump --format=custom --file="$partial/database.dump"
pg_restore --list "$partial/database.dump" > /dev/null
# The files are already encrypted with S3_ENCRYPTION_KEY, and stay so in the backup.
tar -czf "$partial/documents.tar.gz" -C /documents --exclude './.minio.sys/tmp' .
(cd "$partial" && sha256sum database.dump documents.tar.gz > SHA256SUMS)

# The final name appears only when everything above has worked.
mv "$partial" "/backups/$name"
date +%s > /status/last-success
chmod 644 /status/last-success

ls -1 /backups | grep -E '^[0-9]{8}T[0-9]{6}Z$' | sort -r | tail -n "+$((${BACKUPS_TO_KEEP:-14} + 1))" |
  while read -r old; do
    rm -rf "/backups/$old"
  done

echo "Backup $name saved"
