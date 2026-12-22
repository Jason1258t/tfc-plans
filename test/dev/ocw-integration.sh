#!/usr/bin/env bash
# Только локальные архивы и одноразовые ключи. Вызывать из корня сайта.
set -euo pipefail
umask 077
dir=$(mktemp -d /tmp/ocw-panel.XXXXXXXX)
trap 'rm -rf "$dir"' EXIT
archive_revision() (
  cd -- "$1"
  sha=$(git rev-parse --verify --end-of-options "${2}^{commit}")
  printf '%s %s\n' "$3" "$sha"
  mkdir "$dir/$3"
  git archive "$sha" | tar -xf - -C "$dir/$3"
)
archive_revision "${1:?Репозиторий воркера}" "${3:-HEAD}" worker
archive_revision "${2:?Репозиторий API}" "${4:-HEAD}" api
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
  -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' -keyout "$dir/key.pem" -out "$dir/cert.pem" 2>/dev/null
env -i PATH="$PATH" HOME="$dir" NODE_EXTRA_CA_CERTS="$dir/cert.pem" \
 TEST_PANEL_CLOSED="${TEST_PANEL_CLOSED:-0}" PLAYWRIGHT_CORE="${PLAYWRIGHT_CORE:-}" CHROMIUM="${CHROMIUM:-}" \
 node test/dev/ocw-integration.mjs "$dir"
