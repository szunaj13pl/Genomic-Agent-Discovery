#!/usr/bin/env bash
# GENOM: CIViC downloader. Source: CIViC nightly ClinicalEvidenceSummaries.tsv
# License: CC0 1.0
# Usage: bash download-civic.sh <db_path> <downloads_dir>
set -euo pipefail
DB_PATH="${1:?Database path required}"
DOWNLOADS_DIR="${2:?Downloads directory required}"
. "$(dirname "$0")/_fetch.sh"
URL="https://civicdb.org/downloads/nightly/nightly-ClinicalEvidenceSummaries.tsv"
rm -f "$DOWNLOADS_DIR/civic-evidence.tsv" # nightly file, no cache
fetch "$URL" civic-evidence.tsv
node "$IMPORT" civic "$DB_PATH" "$URL" "$(date -u +%Y-%m-%d)" "$DOWNLOADS_DIR/civic-evidence.tsv"
