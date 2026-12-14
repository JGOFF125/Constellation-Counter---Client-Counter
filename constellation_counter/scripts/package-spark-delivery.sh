#!/usr/bin/env bash
set -euo pipefail

web_zip=${1:?Pass path to the tested Azure ZIP}
output=${2:?Pass an absolute path for a new handoff directory}
[[ "$output" == /* && ! -e "$output" && -f "$web_zip" ]]
app_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
repo_dir=$(dirname -- "$app_dir")
staging_dir=$(mktemp -d)
trap 'rm -rf -- "$staging_dir"' EXIT

# Solo incluyo los archivos necesarios, nunca los archivos locales o secretos
for file in publish-live-report.ps1 check-spark-connections.ps1 save-spark-secret.ps1 spark-collector.ps1 spark-configuration.ps1 trafsys-traffic.ps1; do
  cp "$app_dir/scripts/$file" "$staging_dir/"
done
for file in spark-collector.example.json START-HERE.md Traf-Sys-Setup.md; do
  cp "$repo_dir/delivery/$file" "$staging_dir/"
done
mkdir -p "$output"
cp "$web_zip" "$output/constellation-azure.zip"
cp "$repo_dir/delivery/"{START-HERE.md,Traf-Sys-Setup.md,Constellation-Counter-Synthetic-Import.csv} "$output/"
(cd "$staging_dir" && zip -q "$output/constellation-windows-collector.zip" ./*)
(cd "$output" && sha256sum constellation-azure.zip constellation-windows-collector.zip > SHA256SUMS.txt)
