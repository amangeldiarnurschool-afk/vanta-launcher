import { _electron as electron } from 'playwright'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'

const root=await mkdtemp(join(tmpdir(),'vanta-e2e-'))
const screenshots=resolve('.artifacts')
await mkdir(screenshots,{recursive:true})
const errors=[]
let app,page
async function start(){
  app=await electron.launch({args:['.'],env:{...process.env,VANTA_TEST_DIR:root},timeout:25000})
  page=await app.firstWindow()
  page.setDefaultTimeout(10000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error' && !m.text().includes('404'))errors.push(m.text().slice(0,250))})
  await page.locator('.store-title').waitFor()
  await page.waitForFunction(async()=>!(await window.vanta.getState()).syncing,null,{timeout:22000,polling:300})
  assert.equal(await page.evaluate(()=>typeof window.require),'undefined')
}
const button=name=>page.getByRole('button',{name,exact:true}).first()
const nav=async i=>{await page.locator('.v-nav button').nth(i).click();await page.waitForTimeout(460)}
const snapshot=async name=>page.screenshot({path:join(screenshots,name+'.png')})
const state=()=>page.evaluate(()=>window.vanta.getState())

try{
  await start()
  const initial=await state()
  console.log('Catalog',initial.catalog.length,'Online',initial.online)
  assert.equal(initial.library.length,0)
  assert.equal(initial.posts.length,12)
  assert.ok(initial.catalog.length>=6)
  await page.waitForTimeout(1200)
  await snapshot('store')
  const fps=await page.evaluate(()=>new Promise(resolve=>{
    let start,frames=0
    function sample(ts){
      start??=ts
      if(ts-start>1300)resolve((frames*1000/(ts-start)).toFixed(1))
      else{frames++;requestAnimationFrame(sample)}
    }
    requestAnimationFrame(sample)
  }))
  console.log('requestAnimationFrame sample, frames/s:',fps)
  await button('Кадр 2').hover()
  await page.locator('.store-shot img').waitFor()
  await button('Следующая игра').click()
  await page.locator('.hero-0ad').waitFor()
  await button('Предыдущая игра').click()
  await button('Системные требования').click()
  await page.getByRole('dialog').getByText('OpenGL 2.1').waitFor()
  await page.keyboard.press('Escape')
  await button('Гонки').click()
  await page.waitForTimeout(500)
  assert.ok(await button('SuperTuxKart').isVisible())
  assert.equal(await button('Mindustry').count(),0)
  await button('Все игры').click()
  await page.getByLabel('Сортировка').selectOption('3')
  await page.getByLabel('Поиск игр').fill('mindus')
  await button('Список').click()
  await page.waitForTimeout(600)
  assert.equal(await page.locator('.game-card').count(),1)
  await button('Добавить · Mindustry').click()
  await button('В библиотеке · Mindustry').click()
  await page.locator('.lib-shell').waitFor()
  await page.waitForTimeout(480)
  await snapshot('library')
  assert.equal((await state()).library[0].game.id,'mindustry')
  await button('Назад').click()
  await page.locator('.store-title').waitFor()
  await button('Вперёд').click()
  await page.locator('.lib-shell').waitFor()
  await nav(2)
  await button('Создать пост').click()
  await page.getByLabel('Заголовок').fill('Проверка локальной ленты')
  await page.getByLabel('Текст поста').fill('Текст для изолированного теста')
  await button('ОПУБЛИКОВАТЬ').click()
  await page.getByText('Проверка локальной ленты').first().waitFor()
  await page.waitForTimeout(550)
  await button('Поставить лайк').click()
  await button('Комментарии').click()
  await page.getByLabel('Комментарий',{exact:true}).first().fill('Тестовый комментарий')
  await button('Отправить комментарий').click()
  await page.getByText('Тестовый комментарий').first().waitFor()
  const post=(await state()).posts[0]
  assert.ok(post.liked)
  assert.equal(post.comments.length,1)
  await nav(3)
  await page.getByRole('slider',{name:'Левый стик'}).press('ArrowRight')
  await page.waitForTimeout(400)
  assert.equal((await state()).settings.leftZone,.13)
  await snapshot('controller')
  await nav(4)
  await page.getByLabel('Никнейм').fill('Vanta QA')
  await button('Сохранить').click()
  await button('Сеть').click()
  await page.getByRole('switch',{name:'Автономный режим'}).click()
  await page.getByText('OFFLINE',{exact:true}).waitFor()
  await nav(1)
  assert.ok(await button('УСТАНОВИТЬ').isDisabled())
  await app.close()
  app=undefined
  const saved=JSON.parse(await readFile(join(root,'library.json'),'utf8'))
  assert.equal(saved.settings.name,'Vanta QA')
  assert.equal(saved.posts.length,13)
  await start()
  const again=await state()
  assert.equal(again.online,false)
  assert.equal(again.settings.offline,true)
  assert.equal(again.library[0].game.title,'Mindustry')
  assert.equal(again.catalog.length,initial.catalog.length)
  assert.equal(again.posts[0].comments[0].text,'Тестовый комментарий')
  await snapshot('offline')
  assert.deepEqual(errors,[])
  console.log('Electron smoke OK: 5 sections, details, screenshots, filters, history, library, post, comment, profile, offline restart')
} catch (error) {
  if(page&&!page.isClosed())await snapshot('error').catch(e=>console.error(e.message))
  console.error(errors)
  throw error
} finally {
  await app?.close()
  await rm(root,{recursive:true,force:true,maxRetries:3})
}
