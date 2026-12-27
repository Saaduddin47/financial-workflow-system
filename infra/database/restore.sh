#!/bin/sh
# Replaces the database and the documents with a backup. Everything that uses them must be stopped.
set -eu

source=/backups/${1:?Give the name of a backup}
cd "$source"
sha256sum -c SHA256SUMS

dropdb --force --if-exists --maintenance-db=postgres "$PGDATABASE"
createdb --maintenance-db=postgres "$PGDATABASE"
pg_restore --exit-on-error --no-owner --no-privileges --dbname="$PGDATABASE" database.dump

find /documents -mindepth 1 -delete
tar -xzf documents.tar.gz -C /documents
echo "Backup $1 restored"
