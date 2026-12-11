#!/bin/bash
# End-to-end check of the digital-signature registry items in a fresh consumer app:
#   Vite 8 + React 19 + TypeScript + Tailwind v4 app (APP_BASE: a `npm create vite` react-ts app with
#   Tailwind v4 and a components.json, its node_modules installed), `shadcn add` from the locally
#   served registry (npm packages from `pnpm pack` tarballs), tsc --noEmit, vite build, then
#   headless Chromium (a preinstalled Playwright) over the fixtures (check.mjs).
#
#   APP_BASE=/path/to/base-app WORK=/tmp/sig-e2e SHOTS=/tmp/shots registry/test/e2e/run.sh
# Needs `pnpm build` first. Every package not packed here comes from registry.npmjs.org.
set -eo pipefail
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../.." && pwd)
: "${APP_BASE:?a base Vite + React + Tailwind v4 app with components.json}" "${WORK:=/tmp/sig-e2e}" "${SHOTS:=$WORK}"
rm -rf "$WORK" && mkdir -p "$WORK/tarballs" "$SHOTS"
cd "$repo"
for f in $(find packages -name package.json -not -path '*/node_modules/*' -not -path '*/dist/*' -not -path '*/test/*' -not -path '*/src/*'); do
  d=$(dirname "$f")
  node -e "process.exit(require('./$f').private===true?1:0)" && (cd "$d" && pnpm pack --pack-destination "$WORK/tarballs" >/dev/null)
done
REGISTRY_URL=http://localhost:4545/r pnpm registry:build >/dev/null
NODE_USE_ENV_PROXY=1 node "$here/serve.mjs" "$WORK/tarballs" & server=$!
trap 'kill $server $preview 2>/dev/null || true' EXIT
sleep 2
cp -r "$APP_BASE" "$WORK/app" && cd "$WORK/app"
printf 'registry=http://localhost:4873/\n' > .npmrc
cp "$repo"/registry/test/fixtures/signatures/*.pdf public/
R=http://localhost:4545/r
REGISTRY_URL=$R npx shadcn@latest add $R/pdf-viewer-minimal.json $R/pdf-sidebar.json $R/use-pdf-digital-signatures.json \
  $R/pdf-signature-overlay.json $R/pdf-signature-banner.json $R/pdf-signature-list.json -y -o
cp "$here/App.tsx" src/App.tsx
npx tsc -p tsconfig.app.json --noEmit
npm run build
npx vite preview --port 4610 --strictPort >/dev/null 2>&1 & preview=$!
sleep 3
SHOTS=$SHOTS node "$here/check.mjs" http://localhost:4610
