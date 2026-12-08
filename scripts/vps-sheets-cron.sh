#!/usr/bin/env bash
# Binosoz.tj — nightly refresh of the companies' Google Sheets copies (02:00 Dushanbe = 21:00 UTC).
# Idempotent: replaces its own crontab line. The secret is read from the env file at run time, never written to crontab.
set -euo pipefail
LINE='0 21 * * * bash -c '"'"'set -a; . /root/binosoz.env; set +a; curl -fsS -m 900 -X POST -H "x-cron-secret: $SMS_CRON_SECRET" http://127.0.0.1:3000/api/public/hooks/sheets-sync'"'"' >> /var/log/binosoz-sheets.log 2>&1'
( crontab -l 2>/dev/null | grep -v 'hooks/sheets-sync' ; echo "$LINE" ) | crontab -
echo "Google Sheets nightly refresh installed."
