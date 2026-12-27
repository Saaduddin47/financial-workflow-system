#!/bin/sh
# Makes a backup whenever the last one is too old, and tries again soon after a failure.
set -u
trap 'exit 0' TERM INT

while true; do
  last=$(cat /status/last-success 2> /dev/null || echo 0)
  if [ $(($(date +%s) - last)) -ge $((BACKUP_EVERY_HOURS * 3600)) ]; then
    sh /scripts/backup.sh || echo 'The backup failed. The next attempt is in five minutes.' >&2
  fi
  sleep 300 &
  wait $!
done
