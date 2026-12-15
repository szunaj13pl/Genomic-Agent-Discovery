#!/usr/bin/env bash
# GENOM: HPO downloader. Source: HPO genes_to_phenotype.txt, latest GitHub release
# License: HPO license (free use with attribution, hpo.jax.org/license)
# Usage: bash download-hpo.sh <db_path> <downloads_dir>
set -euo pipefail
DB_PATH="${1:?Database path required}"
DOWNLOADS_DIR="${2:?Downloads directory required}"
. "$(dirname "$0")/_fetch.sh"
URL="https://github.com/obophenotype/human-phenotype-ontology/releases/latest/download/genes_to_phenotype.txt"
fetch "$URL" hpo-genes_to_phenotype.txt
node "$IMPORT" hpo "$DB_PATH" "$URL" "$(version hpo-genes_to_phenotype.txt)" "$DOWNLOADS_DIR/hpo-genes_to_phenotype.txt"
