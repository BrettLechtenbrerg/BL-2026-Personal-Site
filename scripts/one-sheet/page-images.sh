#!/bin/bash
# Remakes the two page pictures of the website one-sheet shown on /media-kit (needs ImageMagick).
# Run after every re-render of the website one-sheet (sync-branding-assets.sh runs it for you), then commit both pictures.
set -euo pipefail
cd "$(dirname "$0")/../.."
for n in 1 2; do
  magick -density 440 "public/brett-lechtenberg-speaker-one-sheet.pdf[$((n-1))]" -background white -alpha remove -resize 1100x -quality 88 "public/images/one-sheet-page-$n.jpg"
done
echo "Updated public/images/one-sheet-page-1.jpg and -2.jpg"
