#!/usr/bin/env bash
set -euo pipefail
# Only copied rules and disposable demo data are visible to the emulator project.
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
cp firestore.rules storage.rules .github/scripts/rules.mjs "$scratch/"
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
npm install --no-save --no-audit --no-fund firebase-tools@14.27.0 @firebase/rules-unit-testing@5.0.2 firebase@12.18.0
node_modules/.bin/firebase emulators:exec --only firestore,storage --project demo-tl "node rules.mjs" | tee results.log
grep -Fq 'Passed entry, People, role, invitation and Relive checks' results.log
grep -Fq 'Passed Storage and membership revocation checks' results.log
