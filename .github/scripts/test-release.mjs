import assert from 'node:assert/strict'
import { env } from 'node:process'
import { checkRelease } from './check-release.mjs'

const keys = Object.keys(env).filter(key => key.startsWith('VITE_'))
assert.equal(keys.length, 7)
const fixture = Object.fromEntries(keys.map(key => [key, 'fixture-value']))
Object.assign(fixture, {
  PRODUCTION_FIREBASE_PROJECT_ID: "example-live", VITE_FIREBASE_PROJECT_ID: "example-live",
  PRODUCTION_FIREBASE_STORAGE_BUCKET: "example-live.appspot.com", VITE_FIREBASE_STORAGE_BUCKET: "example-live.appspot.com",
  VITE_FIREBASE_AUTH_DOMAIN: "example-live.firebaseapp.com", VITE_FIREBASE_APP_ID: "1:123:web:abc",
  VITE_FIREBASE_MESSAGING_SENDER_ID: "123",
})
checkRelease(fixture)
for (const key of keys) {
  for (const value of [undefined, '  ']) {
    assert.throws(() => checkRelease({ ...fixture, [key]: value }), new RegExp(key))
  }
}
assert.throws(() => checkRelease(env), /synthetic/)
for (const field of ['PROJECT_ID', 'STORAGE_BUCKET']) {
  const expected = 'PRODUCTION_FIREBASE_' + field
  const actual = 'VITE_FIREBASE_' + field
  assert.throws(() => checkRelease({ ...fixture, [expected]: undefined }), /Unverified/)
  assert.throws(() => checkRelease({ ...fixture, [actual]: 'other-project' }), /Unverified/)
  assert.throws(() => checkRelease({ ...fixture, [expected]: 'tl-staging', [actual]: 'tl-staging' }), /Unverified/)
}
for (const field of ['AUTH_DOMAIN', 'APP_ID', 'MESSAGING_SENDER_ID']) {
  assert.throws(() => checkRelease({ ...fixture, ['VITE_FIREBASE_' + field]: 'other' }), /Inconsistent/)
}
