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
      if (id === root + '/src/services/firebase/places.ts') {
        return code.replace('remove: (id:string) => deleteDoc(doc(places,id)),',
          'remove: async (id:string) => { await globalThis.beforeRemove?.(); await deleteDoc(doc(places,id)); },')
      }
      if (id === root + '/src/features/journeys/JourneyMap.tsx') {
        // Simulate a queued marker click without contacting Mapbox.
        return code.replace('if (!MAPBOX_TOKEN) {', `if (!MAPBOX_TOKEN) {
          if (actionLabel && onViewEntry) globalThis.lateMarker = () => onViewEntry(entries[0]);`)
      }
      if (id === root + '/src/services/firebase/personal.ts') {
        return code.replace('const ref = doc(drafts, input.id);',
          "await globalThis.beforeDraft?.(); const ref = doc(drafts, input.id);")
          .replace('return { initialize, discovery,', 'globalThis.fixtureStore = {save, writeDraft, putJournal}; return { initialize, discovery,')
          .replace('return { items: [...items.values()], incomplete };', 'await globalThis.delayDiscovery?.(); return { items: [...items.values()], incomplete };')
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
    const nav = page.getByRole('navigation',{name:'Main navigation'})
    const destination = name => nav.getByRole('button',{name,exact:true})
    async function go(name) {
      await destination(name).click()
      await nav.locator('[aria-current="page"]').filter({hasText:name}).waitFor()
    }
    async function homeShot(name) {
      await page.evaluate(()=>globalThis.scrollTo(0,0))
      await page.evaluate(()=>globalThis.document.fonts.ready)
      await page.waitForFunction(()=>globalThis.document.querySelectorAll('.library [role=status]').length===0)
      assert.ok(await nav.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'navigation overflows')
      assert.ok(await page.evaluate(()=>globalThis.document.body.scrollWidth<=globalThis.innerWidth+1),'page overflows')
      assert.ok(await button('＋ Quick Memory').isVisible())
      await page.screenshot({path:env.M2_SHOTS+'/'+width+'-'+name+'.png',animations:'disabled'})
    }
    async function journey(name) {
      stage = width + ' creating ' + name
      await go('Journeys')
      await button('Create a Journey').click()
      await label('Journey name').fill(name)
      await label('Place').fill('Halifax')
      await label('Start date').fill('2026-03-01')
      await label('End date').fill('2026-03-05')
      await button('Create Journey').click()
      await page.getByText(name,{exact:true}).click()
      await page.getByRole('heading',{name,exact:true}).waitFor()
      stage = width + ' journey capture'
      const form = page.locator('form.entry-form')
      await form.getByLabel('Title *',{exact:true}).fill('Wharf at dawn')
      await form.getByLabel('Date *',{exact:true}).fill('2026-03-02')
      await form.getByLabel('Story *',{exact:true}).fill('Boats in the harbour.')
      if (name === 'Atlantic weekend') await form.getByRole('checkbox',{name:'Ava',exact:true}).check()
      await form.getByRole('button',{name:'Save Memory'}).click()
      stage = width + ' journey search'
      const search = page.getByRole('searchbox',{name:/Search memories/})
      await search.or(form.getByRole('alert')).first().waitFor()
      assert.equal(await form.getByRole('alert').count(),0,'Journey capture rejected')
      await search.fill('Wharf')
      await page.getByText('Wharf at dawn',{exact:true}).first().waitFor()
      await button('Calendar').click()
      await page.locator('.discover-calendar button').filter({hasText:'Wharf'}).waitFor()
      await button('Album').click()
      await button('Map').click()
      await button('Timeline · Cards').click()
      await button('Export PDF').waitFor()
      await button('✦ Relive this Journey').waitFor()
      stage = width + ' journey restoration'
      await page.reload()
      await page.getByRole('heading',{name,exact:true}).waitFor()
      await button('← Your journeys').click()
      stage = width + ' journey collection discovery'
      await page.getByText(name,{exact:true}).waitFor()
      await label('Search Journeys').fill('Boats')
      await page.locator('.discover-filters summary').click()
      await label('Without photo').check()
      await label('From').fill('2026-03-03')
      await page.getByText('No matching Journeys.').waitFor()
      await label('From').fill('2026-03-02')
      await label('Sort Journeys').selectOption('Oldest first')
      await page.getByText(name,{exact:true}).waitFor()
      await button('Reset').click()
      assert.equal(await label('Search Journeys').inputValue(),'')
      assert.ok(!await label('Without photo').isChecked())
      stage = width + ' journey back to list'
      await page.getByText(name,{exact:true}).click()
      await button('← Your journeys').click()
      await go('Home')
      await page.getByText(name,{exact:true}).first().waitFor()
      stage = width + ' travel count'
      await page.locator('.td-insight').filter({hasText:'Memories across your Journeys'}).locator('strong').filter({hasText:/^1$/}).waitFor()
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
    stage = width + ' confirm second tab draft'
    await otherButton('Resume').waitFor()
    await other.close()
    await button('Edit').click()
    await button('Resume').click()
    assert.equal(await label('Private Note').inputValue(),'Other tab draft')
    await button('Keep draft').click()
    await button('Journal').click()
    await button('Edit').click()
    stage = width + ' confirm discard before listing drafts'
    await button('Discard draft').click()
    await button('Discard draft').waitFor({state:'detached'})
    await button('Edit').waitFor()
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
    stage = width + ' unlinked personal list'
    await dialog.getByRole('heading',{name:'All Memories'}).waitFor()
    await button('Edit').waitFor()
    await button('Journal').click()
    stage = width + ' empty Journal after unlink'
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
    await dialog.getByRole('button',{name:'All Memories',exact:true}).click()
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
    stage = width + ' journal discovery'
    await label('Search Journal Memories').fill('family')
    await dialog.getByRole('button',{name:'Calendar',exact:true}).click()
    await dialog.locator('.discover-calendar button').filter({hasText:'Lighthouse'}).waitFor()
    await shot('journal-calendar')
    await button('Album').click()
    await dialog.getByText('No matching photos.').waitFor()
    await button('Map').click()
    await dialog.getByText('No matching locations.').waitFor()
    await button('Reset').click()
    stage = width + ' archive settings'
    await dialog.getByRole('button',{name:'Settings',exact:true}).click()
    await label('Journal name').fill('Coastal walks')
    await page.getByRole('checkbox',{name:/Archive/}).check()
    await button('Save Journal').click()
    await dialog.getByRole('heading',{name:'Coastal walks'}).waitFor()
    await dialog.getByRole('button',{name:'All Memories',exact:true}).click()
    await dialog.getByText('Lighthouse',{exact:true}).waitFor()
    assert.equal(await dialog.getByText('Lighthouse',{exact:true}).count(),1)
    assert.equal(await dialog.getByText('Remember the blue notebook.').count(),0)
    stage = width + ' journal-only Home'
    await button('Close').click()
    await page.locator('.library-memory').filter({hasText:'Lighthouse'}).waitFor()
    assert.equal(await page.locator('.library-memory').count(),2)
    assert.equal(await page.getByText('Remember the blue notebook.').count(),0)
    await homeShot('journal-only')
    stage = width + ' keyboard navigation'
    await destination('Journeys').focus()
    await page.keyboard.press('Tab')
    assert.ok(await destination('Journals').evaluate(el=>el.matches(':focus-visible')))
    await page.keyboard.press('Enter')
    await label('Search Journals').waitFor()
    stage = width + ' journal persistence'
    await page.reload()
    await label('Search Journals').waitFor()
    stage = width + ' journal collection discovery'
    await button('Open Journal Personal Journal').waitFor()
    await label('Search Journals').fill('coast')
    await page.locator('.discover-filters summary').click()
    await label('Canada').check()
    await label('Ava').check()
    await label('Sort Journals').selectOption('Recently edited')
    await button('Open Journal Personal Journal').waitFor()
    await label('Search Journals').fill('blue notebook')
    await page.getByText('No matching Journals.').waitFor()
    await button('Reset').click()
    assert.ok(!await label('Ava').isChecked())
    await button('Open Journal Personal Journal').click()
    await dialog.getByText('Lighthouse',{exact:true}).waitFor()
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'detached'})
    await journey('Atlantic weekend')
    stage = width + ' mixed Home'
    await page.locator('.library-memory').filter({hasText:'Lighthouse'}).waitFor()
    await homeShot('mixed-home')
    stage = width + ' combined dashboard popup'
    await page.locator('.td-word-cloud__name[title="Ava: 2 Memories"]').click()
    await dialog.getByText('Wharf at dawn',{exact:true}).waitFor()
    await dialog.getByText('Lighthouse',{exact:true}).waitFor()
    await page.locator('.td-person-popup__profile').click()
    const profile = page.locator('.people-directory__profile-panel')
    await profile.getByText('2 associated Memories',{exact:true}).waitFor()
    assert.equal(await page.locator('.people-directory__list-panel').isVisible(),width>760)
    assert.equal(await profile.locator('.library-memory').count(),2)
    stage = width + ' private profile details'
    await profile.getByRole('button',{name:'Edit',exact:true}).click()
    await label('Relationship or custom category').fill('Walking club')
    await label('Birthday').fill('2001-02-03')
    await label('Aliases (comma-separated)').fill('Av')
    await label('Notes').fill('Synthetic profile note')
    await button('Save changes').click()
    await profile.getByText('Walking club',{exact:true}).waitFor()
    await profile.getByText('2001-02-03',{exact:true}).waitFor()
    await profile.getByText('2 associated Memories',{exact:true}).waitFor()
    await profile.locator('.people-range').scrollIntoViewIfNeeded()
    assert.ok(await page.evaluate(()=>globalThis.document.body.scrollWidth<=globalThis.innerWidth+1),'profile overflows')
    await page.screenshot({path:env.M2_SHOTS+'/'+width+'-people.png',animations:'disabled'})
    await profile.locator('.library-memory').filter({hasText:'Lighthouse'}).click()
    await dialog.getByText('Lighthouse',{exact:true}).waitFor()
    await button('Close').click()
    if (width<760) await button('← Back to people').click()
    await label('Search people').fill('Av')
    await page.locator('.people-card__view').filter({hasText:'Ava'}).waitFor()
    await go('All Memories')
    await page.locator('.library-memory').filter({hasText:'Lighthouse'}).waitFor()
    await page.locator('.library-memory').filter({hasText:'Wharf at dawn'}).waitFor()
    assert.equal(await page.locator('.library-memory').count(),3)
    await label('Search All Memories').fill('blue notebook')
    assert.equal(await page.locator('.library-memory').count(),0)
    await label('Search All Memories').fill('')
    await homeShot('all-memories')
    stage = width + ' discovery facets'
    await page.locator('.discover-filters summary').click()
    await label('Canada').check()
    await label('family').check()
    await label('Sort memories').selectOption('Recently edited')
    assert.equal(await page.locator('.library-memory').count(),1)
    await button('Calendar').click()
    await page.locator('.discover-calendar button').filter({hasText:'Lighthouse'}).waitFor()
    await page.locator('.discover-filters summary').click()
    await homeShot('filtered-calendar')
    await button('Map').click()
    await page.getByText('No matching locations.').waitFor()
    stage = width + ' requested location and saved places'
    await page.evaluate(()=>{
      globalThis.calls = 0
      globalThis.Object.defineProperty(globalThis.navigator,'geolocation',{value:{
        getCurrentPosition:ok=>{globalThis.calls++;ok({coords:{latitude:42,longitude:-71}})},
      }})
    })
    await button('Search Mapbox').click()
    await page.getByText('Mapbox search is unavailable without a configured token.').waitFor()
    assert.equal(await page.evaluate(()=>globalThis.calls),0)
    await button('Use current location').click()
    await label('Place name').fill('Test pier')
    await button('Save place').click()
    await button('Test pier').click()
    await label('Place name').fill('North pier')
    await button('Rename place').click()
    await button('North pier').waitFor()
    assert.equal(await page.evaluate(()=>globalThis.calls),1)
    await page.locator('.my-places').scrollIntoViewIfNeeded()
    assert.ok(await page.evaluate(()=>globalThis.document.body.scrollWidth<=globalThis.innerWidth+1),'places overflow')
    await page.screenshot({path:env.M2_SHOTS+'/'+width+'-places.png',animations:'disabled'})
    await button('Album').click()
    await page.getByText('No matching photos.').waitFor()
    await button('Reset').click()
    assert.equal(await page.locator('.library-memory').count(),3)
    stage = width + ' global search'
    const global = page.locator('.discover-global')
    await global.locator('summary').click()
    for (const [term,expected] of [['Atlantic','Atlantic weekend'],['Coastal','Coastal walks'],['Ava','Person · Ava'],['bell rang','The first ferry']]) {
      await label('Global search').fill(term)
      await global.getByText(expected,{exact:false}).first().waitFor()
    }
    await label('Global search').fill('Synthetic profile note')
    await global.getByText('No matches.').waitFor()
    await label('Global search').fill('blue notebook')
    await global.getByText('No matches.').waitFor()
    await global.locator('summary').click()
    await page.locator('.library-memory').filter({hasText:'Lighthouse'}).click()
    await dialog.getByText('Lighthouse',{exact:true}).waitFor()
    await button('Close').click()
    stage = width + ' combined Journey entry and Back'
    await page.locator('.library-memory').filter({hasText:'Wharf at dawn'}).click()
    await page.locator('[data-entry-id]').filter({hasText:'Wharf at dawn'}).first().waitFor()
    await button('← Your journeys').click()
    await label('Search All Memories').waitFor()
    stage = width + ' People and Back'
    await go('People')
    await label('Search people').waitFor()
    await button('← Back').click()
    await label('Search All Memories').waitFor()
    stage = width + ' account isolation'
    await page.evaluate(() => {
      globalThis.delayDiscovery = () => new Promise(resolve => {
        delete globalThis.delayDiscovery
        globalThis.releaseDiscovery = resolve
      })
    })
    await global.locator('summary').click()
    await page.waitForFunction(()=>!!globalThis.releaseDiscovery)
    await button('Sign out').click()
    await signup()
    await page.evaluate(()=>globalThis.releaseDiscovery())
    await global.locator('summary').click()
    await label('Global search').fill('Lighthouse')
    await global.getByText('No matches.').waitFor()
    await global.locator('summary').click()
    await journey('Travel only')
    stage = width + ' travel-only Home'
    await homeShot('travel-only')
    assert.equal(await page.locator('.library-memory,.library-book').count(),0)
    assert.equal(await page.getByText('Atlantic weekend',{exact:true}).count(),0)
    await button('Personal Journal').click()
    await dialog.getByRole('button',{name:'All Memories',exact:true}).click()
    await dialog.getByText('Your next Memory starts here.').waitFor()
    assert.equal(await page.getByText('The first ferry').count(),0)
    await button('Close').click()
    stage = width + ' page two and unpublished draft'
    await page.evaluate(async () => {
      const store = globalThis.fixtureStore
      const make = (title,date) => ({
        id:globalThis.crypto.randomUUID(), title, story:'', note:'Hidden marker', date, linked:true, revision:0,
      })
      for (let i=0; i<26; i++) {
        const item = make(i ? 'Synthetic day '+i : 'Early crossing',i ? '2026-01-02' : '2020-01-02')
        if (!i) item.extra = {journals:[],mood:null,tags:'',favourite:false,milestone:false,
          peopleRefs:[],manualCountry:null,location:{name:'Synthetic bay',latitude:35,longitude:20,mapboxPlaceId:'fixture'}}
        await store.save(item,globalThis.crypto.randomUUID())
      }
      for (let i=0; i<25; i++) {
        await store.putJournal({id:globalThis.crypto.randomUUID(),name:'Book '+i,description:'',icon:'',colour:'#006655',state:'active',revision:0})
      }
      await store.writeDraft(make('Unpublished marker','2026-01-02'),globalThis.crypto.randomUUID(),0)
    })
    await go('All Memories')
    await label('Search All Memories').fill('Early crossing')
    await page.locator('.discover .library-memory').filter({hasText:'Early crossing'}).waitFor()
    assert.equal(await page.locator('.discover .library-memory').count(),1)
    stage = width + ' places account isolation and Memory pin'
    await button('Map').click()
    await page.getByText('No saved places yet.').waitFor()
    assert.equal(await button('North pier').count(),0)
    await label('Choose a Memory location').selectOption({index:1})
    await page.evaluate(()=>{ delete globalThis.lateMarker })
    await label('Place name').fill('Bay')
    await button('Save place').click()
    await button('Bay').waitFor()
    stage = width + ' delayed place delete with stale marker and successful retry'
    await page.waitForFunction(()=>!!globalThis.lateMarker)
    for (const reject of [true,false]) {
      await page.evaluate(() => {
        globalThis.beforeRemove = () => new Promise((resolve,reject) => {
          globalThis.finishRemove = failed => {
            delete globalThis.finishRemove
            delete globalThis.beforeRemove
            if (failed) reject(new Error('Synthetic place failure'))
            else resolve()
          }
        })
      })
      page.once('dialog',prompt=>prompt.accept())
      await button('Remove Bay').click()
      await page.waitForFunction(()=>!!globalThis.finishRemove)
      assert.ok(await button('Use current location').isDisabled())
      await page.evaluate(()=>globalThis.lateMarker())
      assert.equal(await label('Place name').count(),0)
      await page.evaluate(failed=>globalThis.finishRemove(failed),reject)
      if (reject) {
        await page.locator('.my-places [role="alert"]').waitFor()
        assert.ok(await button('Remove Bay').isEnabled())
      } else {
        await page.getByText('No saved places yet.').waitFor()
        assert.ok(await button('Use current location').isEnabled())
        assert.equal(await button('Bay').count(),0)
      }
    }
    await button('Timeline').click()
    await global.locator('summary').click()
    await label('Global search').fill('Early crossing')
    await global.getByText('Early crossing',{exact:true}).waitFor()
    await label('Global search').fill('marker')
    await global.getByText('No matches.').waitFor()
    stage = width + ' second page of Journals and associated Memories'
    await go('Journals')
    await label('Search Journals').fill('Early crossing')
    await button('Open Journal Personal Journal').waitFor()
    assert.equal(await page.locator('.library-book').count(),1)
    await label('Sort Journals').selectOption('Oldest first')
    await button('Reset').click()
    assert.equal(await page.locator('.library-book').count(),26)
    await context.close()
    stdout.write('Passed authenticated journal checks at ' + width + '\n')
  }
} catch (error) {
  stdout.write('::error::Browser check failed at ' + stage + ' ' + error.message.slice(0,550).replaceAll('\n',' ') + '\n')
  throw error
} finally {
  await browser.close()
  await server.close()
}
