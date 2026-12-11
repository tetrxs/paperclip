#!/bin/sh
# Builds what a deploy replaces in an installed Paperclip: the server files our
# commits change (plain tsc emit, same output as the published package) and the
# whole UI. Result: $OUT/server-dist (only changed and new files), $OUT/ui-dist.
#
# Usage: build.sh <checkout of tetrxs/paperclip> <out dir>
set -eu
SRC=$(cd "$1" && pwd)
OUT=$2
BASE=$(cat "$SRC/webscale/BASE_COMMIT")
mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)
rm -rf "$OUT/server-dist" "$OUT/ui-dist" "$OUT/emit"

cd "$SRC"
nice -n 10 pnpm install --frozen-lockfile --prefer-offline > "$OUT/install.log" 2>&1
nice -n 10 pnpm --filter @paperclipai/ui build > "$OUT/ui-build.log" 2>&1
cp -a ui/dist "$OUT/ui-dist"

cd "$SRC/server"
PAPERCLIP_TSC_EMIT_ONLY=1 PAPERCLIP_TYPECHECK_LOW_MEMORY=1 \
  nice -n 10 node ../scripts/run-tsc.mjs -p tsconfig.build.json --outDir "$OUT/emit" > "$OUT/server-build.log" 2>&1

# Server sources changed since the base version, without tests, as dist paths.
cd "$SRC"
git diff --name-only --diff-filter=AMR "$BASE" HEAD -- server/src \
  | grep -E '\.ts$' | grep -vE '(\.test\.ts|/__tests__/)' \
  | sed -e 's#^server/src/##' -e 's#\.ts$#.js#' > "$OUT/server-files.txt"
mkdir -p "$OUT/server-dist"
while read -r f; do
  mkdir -p "$OUT/server-dist/$(dirname "$f")"
  cp "$OUT/emit/$f" "$OUT/server-dist/$f"
done < "$OUT/server-files.txt"
rm -rf "$OUT/emit"
git rev-parse HEAD > "$OUT/COMMIT"
echo "built $(cat "$OUT/COMMIT"): $(wc -l < "$OUT/server-files.txt") server files, ui-dist"
