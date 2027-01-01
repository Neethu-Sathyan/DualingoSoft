#!/usr/bin/env bash
# Builds the screens for Netlify into dist/: one small JavaScript file instead of 20, and the
# address of the FastAPI server filled in. Netlify runs this on every deploy (see netlify.toml).
set -euo pipefail
cd "$(dirname "$0")/.."

API_URL="${API_URL:-}"
API_URL="${API_URL%/}"
if [[ ! "$API_URL" =~ ^https?://[A-Za-z0-9.:-]+$ ]]; then
  echo "ERROR: set API_URL in Netlify (Project configuration > Environment variables) to your Render address," >&2
  echo "       for example https://dualigosoft-api.onrender.com" >&2
  exit 1
fi

rm -rf dist
cp -r public dist
rm -r dist/js dist/styles.css
npx --yes esbuild@0.28.1 public/js/app.js public/styles.css --bundle --minify --target=es2022 --format=esm \
  --entry-names='assets/[name]-[hash]' --outdir=dist --log-level=warning

js=$(basename dist/assets/app-*.js)
css=$(basename dist/assets/styles-*.css)
sed -i.bak \
  -e "s|name=\"api-base\" content=\"\"|name=\"api-base\" content=\"$API_URL\"|" \
  -e "s|href=\"/styles.css\"|href=\"/assets/$css\"|" \
  -e "s|src=\"/js/app.js\"|src=\"/assets/$js\"|" dist/index.html
rm dist/index.html.bak
for want in "$API_URL" "$js" "$css"; do grep -q "$want" dist/index.html; done
echo "Built dist/ for $API_URL"
