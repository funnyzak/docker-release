#!/usr/bin/env bash
# Fail closed: Snell latest requires the explicitly approved version and platforms.
set -euo pipefail
[[ "${IMAGE_NAME##*/}" == snell-server && "$DOCKER_TAG" == latest ]] || exit 0
approved=$(jq -er '.version' Docker/snell-server/latest-release.json)
[[ "$BUILD_FILE" == './Docker/snell-server/Dockerfile' || "$BUILD_FILE" == 'Docker/snell-server/Dockerfile' ]] || {
  echo 'Snell latest requires the canonical Dockerfile.' >&2; exit 1;
}
versions=$(printf '%s' "$BUILD_ARGS" | tr ',' '\n' | sed -n 's/^VERSION=//p')
if [[ -z "$versions" ]]; then
  versions=$(sed -n 's/^ARG VERSION=//p' "$BUILD_FILE" | sort -u)
fi
[[ "$versions" == "$approved" ]] || {
  echo "Snell latest only permits the approved version $approved." >&2
  exit 1
}
expected=$(jq -c '.platforms | sort' Docker/snell-server/latest-release.json)
actual=$(printf '%s' "$BUILD_PLATFORMS" | jq -Rc 'split(",") | map(gsub("\\s"; "")) | sort')
[[ "$actual" == "$expected" ]] || {
  echo 'Snell latest requires exactly the approved platforms.' >&2; exit 1;
}
