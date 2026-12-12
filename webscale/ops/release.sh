#!/bin/sh
# Publishes the current head of our work branch as a release:
#   1. an annotated tag webscale-YYYY.MM.DD (with -2, -3 ... if that day already has one),
#   2. a fast-forward of the branch webscale/stable to the same commit.
# Installs made with `paperclipai install --repo tetrxs/paperclip --ref webscale/stable`
# then pick it up with `paperclipai update`. The push never forces: if
# webscale/stable has commits the work branch lacks, it stops.
#
# Usage: release.sh [--dry-run]
# Settings: RELEASE_REMOTE (default origin), RELEASE_BRANCH (default webscale/2026.1207),
#           STABLE_BRANCH (default webscale/stable)
set -eu
REMOTE=${RELEASE_REMOTE:-origin}
BRANCH=${RELEASE_BRANCH:-webscale/2026.1207}
STABLE=${STABLE_BRANCH:-webscale/stable}
DRY=0
[ "${1:-}" = "--dry-run" ] && DRY=1

fail() { echo "release: $*" >&2; exit 1; }

[ -z "$(git status --porcelain)" ] || fail "working tree is not clean"
git fetch --quiet "$REMOTE" "$BRANCH" || fail "cannot fetch $REMOTE $BRANCH"
HEAD_SHA=$(git rev-parse HEAD)
BRANCH_SHA=$(git rev-parse FETCH_HEAD)
[ "$HEAD_SHA" = "$BRANCH_SHA" ] || fail "HEAD ($HEAD_SHA) is not $REMOTE/$BRANCH ($BRANCH_SHA); check out and pull it first"

# webscale/stable must be an ancestor of the new head (fast-forward only).
if git fetch --quiet "$REMOTE" "$STABLE" 2>/dev/null; then
  STABLE_SHA=$(git rev-parse FETCH_HEAD)
  [ "$STABLE_SHA" = "$HEAD_SHA" ] && fail "$STABLE already points at $HEAD_SHA, nothing to release"
  git merge-base --is-ancestor "$STABLE_SHA" "$HEAD_SHA" \
    || fail "$STABLE ($STABLE_SHA) is not an ancestor of $HEAD_SHA; refusing to rewrite it"
else
  STABLE_SHA=""
fi

DAY=$(date +%Y.%m.%d)
TAG="webscale-$DAY"
n=2
while git ls-remote --exit-code --tags "$REMOTE" "refs/tags/$TAG" >/dev/null 2>&1 || git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; do
  TAG="webscale-$DAY-$n"
  n=$((n + 1))
done

echo "release: $TAG at $HEAD_SHA"
[ -n "$STABLE_SHA" ] && echo "release: $STABLE moves from $STABLE_SHA" || echo "release: $STABLE is created"
if [ "$DRY" = 1 ]; then
  echo "release: dry run, nothing pushed"
  exit 0
fi

git tag -a "$TAG" -m "Webscale release $TAG" "$HEAD_SHA"
git push "$REMOTE" "refs/tags/$TAG"
git push "$REMOTE" "$HEAD_SHA:refs/heads/$STABLE"
echo "release: done. Installs on $STABLE update with: paperclipai update"
