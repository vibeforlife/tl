// Runs only in a disposable demo project. No emulator switch in the deployed app.
import { chromium } from 'playwright-core'
import { env, stdout } from 'node:process'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

const { URL } = globalThis
assert.equal(env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099')
assert.equal(env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8180')
const root = env.M2_ROOT
Object.assign(env, {
  VITE_FIREBASE_API_KEY: 'synthetic-only', VITE_FIREBASE_PROJECT_ID: 'demo-tl',
  VITE_FIREBASE_STORAGE_BUCKET: 'demo-tl.invalid', VITE_FIREBASE_AUTH_DOMAIN: 'demo-tl.invalid',
  VITE_FIREBASE_APP_ID: '1:100000000000:web:0000000000000000000000',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '100000000000', VITE_MAPBOX_ACCESS_TOKEN: '',
})
const { createServer } = await import(root + '/node_modules/vite/dist/node/index.js')
const server = await createServer({
  root, server: { host: '127.0.0.1', port: 5176, strictPort: true },
  plugins: [{
    name: 'isolated-firebase',
    enforce: 'pre',
    transform(code, id) {
      if (id !== root + '/src/services/firebase/config.ts') return
      return code + `
        import { getAuth, connectAuthEmulator } from 'firebase/auth';
        import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
        import { connectStorageEmulator, getStorage } from 'firebase/storage';
        if (firebaseApp.options.projectId !== 'demo-tl') throw Error('Expected demo project');
        connectAuthEmulator(getAuth(firebaseApp), 'http://127.0.0.1:9099', { disableWarnings: true });
        connectFirestoreEmulator(getFirestore(firebaseApp), '127.0.0.1', 8180);
        connectStorageEmulator(getStorage(firebaseApp), '127.0.0.1', 9199);
      `
    },
  }],
})
await server.listen()
const browser = await chromium.launch({ executablePath: env.CHROME_BIN || '/usr/bin/google-chrome' })
let stage = 'launch'
try {
  for (const [width,height] of [[1440,940],[390,844]]) {
    const page = await browser.newPage({ viewport:{width,height}, timezoneId:'America/Toronto' })
    page.setDefaultTimeout(20000)
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      return url.hostname === '127.0.0.1' && ['5176','9099','8180','9199'].includes(url.port)
        ? route.continue() : route.abort()
    })
    const button = name => page.getByRole('button',{name,exact:true})
    const label = name => ['Private Note','Story'].includes(name) ? page.getByRole('textbox',{name,exact:true}) : page.getByLabel(name,{exact:true})
    const dialog = page.getByRole('dialog')
    async function signup() {
      await button('Create one').click()
      await label('Email').fill(randomUUID() + '@example.invalid')
      await label('Password').fill(randomUUID())
      await button('Create Account').click()
      await button('Personal Journal').waitFor()
    }
    async function shot(name) {
      assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await page.screenshot({path:env.M2_SHOTS+'/'+width+'-'+name+'.png'})
    }
    stage = width + ' registration'
    await page.goto('http://127.0.0.1:5176/tl/')
    await signup()
    stage = width + ' capture'
    await button('＋ Quick Memory').click()
    assert.equal(await label('Date').inputValue(),await page.evaluate(()=>new Date().toLocaleDateString('sv-SE')))
    assert.ok(await label('Include in Personal Journal').isChecked())
    await label('Title').fill('The first ferry')
    await label('Story').fill('Fog lifted from the harbour just as the bell rang. We had the whole upper deck to ourselves.')
    await label('Private Note').fill('Remember the blue notebook.')
    await dialog.getByText('Draft saved',{exact:true}).waitFor()
    await shot('capture')
    stage = width + ' resume after reload'
    await page.reload()
    await button('Personal Journal').click()
    await button('Drafts').click()
    await button('Resume').click()
    assert.equal(await label('Private Note').inputValue(),'Remember the blue notebook.')
    await button('Save Memory').click()
    await button('Edit').waitFor()
    await shot('timeline')
    stage = width + ' cancel edit'
    await button('Edit').click()
    await label('Private Note').fill('Discard this draft')
    await dialog.getByText('Draft saved',{exact:true}).waitFor()
    page.once('dialog',prompt=>prompt.accept())
    await button('Cancel').click()
    await button('Edit').click()
    assert.equal(await label('Private Note').inputValue(),'Remember the blue notebook.')
    stage = width + ' change date and unlink'
    await label('Date').fill('2026-01-02')
    await button('Save changes').click()
    await dialog.locator('time[datetime="2026-01-02"]').waitFor()
    await button('Edit').click()
    await label('Include in Personal Journal').uncheck()
    await button('Save changes').click()
    await dialog.getByRole('heading',{name:'All Memories'}).waitFor()
    await button('Edit').waitFor()
    await button('Journal').click()
    await dialog.getByText('Your next Memory starts here.').waitFor()
    stage = width + ' account isolation'
    await button('Close').click()
    await button('Sign out').click()
    await signup()
    await button('Personal Journal').click()
    await button('All Memories').click()
    await dialog.getByText('Your next Memory starts here.').waitFor()
    assert.equal(await page.getByText('The first ferry').count(),0)
    await page.close()
    stdout.write('Passed authenticated journal checks at ' + width + '\n')
  }
} catch (error) {
  stdout.write('::error::Browser check failed at ' + stage + ' ' + error.message.split('\n')[0] + '\n')
  throw error
} finally {
  await browser.close()
  await server.close()
}
