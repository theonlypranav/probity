#!/bin/sh
# Builds the browser-only version into out/. It has no server routes, so they are left out of a temporary copy.
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d)
cp -r app lib data public package.json package-lock.json tsconfig.json next.config.ts "$T"/
rm -rf "$T/app/api" "$T/lib/samples-node.ts"
ln -s "$PWD/node_modules" "$T/node_modules" 2>/dev/null || true
(cd "$T" && PAGES=1 NEXT_PUBLIC_STATIC=1 NEXT_PUBLIC_BASE="${NEXT_PUBLIC_BASE-/probity}" npx next build --webpack)
rm -rf out && cp -r "$T/out" out && touch out/.nojekyll && rm -rf "$T"
