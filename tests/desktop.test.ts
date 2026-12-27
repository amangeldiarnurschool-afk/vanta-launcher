import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import type { BrowserWindow } from 'electron'
import { discover } from '../electron/discovery'
import { executable, inside, localPath } from '../electron/paths'
import { Store } from '../electron/store'
import { Profile } from '../electron/profile'
import { Library } from '../electron/library'
import type { Game } from '../shared/api'

async function scratch(t: TestContext) {
  const parent = await realpath(tmpdir())
  const root = await mkdtemp(join(parent, 'vanta-desktop-'))
  t.after(async () => {
    assert.equal(dirname(root), parent)
    assert.equal(await realpath(root), root)
    assert.match(basename(root), /^vanta-desktop-[a-z0-9]+$/i)
    await rm(root, { recursive: true, force: true })
  })
  return root
}

// Header fragments only, no machine code or runnable test executables.
function peHeader(flags = 2) {
  const bytes = Buffer.alloc(88)
  bytes.write('MZ')
  bytes.writeUInt32LE(64, 60)
  bytes.write('PE', 64)
  bytes.writeUInt16LE(flags, 86)
  return bytes
}

const game: Game = {
  id: 'xonotic', title: 'Xonotic', source: 'curated', genre: 'Шутеры',
  tags: ['Windows'], date: '2023-01-01', description: 'Тест каталога',
  developer: 'Team', cover: '/art/test.webp', banner: '/art/banner.webp',
  popularity: 42, shots: [], requirements: [],
}

const noWindow = new Proxy({} as BrowserWindow, {
  get() { throw new Error('Тест не должен открывать окно Electron.') },
})

test('Поиск распознаёт PE, пропускает сервисные файлы, дубликаты и четвёртый уровень', async t => {
  const root = await scratch(t)
  const nested = join(root, 'Мои игры', 'bin', 'x64')
  const ignored = join(root, 'VANTA-stk-aBc123')
  await mkdir(join(nested, 'tools'), { recursive: true })
  await mkdir(ignored)
  for (const name of ['A.exe', 'unins000.exe', 'UnityCrashHandler64.exe', 'dxsetup.exe', 'abc.dll']) {
    await writeFile(join(root, name), peHeader())
  }
  await writeFile(join(nested, 'Игра.EXE'), peHeader())
  await writeFile(join(nested, 'tools', 'tool.exe'), peHeader())
  await writeFile(join(ignored, 'helper.exe'), peHeader())
  await writeFile(join(root, 'renamed.exe'), 'Игрой не является')
  await writeFile(join(root, 'library.exe'), peHeader(0x2002))
  const found: string[] = []
  const result = await discover([root, root, join(root, 'missing')], file => found.push(basename(file)))
  assert.deepEqual(found.sort(), ['A.exe', 'Игра.EXE'])
  assert.deepEqual(result, { files: 2, skipped: 1 })
  await assert.rejects(executable(join(root, 'library.exe')))
  await assert.rejects(executable(join(root, 'abc.dll')))
  assert.equal(inside(root, root + '-other'), false)
  assert.equal(inside(root, nested), true)
  if (process.platform === 'win32') {
    assert.equal(localPath('\\\\server\\games\\test.exe'), false)
    assert.equal(localPath('C:\\Games\\icon.png:hidden.exe'), false)
  }
})

test('Хранилище восстанавливает повреждённый JSON, обновляет встроенные игры и сохраняет пользовательский фон', async t => {
  const root = await scratch(t)
  const store = new Store(root, root, [game])
  await store.load()
  assert.equal(store.state.posts.length, 12)
  const custom = 'vanta://media/12345678-1234-1234-1234-123456789abc.png'
  store.state.library.push({
    game: { ...game, banner: custom }, seconds: 17, startedAt: Date.now() - 4000, addedAt: Date.now(),
  })
  store.replaceCatalog([game, { ...game, id: 'api-1', source: 'api' }])
  store.data.secret = 'encrypted-test-value'
  const writes = Array.from({ length: 35 }, (_, n) => {
    store.state.settings.name = 'Игрок ' + n
    return store.save()
  })
  await Promise.all(writes)
  assert.equal(JSON.parse(await readFile(join(root, 'library.json'), 'utf8')).settings.name, 'Игрок 34')
  await store.backup()
  await writeFile(join(root, 'library.json'), '{')
  const updated = new Store(root, root, [{ ...game, title: 'Новое название' }])
  await updated.load()
  assert.equal(updated.recovered, true)
  assert.ok((await readdir(root)).some(x => x.startsWith('library.json.corrupt-')))
  assert.equal(updated.state.settings.name, 'Игрок 34')
  assert.equal(updated.state.settings.hasKey, true)
  assert.equal(JSON.stringify(updated.state).includes('encrypted-test-value'), false)
  assert.equal(updated.state.catalog.length, 2)
  assert.equal(updated.state.library[0].game.title, 'Новое название')
  assert.equal(updated.state.library[0].game.banner, custom)
  assert.equal(updated.state.library[0].startedAt, undefined)
  assert.ok(updated.state.library[0].seconds >= 21)
})

test('Офлайн запрещает установку, добавление в библиотеку идемпотентно, удаление оставляет файлы', async t => {
  const root = await scratch(t)
  const store = new Store(root, root, [game])
  await store.load()
  const profile = new Profile(store, noWindow)
  const library = new Library({
    win: noWindow, store, profile,
    notify: assert.fail, publish: assert.fail,
    signal: () => AbortSignal.abort(),
  })
  library.add(game.id)
  library.add(game.id)
  assert.equal(store.state.library.length, 1)
  assert.throws(() => library.add('missing'))
  await assert.rejects(library.install(game.id), /автономном режиме/)
  assert.equal(store.state.transfer, undefined)
  const file = join(root, 'game.exe')
  await writeFile(file, peHeader())
  library.entry(game.id).exe = file
  library.remove(game.id)
  assert.deepEqual(await readFile(file), peHeader())
  assert.equal(store.data.hidden.length, 1)
  assert.equal(store.state.library.length, 0)
})

test('Профиль, посты и комментарии работают локально и отклоняют неподдерживаемые поля', async t => {
  const root = await scratch(t)
  const store = new Store(root, root, [game])
  await store.load()
  const profile = new Profile(store, noWindow)
  assert.throws(() => profile.save({ name: '   ' }))
  assert.throws(() => profile.save({ avatar: 'file:///C:/example.png' }))
  assert.throws(() => profile.save({ leftZone: Number.NaN }))
  assert.throws(() => profile.save({ rightZone: 0.75 }))
  assert.throws(() => profile.save(JSON.parse('{"name":"X","folders":["C:/"]}')))
  assert.notEqual(store.state.settings.name, 'X')
  await assert.rejects(profile.saveKey('short'))
  profile.save({ name: '  Север  ', offline: true, leftZone: 0, rightZone: 0.5 })
  const item = { kind: 'Обсуждения' as const, title: 'Вопрос', text: 'Какая карта любимая?' }
  assert.throws(() => profile.post({ ...item, kind: 'Скриншоты' }))
  profile.post(item)
  const added = store.state.posts[0]
  profile.like(added.id)
  assert.equal(added.likes, 1)
  profile.like(added.id)
  assert.equal(added.likes, 0)
  assert.throws(() => profile.comment(added.id, ''))
  profile.comment(added.id, 'Аэродром')
  await store.save()
  const again = new Store(root, root, [game])
  await again.load()
  assert.equal(again.state.posts[0].author, 'Север')
  assert.deepEqual(again.state.posts[0].comments, [{ author: 'Север', text: 'Аэродром' }])
  assert.equal(again.state.settings.offline, true)
})
