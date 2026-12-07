#!/usr/bin/env bash
set -euo pipefail

output=${1:?Pass an absolute path for the deployment ZIP}
if [[ "$output" != /* || -e "$output" ]]; then
  printf '%s\n' 'Choose an absolute output path for a new ZIP' >&2
  exit 1
fi

app_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
staging_dir=$(mktemp -d)
trap 'rm -rf -- "$staging_dir"' EXIT

# Meto el servidor y los archivos del navegador en el ZIP
cp -a "$app_dir/.next/standalone/." "$staging_dir/"
cp -a "$app_dir/public" "$staging_dir/"
cp -a "$app_dir/.next/static" "$staging_dir/.next/"
test -f "$staging_dir/server.js"

# I keep the server at the root so App Service can start it directly
cd "$staging_dir"
zip -qr "$output" .
