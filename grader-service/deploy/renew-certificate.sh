#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$SERVICE_DIR"

# certbot exits non-zero when any one certificate fails to renew, even if the
# grader's own certificate renewed. Always reload nginx so a renewed certificate
# is served, then report the certbot failure through the exit status.
renew_status=0
docker compose -f docker-compose.ec2.yml --profile tools run --rm certbot \
  renew --no-random-sleep-on-renew --preferred-profile shortlived \
  --webroot --webroot-path /var/www/certbot || renew_status=$?
docker compose -f docker-compose.ec2.yml exec -T nginx nginx -s reload
exit "$renew_status"
