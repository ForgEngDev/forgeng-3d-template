#!/bin/sh
set -eu
release_id=${1:?release id required}
case "$release_id" in *[!0-9a-fTZ-]*) echo 'Invalid release id' >&2; exit 2;; esac
payload="/home/forge/buildings-deployments/$release_id"
public=/home/forge/aleksandar.pro/current/public-projects
config=/home/forge/play.forgeng.dev
run_release() {
  docker run --rm --network none -v "$public:/site" -v "$config:/config" -v "$payload:/payload" \
    python:3.12-alpine python /payload/release.py "$1"
}
# Validate the exact candidate using the running service's network/DNS context.
docker run --rm --network container:forgeng-play \
  -v "$config/buildings-candidate-$release_id.conf:/etc/nginx/conf.d/default.conf:ro" \
  -v "$public:/usr/share/nginx/html:ro" nginx:1.27-alpine nginx -t
run_release activate
if ! docker exec forgeng-play nginx -t || ! docker exec forgeng-play nginx -s reload; then
  run_release rollback
  docker exec forgeng-play nginx -t
  docker exec forgeng-play nginx -s reload
  exit 1
fi
printf 'Published https://play.forgeng.dev/buildings/current/ (%s)\n' "$release_id"
