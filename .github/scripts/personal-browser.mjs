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
      // Fault injection exists only in this isolated Vite test server.
      if (id === root + '/src/services/firebase/personal.ts') {
        return code.replace('const ref = doc(drafts, input.id);',
          "await globalThis.beforeDraft?.(); const ref = doc(drafts, input.id);")
          .replace('async function repairPage() {', 'async function repairPage() { await globalThis.beforeRepair?.();')
          .replace('const { id, revision: base,', "await globalThis.beforeSave?.(); const { id, revision: base,")
      }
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
    const context = await browser.newContext({ viewport:{width,height}, timezoneId:'America/Toronto' })
    const page = await context.newPage()
    page.setDefaultTimeout(20000)
    await context.route('**/*', route => {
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
    stage = width + ' failed autosave and Keep'
    await page.evaluate(() => {
      globalThis.beforeDraft = () => { throw new Error('Synthetic write rejection') }
    })
    await label('Title').fill('First attempt')
    await dialog.getByText('Draft not saved',{exact:true}).waitFor()
    await button('Keep draft').click()
    await dialog.getByText('Changes not saved',{exact:true}).waitFor()
    assert.equal(await label('Title').inputValue(),'First attempt')
    stage = width + ' pending write and rapid navigation'
    await page.evaluate(() => {
      globalThis.beforeDraft = () => new Promise(resolve => {
        delete globalThis.beforeDraft
        globalThis.releaseDraft = resolve
      })
    })
    await label('Title').fill('Pending')
    await page.waitForFunction(() => !!globalThis.releaseDraft)
    await label('Title').fill('Intermediate')
    await label('Title').fill('The first ferry')
    await button('Back to journal').click()
    assert.ok(await label('Title').isDisabled())
    await page.evaluate(() => globalThis.releaseDraft())
    await button('Resume').click()
    assert.equal(await label('Title').inputValue(),'The first ferry')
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
    stage = width + ' rejected save and retry'
    await page.evaluate(() => {
      globalThis.beforeSave = () => { throw new Error('Synthetic save rejection') }
    })
    await button('Save Memory').click()
    await dialog.getByText('Synthetic save rejection').waitFor()
    assert.equal(await label('Private Note').inputValue(),'Remember the blue notebook.')
    await page.evaluate(() => { delete globalThis.beforeSave })
    await button('Save Memory').click()
    await button('Edit').waitFor()
    await shot('timeline')
    stage = width + ' second tab draft conflict'
    const other = await context.newPage()
    other.setDefaultTimeout(20000)
    await other.goto('http://127.0.0.1:5176/tl/')
    const otherButton = name => other.getByRole('button',{name,exact:true})
    await otherButton('Personal Journal').click()
    await otherButton('Edit').click()
    await other.getByRole('textbox',{name:'Private Note'}).fill('Other tab draft')
    await otherButton('Keep draft').click()
    await otherButton('Resume').waitFor()
    await other.close()
    await button('Edit').click()
    await button('Resume').click()
    assert.equal(await label('Private Note').inputValue(),'Other tab draft')
    await button('Keep draft').click()
    await button('Journal').click()
    await button('Edit').click()
    await button('Discard draft').click()
    await button('Drafts').click()
    await dialog.getByText('No drafts to resume.').waitFor()
    await button('Journal').click()
    stage = width + ' cancel edit'
    await button('Edit').click()
    assert.equal(await label('Private Note').inputValue(),'Remember the blue notebook.')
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
    await button('Close').click()
    stage = width + ' open Personal while recovery is blocked'
    await page.evaluate(() => {
      globalThis.beforeRepair = () => new Promise((_,reject) => {
        globalThis.rejectRepair = () => {
          delete globalThis.beforeRepair
          reject(new Error('Interrupted repair'))
        }
      })
    })
    await button('Personal Journal').click()
    await page.waitForFunction(() => !!globalThis.rejectRepair)
    await dialog.getByText('Your next Memory starts here.').waitFor()
    await page.evaluate(() => globalThis.rejectRepair())
    await button('Retry links').click()
    await button('Retry links').waitFor({state:'detached'})
    await button('All Memories').click()
    await dialog.locator('time[datetime="2026-01-02"]').waitFor()
    stage = width + ' custom Journal'
    await button('Journal').click()
    await button('New Journal').click()
    await label('Journal name').fill('Harbour walks')
    await label('Description').fill('Weekends by the water')
    await label('Icon').fill('⚓')
    await button('Save Journal').click()
    await dialog.getByRole('heading',{name:'Harbour walks'}).waitFor()
    await dialog.getByRole('button',{name:'＋ Quick Memory',exact:true}).click()
    await label('Title').fill('Lighthouse')
    await dialog.locator('summary').click()
    await label('Favourite').check()
    await label('Milestone').check()
    stage = width + ' private metadata'
    await dialog.getByRole('combobox',{name:'Mood'}).selectOption('4')
    await dialog.getByRole('combobox',{name:'Manual country'}).selectOption('CA')
    await label('Private tags').fill('coast, family')
    stage = width + ' inline person'
    await label('New person').fill('Ava')
    await button('Create and add').click()
    await button('Ava ×').waitFor()
    await dialog.getByText('Draft saved',{exact:true}).waitFor()
    await shot('details')
    stage = width + ' multiple links and tags'
    await button('Save Memory').click()
    await dialog.getByText('Lighthouse',{exact:true}).waitFor()
    await label('Current Journal').selectOption({index:0})
    await dialog.getByRole('heading',{name:'Harbour walks'}).waitFor()
    await dialog.locator('.pj-meta').filter({hasText:'Canada'}).waitFor()
    await shot('custom')
    stage = width + ' archive settings'
    await dialog.getByRole('button',{name:'Settings',exact:true}).click()
    await label('Journal name').fill('Coastal walks')
    await page.getByRole('checkbox',{name:/Archive/}).check()
    await button('Save Journal').click()
    await dialog.getByRole('heading',{name:'Coastal walks'}).waitFor()
    await button('All Memories').click()
    await dialog.getByText('Lighthouse',{exact:true}).waitFor()
    assert.equal(await dialog.getByText('Lighthouse',{exact:true}).count(),1)
    assert.equal(await dialog.getByText('Remember the blue notebook.').count(),0)
    stage = width + ' account isolation'
    await button('Close').click()
    await button('Sign out').click()
    await signup()
    await button('Personal Journal').click()
    await button('All Memories').click()
    await dialog.getByText('Your next Memory starts here.').waitFor()
    assert.equal(await page.getByText('The first ferry').count(),0)
    await context.close()
    stdout.write('Passed authenticated journal checks at ' + width + '\n')
  }
} catch (error) {
  stdout.write('::error::Browser check failed at ' + stage + ' ' + error.message.split('\n')[0] + '\n')
  throw error
} finally {
  await browser.close()
  await server.close()
}
