#!/usr/bin/env bash
#
# Creates the rollback artefacts for a deploy:
#
#   1. `gh-pages-backup` — the currently live site, preserved before it is
#      overwritten, so a bad deploy can be reverted.
#   2. a `checkpoint-<stamp>-<sha>` tag on the source commit, so source can be
#      restored at that point.
#
# Both are consumed by `.github/workflows/rollback.yml`.
#
# Deliberately publishes NOTHING. An earlier version of this logic ran
# `gh release create` with a tarball of `dist/`; because Vite inlines VITE_*
# values at build time, that published the OpenRouter API key and OpenRouter
# revoked it. It also failed intermittently in CI. Neither the built bundle nor
# any Release is created here — the bundle is reproducible from source and is
# served from gh-pages.
#
# Usage: bash scripts/checkpoint.sh   (run from the repository root)
#
# Requires: git, with `origin` configured. The CI job provides GH_TOKEN for the
# tag/backup pushes; locally the developer's own credentials are used.

set -euo pipefail

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

# 1. Preserve the previously live site into gh-pages-backup.
if git ls-remote --exit-code --heads origin gh-pages >/dev/null 2>&1; then
  git fetch origin gh-pages:refs/remotes/origin/gh-pages
  git push origin refs/remotes/origin/gh-pages:refs/heads/gh-pages-backup --force
  echo "Backed up previous live gh-pages commit to branch: gh-pages-backup"
else
  echo "No gh-pages branch yet; nothing to back up."
fi

# 2. Create an immutable checkpoint tag on this source commit.
SHORT_SHA="$(git rev-parse --short HEAD)"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
CHECKPOINT_TAG="checkpoint-${STAMP}-${SHORT_SHA}"

git tag -a "$CHECKPOINT_TAG" -m "FinTrack verified checkpoint ${CHECKPOINT_TAG} (commit ${SHORT_SHA})"
git push origin "refs/tags/${CHECKPOINT_TAG}"

# Exposed to later CI steps (e.g. artifact naming). Harmless locally.
if [ -n "${GITHUB_ENV:-}" ]; then
  echo "CHECKPOINT_TAG=${CHECKPOINT_TAG}" >> "$GITHUB_ENV"
fi

echo "Created checkpoint ${CHECKPOINT_TAG}"
