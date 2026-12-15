#!/usr/bin/env bash
# ============================================================
# Helix Genomics Agents — Master Database Build Script
# ============================================================
#
# Downloads and indexes public genomic annotation databases into
# a unified SQLite database (data/helix-unified.db).
#
# Data sources:
#   - ClinVar (NCBI clinical variant interpretations)
#   - GWAS Catalog (genome-wide association studies)
#   - CPIC (pharmacogenomics drug dosing guidelines)
#   - AlphaMissense (DeepMind pathogenicity predictions)
#   - CADD (variant deleteriousness scores)
#   - gnomAD (population allele frequencies)
#   - HPO (Human Phenotype Ontology gene associations)
#   - DisGeNET (disease-gene associations)
#   - CIViC (cancer variant clinical evidence)
#   - PharmGKB (pharmacogenomics knowledge base)
#   - Orphanet (rare disease gene associations)
#   - SNPedia (community-curated SNP annotations)
#
# Usage:
#   bash scripts/build-database.sh
#   npm run build-db
#
# Safe to re-run — downloads are cached in data/downloads/
# and only re-downloaded if the source has been updated.
#
# ============================================================

set -euo pipefail

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
DATA_DIR="${GENOM_DATA_DIR:-$PROJECT_DIR/data}"
DOWNLOADERS_DIR_SCRIPTS="${GENOM_DOWNLOADERS_DIR:-$SCRIPT_DIR/downloaders}"
# GENOM: open downloads on by default; gnomad, alphamissense (size), cadd, disgenet, snpedia, pharmgkb (license check pending) are off.
GENOM_DB_SOURCES="${GENOM_DB_SOURCES:-clinvar,gwas,cpic,civic,hpo,orphanet}"
DOWNLOADS_DIR="$DATA_DIR/downloads"
# GENOM: the build writes a temp file next to the live database and renames it over the live one only when every
# enabled source succeeded, so a failed rebuild leaves the previous database untouched and running jobs never read a
# half-built one (rename is atomic in one directory; open readers keep the old file).
LIVE_DB="$DATA_DIR/helix-unified.db"
DB_PATH="$LIVE_DB.building"
trap 'rm -f "$DB_PATH" "$DB_PATH-wal" "$DB_PATH-shm" "$DB_PATH-journal"' EXIT

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
DIM='\033[2m'
BOLD='\033[1m'
RESET='\033[0m'

info()    { echo -e "  ${GREEN}[OK]${RESET}    $1"; }
warn()    { echo -e "  ${YELLOW}[WARN]${RESET}  $1"; }
fail()    { echo -e "  ${RED}[FAIL]${RESET}  $1"; exit 1; }
step()    { echo -e "\n  ${CYAN}${BOLD}$1${RESET}"; }
dimtext() { echo -e "  ${DIM}$1${RESET}"; }

# Track timing
START_TIME=$(date +%s)

# ---------------------------------------------------------------------------
# Banner
# ---------------------------------------------------------------------------

echo ""
echo -e "  ${CYAN}=================================================${RESET}"
echo -e "       ${BOLD}DATABASE BUILD${RESET}"
echo -e "       ${DIM}Downloading & indexing genomic databases${RESET}"
echo -e "  ${CYAN}=================================================${RESET}"

# ---------------------------------------------------------------------------
# Step 1: Create directories
# ---------------------------------------------------------------------------

step "Creating directories..."

mkdir -p "$DATA_DIR"
mkdir -p "$DOWNLOADS_DIR"

info "data/ directory: $DATA_DIR"
info "downloads/ cache: $DOWNLOADS_DIR"

# ---------------------------------------------------------------------------
# Step 2: Initialize SQLite database with schema
# ---------------------------------------------------------------------------

step "Initializing database schema..."

# Start from an empty temp file (a leftover from an interrupted build is discarded)
rm -f "$DB_PATH" "$DB_PATH-wal" "$DB_PATH-shm" "$DB_PATH-journal"

# Create database with full schema (scripts/importers/schema.mjs)
node "$SCRIPT_DIR/importers/schema.mjs" "$DB_PATH"

# ---------------------------------------------------------------------------
# Step 3: Download and import each data source
# ---------------------------------------------------------------------------
# Each script downloads its source, parses it, and inserts into the database.
# Downloads are cached — re-running skips already-downloaded files.

step "Downloading and importing data sources..."
echo ""

SOURCES=(
  "download-clinvar.sh:ClinVar clinical variant interpretations"
  "download-gwas.sh:GWAS Catalog trait-variant associations"
  "download-cpic.sh:CPIC pharmacogenomics guidelines"
  "download-alphamissense.sh:AlphaMissense pathogenicity predictions"
  "download-cadd.sh:CADD deleteriousness scores"
  "download-gnomad.sh:gnomAD population frequencies"
  "download-hpo.sh:HPO gene-phenotype associations"
  "download-disgenet.sh:DisGeNET disease-gene associations"
  "download-civic.sh:CIViC cancer variant evidence"
  "download-pharmgkb.sh:PharmGKB drug-gene annotations"
  "download-orphanet.sh:Orphanet rare disease genes"
  "download-snpedia.sh:SNPedia variant summaries"
)

TOTAL=${#SOURCES[@]}
CURRENT=0
SUCCEEDED=0
FAILED=0

for entry in "${SOURCES[@]}"; do
  SCRIPT_NAME="${entry%%:*}"
  DESCRIPTION="${entry#*:}"
  CURRENT=$((CURRENT + 1))

  # GENOM: GENOM_DB_SOURCES (comma list, e.g. "clinvar,cpic") picks the sources; default set above.
  SOURCE_ID="${SCRIPT_NAME#download-}"
  SOURCE_ID="${SOURCE_ID%.sh}"
  if [ -n "${GENOM_DB_SOURCES:-}" ] && [[ ",${GENOM_DB_SOURCES}," != *",${SOURCE_ID},"* ]]; then
    dimtext "[${CURRENT}/${TOTAL}] ${SOURCE_ID} off (GENOM_DB_SOURCES)"
    continue
  fi

  echo -e "  ${DIM}[${CURRENT}/${TOTAL}]${RESET} ${DESCRIPTION}..."

  DOWNLOAD_SCRIPT="$DOWNLOADERS_DIR_SCRIPTS/$SCRIPT_NAME"
  if [ -f "$DOWNLOAD_SCRIPT" ]; then
    if bash "$DOWNLOAD_SCRIPT" "$DB_PATH" "$DOWNLOADS_DIR" 2>&1; then
      SUCCEEDED=$((SUCCEEDED + 1))
      info "  $DESCRIPTION"
    else
      FAILED=$((FAILED + 1))
      FAILED_NAMES="${FAILED_NAMES:-} $SOURCE_ID"
      warn "  $DESCRIPTION (failed, see errors above)"
    fi
  else
    warn "  $SCRIPT_NAME not found"
    FAILED_NAMES="${FAILED_NAMES:-} $SOURCE_ID"
    FAILED=$((FAILED + 1))
  fi
done

# GENOM: an enabled source that fails or yields 0 rows fails the whole build.
if [ "$FAILED" -gt 0 ]; then
  echo -e "  ${RED}[FAIL]${RESET}  enabled sources failed:${FAILED_NAMES}" >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# Step 4: Optimize database
# ---------------------------------------------------------------------------

step "Optimizing database..."

node -e "
import Database from 'better-sqlite3';
const db = new Database('${DB_PATH}');
db.exec('ANALYZE');
db.exec('VACUUM');
db.pragma('journal_mode = DELETE'); // the published file stands alone, no -wal/-shm sidecars
db.close();
console.log('  [OK]    Database optimized');
" --input-type=module

# ---------------------------------------------------------------------------
# Step 5: Verify database
# ---------------------------------------------------------------------------

step "Verifying database..."

VERIFY_SCRIPT="$SCRIPT_DIR/verify-database.mjs"
if [ -f "$VERIFY_SCRIPT" ]; then
  node "$VERIFY_SCRIPT" "$DB_PATH" || true
else
  warn "verify-database.mjs not found — skipping verification"
fi

# ---------------------------------------------------------------------------
# Step 6: Publish (atomic rename over the live database)
# ---------------------------------------------------------------------------

# ponytail: sidecars of an older WAL-mode live file are dropped first; readers that already hold it keep working.
rm -f "$LIVE_DB-wal" "$LIVE_DB-shm"
mv -f "$DB_PATH" "$LIVE_DB"
info "Published $LIVE_DB"

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------

END_TIME=$(date +%s)
ELAPSED=$((END_TIME - START_TIME))
MINUTES=$((ELAPSED / 60))
SECONDS=$((ELAPSED % 60))

echo ""
echo -e "  ${GREEN}${BOLD}Database build complete!${RESET}"
echo ""
echo -e "  Database:  ${LIVE_DB}"

if [ -f "$LIVE_DB" ]; then
  DB_SIZE=$(du -h "$LIVE_DB" | cut -f1)
  echo -e "  Size:      ${DB_SIZE}"
fi

echo -e "  Sources:   ${SUCCEEDED} succeeded"
echo -e "  Time:      ${MINUTES}m ${SECONDS}s"
echo ""

