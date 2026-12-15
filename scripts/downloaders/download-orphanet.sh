#!/usr/bin/env bash
# GENOM: Orphanet downloader. Source: Orphadata product 6 (en_product6.xml), genes associated with rare diseases
# License: CC BY 4.0
# Usage: bash download-orphanet.sh <db_path> <downloads_dir>
set -euo pipefail
DB_PATH="${1:?Database path required}"
DOWNLOADS_DIR="${2:?Downloads directory required}"
. "$(dirname "$0")/_fetch.sh"
URL="https://www.orphadata.com/data/xml/en_product6.xml"
fetch "$URL" orphanet-en_product6.xml
node "$IMPORT" orphanet "$DB_PATH" "$URL" "$(version orphanet-en_product6.xml)" "$DOWNLOADS_DIR/orphanet-en_product6.xml"
