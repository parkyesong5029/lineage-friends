#!/usr/bin/env bash
# Run only from a checked, isolated release directory in the owner's Cloud Shell.
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")"
readonly P=lineage-friends
readonly INSTANCE=lineage-friends-default-rtdb
[[ "$(gcloud projects describe "$P" --project "$P" --format='value(projectNumber)')" == "96898225404" ]] || { echo "Unexpected project."; exit 1; }
billing="$(gcloud billing projects describe "$P" --project "$P" --format='value(billingEnabled)')"
[[ "${billing,,}" = false ]] || { echo "Requires confirmed unlinked billing."; exit 1; }
echo "TARGET_VERIFIED $P BILLING_UNLINKED"
[[ -z "${FIREBASE_DATABASE_EMULATOR_HOST:-}" && -z "${FIRESTORE_EMULATOR_HOST:-}" ]] || exit 1
sha256sum --quiet -c SHA256SUMS
export CI=true FIREBASE_CLI_DISABLE_UPDATE_CHECK=true
fb() { firebase "$@" --project "$P" --non-interactive; }
check_catalog(){
  fb database:get /catalog/v1 --instance "$INSTANCE" --output catalog-read.json > /dev/null
  node --input-type=module <<'NODE'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>JSON.parse(readFileSync(f,'utf8'));
const prior=read('catalog-read.json');
const simplify=o=>{
  if(o===null||typeof o!=='object')return o;
  const ordered=Object.fromEntries(Object.entries(o).map(([k,v])=>[k,simplify(v)]).filter(([,v])=>v!=null));
  return Object.keys(ordered).length?ordered:null;
};
if(prior===null)console.log('blank');
else{
  try{assert.deepEqual(prior,simplify(read('catalog.json')));}
  catch{console.error('Existing catalog differs. Create a versioned migration before deploying.');process.exit(1);}
  console.log('same');
}
NODE
}
result="$(check_catalog)"
if [[ "$result" == "blank" ]]; then
  fb database:update /catalog/v1 catalog.json --instance "$INSTANCE" --force
  result="$(check_catalog)"
fi
[[ "$result" = "same" ]] || { echo "Catalog verification failed"; exit 1; }
echo "CATALOG_VERIFIED"
fb deploy --only database,firestore:rules
echo "RULES_PUBLISHED"
fb deploy --only hosting --message "Friends $(cat VERSION)"
echo "HOSTING_PUBLISHED $(cat VERSION)"
