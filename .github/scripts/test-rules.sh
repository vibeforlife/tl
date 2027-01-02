#!/usr/bin/env bash
set -euo pipefail
# Copy the actual service modules. Only the Firestore binding is substituted.
export M2_ROOT="$PWD"
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
cp .github/scripts/personal-browser.mjs "$scratch/"
cp firestore.rules storage.rules .github/scripts/rules.mjs "$scratch/"
cp .github/scripts/personal.mjs src/services/firebase/personal.ts "$scratch/"
cp .github/emulators/package*.json src/services/firebase/{entries,journeys,pages,people}.ts "$scratch/"
echo "export const db = globalThis.fixtureDb" > "$scratch/firestore"
cd "$scratch"
sed -i "s|from './pages'|from './pages.ts'|" entries.ts journeys.ts people.ts
sed -i "s|from './journeys'|from './journeys.ts'|" people.ts
cat >firebase.json <<'JSON'
{
  "firestore": {"rules": "firestore.rules"},
  "storage": {"rules": "storage.rules"},
  "emulators": {
    "auth": {"host":"127.0.0.1","port":9099},
    "firestore": {"host":"127.0.0.1","port":8180},
    "storage": {"host":"127.0.0.1","port":9199},
    "ui": {"enabled":false}
  }
}
JSON
npm ci --no-audit --no-fund
services=firestore,storage
tests='node rules.mjs'
if [[ -n "${M2_SHOTS:-}" ]]; then
  services+=,auth
  tests+=' && node personal-browser.mjs'
fi
node_modules/.bin/firebase emulators:exec --only "$services" --project demo-tl "$tests" | tee results.log
grep -Fq 'Passed entry, People, role, invitation and Relive checks' results.log
grep -Fq 'Passed Storage and membership revocation checks' results.log
grep -Fq 'Passed private Memory contract' results.log
