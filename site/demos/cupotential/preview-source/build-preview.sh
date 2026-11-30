#!/usr/bin/env bash
# Build the standalone homepage preview against the pinned upstream dashboard.
# Usage: bash build-preview.sh /path/to/digital-bio/projects/26-cupotential-openmm-md/viz/on_off_dashboard [output.html]
set -euo pipefail
PREVIEW_SOURCE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DASHBOARD_SOURCE="${1:?Pass the upstream on_off_dashboard directory; see README.md}"
DASHBOARD_SOURCE="$(cd "$DASHBOARD_SOURCE" && pwd)"
PREVIEW_OUTPUT="${2:-$PREVIEW_SOURCE/../preview.html}"
if [[ ! -f "$DASHBOARD_SOURCE/src/data/sample.json" || ! -f "$DASHBOARD_SOURCE/src/mol/MolView.tsx" ]]; then
  printf 'The source directory is not the expected cuPotential dashboard.\n' >&2
  exit 1
fi
if [[ ! -x "$DASHBOARD_SOURCE/node_modules/.bin/parcel" || ! -x "$DASHBOARD_SOURCE/node_modules/.bin/html-inline" ]]; then
  printf 'Install the pinned dashboard dependencies first; see README.md.\n' >&2
  exit 1
fi
cp "$PREVIEW_SOURCE/preview.html" "$DASHBOARD_SOURCE/preview.html"
cp "$PREVIEW_SOURCE/src/preview.tsx" "$DASHBOARD_SOURCE/src/preview.tsx"
cp "$PREVIEW_SOURCE/src/preview.css" "$DASHBOARD_SOURCE/src/preview.css"
cd "$DASHBOARD_SOURCE"
node_modules/.bin/parcel build preview.html --dist-dir homepage-preview-dist --no-source-maps --no-autoinstall --cache-dir .parcel-cache/homepage-preview
node_modules/.bin/html-inline homepage-preview-dist/preview.html > "$PREVIEW_OUTPUT.tmp"
mv "$PREVIEW_OUTPUT.tmp" "$PREVIEW_OUTPUT"
printf 'Built %s\n' "$PREVIEW_OUTPUT"
