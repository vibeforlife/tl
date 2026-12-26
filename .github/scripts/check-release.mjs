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
}

if (import.meta.main) checkRelease(env)
