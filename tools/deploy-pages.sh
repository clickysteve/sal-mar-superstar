#!/usr/bin/env bash
# Build the app and publish dist/ to the gh-pages branch for GitHub Pages.
# The branch holds only the built site, one commit per deploy.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

remote="$(git remote get-url origin)"
source_rev="$(git rev-parse --short HEAD)"

npx vite build

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp -R dist/. "$work/"
touch "$work/.nojekyll"

cd "$work"
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C "$root" config user.name)" \
    -c user.email="$(git -C "$root" config user.email)" \
    commit -q -m "Deploy Sal-Mar Superstar from $source_rev"
git push -f "$remote" gh-pages

echo "Published $source_rev to the gh-pages branch."
