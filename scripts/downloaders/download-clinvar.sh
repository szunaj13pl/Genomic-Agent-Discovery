#!/usr/bin/env bash
# GENOM: ClinVar downloader. Source: NCBI variant_summary (GRCh37 and GRCh38 rows, one row per variation kept)
# License: public domain (NCBI)
# Usage: bash download-clinvar.sh <db_path> <downloads_dir>
set -euo pipefail
DB_PATH="${1:?Database path required}"
DOWNLOADS_DIR="${2:?Downloads directory required}"
. "$(dirname "$0")/_fetch.sh"
URL="https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/variant_summary.txt.gz"
fetch "$URL" clinvar-variant_summary.txt.gz
gunzip -c "$DOWNLOADS_DIR/clinvar-variant_summary.txt.gz" | node "$IMPORT" clinvar "$DB_PATH" "$URL" "$(version clinvar-variant_summary.txt.gz)" -
