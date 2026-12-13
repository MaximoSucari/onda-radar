#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export PORT="${PORT:-4173}"
url="http://127.0.0.1:$PORT"
onda_ready() {
  curl --silent --fail --max-time 2 "$url/" | grep -q 'Onda · Radar de oportunidades'
}
if onda_ready; then
  open "$url"
  exit 0
fi
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)'; then
  print 'Onda necesita Node.js 24 o posterior.'
  exit 1
fi
if [[ ! -d node_modules/@vendure/core || ! -d node_modules/sharp || ! -d node_modules/better-sqlite3 ]]; then npm ci; fi
npm run build
(
  for attempt in {1..40}; do
    if onda_ready; then open "$url"; exit 0; fi
    sleep 0.25
  done
) &
exec npm start
