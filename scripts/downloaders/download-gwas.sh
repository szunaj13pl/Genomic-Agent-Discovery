#!/usr/bin/env bash
# GENOM: GWAS Catalog downloader. Source: EBI GWAS Catalog full associations, latest release
# License: EMBL-EBI terms of use (open)
# Usage: bash download-gwas.sh <db_path> <downloads_dir>
set -euo pipefail
DB_PATH="${1:?Database path required}"
DOWNLOADS_DIR="${2:?Downloads directory required}"
. "$(dirname "$0")/_fetch.sh"
URL="https://ftp.ebi.ac.uk/pub/databases/gwas/releases/latest/gwas-catalog-associations-full.zip"
fetch "$URL" gwas-associations-full.zip
unzip -p "$DOWNLOADS_DIR/gwas-associations-full.zip" | node "$IMPORT" gwas "$DB_PATH" "$URL" "$(version gwas-associations-full.zip)" -
