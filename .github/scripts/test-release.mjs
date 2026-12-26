import assert from 'node:assert/strict'
import { env } from 'node:process'
import { checkRelease } from './check-release.mjs'

const keys = Object.keys(env).filter(key => key.startsWith('VITE_'))
assert.equal(keys.length, 7)
const fixture = Object.fromEntries(keys.map(key => [key, 'fixture-value']))
checkRelease(fixture)
for (const key of keys) {
  for (const value of [undefined, '  ']) {
    assert.throws(() => checkRelease({ ...fixture, [key]: value }), new RegExp(key))
  }
}
assert.throws(() => checkRelease(env), /synthetic/)
