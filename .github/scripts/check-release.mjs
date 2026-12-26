import { env } from 'node:process'

const keys = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_MAPBOX_ACCESS_TOKEN',
]

export function checkRelease(values) {
  for (const key of keys) {
    const value = values[key]?.trim()
    if (!value || value.endsWith('.invalid') || value === 'synthetic-only' ||
        value === 'pk.synthetic' || (key === 'VITE_FIREBASE_PROJECT_ID' && value.startsWith('demo-'))) {
      throw new Error('Missing or synthetic release configuration for ' + key)
    }
  }

  for (const field of ['PROJECT_ID', 'STORAGE_BUCKET']) {
    const expected = values['PRODUCTION_FIREBASE_' + field]
    if (!expected || expected !== values['VITE_FIREBASE_' + field] ||
        !/^[a-z0-9][a-z0-9.-]+$/.test(expected) ||
        /(^|[.-])(demo|stage|staging|dev|test|sandbox|preview)([.-]|$)/i.test(expected)) {
      throw new Error('Unverified production Firebase ' + field)
    }
  }
  const project = values.VITE_FIREBASE_PROJECT_ID
  if (values.VITE_FIREBASE_AUTH_DOMAIN !== project + '.firebaseapp.com' ||
      !values.VITE_FIREBASE_APP_ID.startsWith('1:' + values.VITE_FIREBASE_MESSAGING_SENDER_ID + ':web:')) {
    throw new Error('Inconsistent Firebase web configuration')
  }
}

if (import.meta.main) checkRelease(env)
