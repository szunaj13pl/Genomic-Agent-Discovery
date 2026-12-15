#!/usr/bin/env bash
# GENOM: CPIC downloader. Source: CPIC API (api.cpicpgx.org/v1): allele, allele_definition, recommendation
# License: CC0 1.0
# Usage: bash download-cpic.sh <db_path> <downloads_dir>
set -euo pipefail
DB_PATH="${1:?Database path required}"
DOWNLOADS_DIR="${2:?Downloads directory required}"
. "$(dirname "$0")/_fetch.sh"
API="https://api.cpicpgx.org/v1"
# The API has no Last-Modified; always fetched fresh (small), version = fetch date.
rm -f "$DOWNLOADS_DIR"/cpic-*.json
fetch "$API/allele?select=genesymbol,name,clinicalfunctionalstatus,activityvalue,frequency" cpic-allele.json
fetch "$API/allele_definition?select=genesymbol,name,allele_location_value(variantallele,sequence_location(dbsnpid))" cpic-allele-definition.json
fetch "$API/recommendation?select=drugrecommendation,classification,phenotypes,activityscore,lookupkey,drug(name),guideline(name,url)" cpic-recommendation.json
node "$IMPORT" cpic "$DB_PATH" "$API" "$(date -u +%Y-%m-%d)" "$DOWNLOADS_DIR/cpic-allele.json" "$DOWNLOADS_DIR/cpic-allele-definition.json" "$DOWNLOADS_DIR/cpic-recommendation.json"
