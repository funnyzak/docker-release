#!/bin/sh
set -eu
umask 077

cache=$1
depth=$2
sha=$3
mirror=$cache/repository.git
ref=refs/git-builder/current

mkdir -p "$cache"
exec 9>"$cache/checkout.lock"
# Keep the shallow boundary and advertised ref stable until the workspace has its own objects.
flock -x 9

if [ ! -f "$mirror/HEAD" ]; then
    git init --bare --quiet "$mirror"
fi

set -- --no-tags
if [ "$depth" -gt 0 ]; then
    set -- "$@" "--depth=$depth"
fi

if [ "$(git --git-dir="$mirror" rev-parse --verify --quiet "$sha^{commit}" || true)" = "$sha" ]; then
    git --git-dir="$mirror" update-ref "$ref" "$sha"
    printf '%s\n' 'Git checkout cache hit'
else
    remote=$(git remote get-url origin)
    git --git-dir="$mirror" fetch "$@" -- "$remote" "+$sha:$ref"
    printf '%s\n' 'Git checkout cache synchronized'
fi

git fetch "$@" -- "$mirror" "$ref"
test "$(git rev-parse --verify 'FETCH_HEAD^{commit}')" = "$sha"
