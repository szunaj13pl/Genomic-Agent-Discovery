# GENOM: shared helpers for the downloaders (sourced).
IMPORT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../importers" && pwd)/import.mjs"
mkdir -p "$DOWNLOADS_DIR"

# fetch <url> <file>: cached download; re-downloads only when the server copy is newer. Retries network errors with backoff.
fetch() {
  local url="$1" out="$DOWNLOADS_DIR/$2"
  local args=(-fsSL --retry 6 --retry-delay 30 --retry-all-errors --connect-timeout 30 -R -o "$out.part")
  [ -f "$out" ] && args+=(-z "$out")
  curl "${args[@]}" "$url"
  if [ -s "$out.part" ]; then mv "$out.part" "$out"; else rm -f "$out.part"; fi
  [ -s "$out" ] || { echo "    [FAIL] empty download: $url" >&2; return 1; }
}

# version <file>: the server's Last-Modified date (curl -R keeps it as the file time).
version() { date -r "$DOWNLOADS_DIR/$1" +%Y-%m-%d; }
