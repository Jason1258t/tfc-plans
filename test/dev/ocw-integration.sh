#!/usr/bin/env bash
# Только локальные архивы и одноразовые ключи. Вызывать из корня сайта.
set -euo pipefail
umask 077
dir=$(mktemp -d /tmp/ocw-panel.XXXXXXXX)
trap 'rm -rf "$dir"' EXIT
merge_archive() (
  cd "$1"
  export GIT_ALTERNATE_OBJECT_DIRECTORIES="$(git rev-parse --path-format=absolute --git-path objects)"
  export GIT_OBJECT_DIRECTORY="$dir/objects-$4"
  mkdir "$GIT_OBJECT_DIRECTORY" "$dir/$4"
  tree=$(git merge-tree --write-tree "$2" "$3")
  echo "$4 $tree"
  git archive "$tree" | tar -xf - -C "$dir/$4"
)
merge_archive "${1:?Репозиторий воркера}" 49ed15b fc657fe worker
merge_archive "${2:?Репозиторий API}" 2e43295 917997a api
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
  -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' -keyout "$dir/key.pem" -out "$dir/cert.pem" 2>/dev/null
env -i PATH="$PATH" HOME="$dir" NODE_EXTRA_CA_CERTS="$dir/cert.pem" \
 PLAYWRIGHT_CORE="${PLAYWRIGHT_CORE:-}" CHROMIUM="${CHROMIUM:-}" \
 node test/dev/ocw-integration.mjs "$dir"
