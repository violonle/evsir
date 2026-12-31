#!/bin/bash
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
URL="http://127.0.0.1:4399"
if curl -fsS --noproxy '*' "${URL}/api/health" >/dev/null 2>&1; then
  open "${URL}"
  exit 0
fi
(sleep 1 && open "${URL}") &
exec node studio.ts
