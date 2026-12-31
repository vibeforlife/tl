#!/usr/bin/env bash
set -euo pipefail
# Copy the actual service modules. Only the Firestore binding is substituted.
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
cp firestore.rules storage.rules .github/scripts/rules.mjs "$scratch/"
cp .github/scripts/personal.mjs src/services/firebase/personal.ts "$scratch/"
cp .github/emulators/package*.json src/services/firebase/{entries,journeys}.ts "$scratch/"
echo "export const db = globalThis.fixtureDb" > "$scratch/firestore"
cd "$scratch"
cat >firebase.json <<'JSON'
{
  "firestore": {"rules": "firestore.rules"},
  "storage": {"rules": "storage.rules"},
  "emulators": {
    "firestore": {"host":"127.0.0.1","port":8180},
    "storage": {"host":"127.0.0.1","port":9199},
    "ui": {"enabled":false}
  }
}
JSON
npm ci --no-audit --no-fund
node_modules/.bin/firebase emulators:exec --only firestore,storage --project demo-tl "node rules.mjs" | tee results.log
grep -Fq 'Passed entry, People, role, invitation and Relive checks' results.log
grep -Fq 'Passed Storage and membership revocation checks' results.log
grep -Fq 'Passed private Memory contract' results.log
