#!/bin/sh
# Restore the browser dependencies of the local RSSHub container after it is recreated.
set -eu
container=${RSSHUB_LOCAL_CONTAINER:-evsir2-rsshub-local}
docker inspect "$container" >/dev/null
docker exec "$container" sh -c '
  set -eu
  version=$(node -p "require(\"patchright/package.json\").version")
  mkdir -p /tmp/evsir-browser-install
  cd /tmp/evsir-browser-install
  npm install --no-save --no-audit --no-fund "patchright@$version"
  ./node_modules/.bin/patchright install-deps chromium
  ./node_modules/.bin/patchright install chromium --only-shell
'
