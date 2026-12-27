import {
  app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, screen, session, shell,
  type IpcMainEvent, type IpcMainInvokeEvent,
} from 'electron'
import path from 'node:path'
import type { Game, Vanta } from '../shared/api'
import { appURL, Media, webRoot, isMedia } from './media'
import { curated, details, syncCatalog } from './catalog'
import { warmCache } from './assets'
import { Library } from './library'
import { Profile } from './profile'
import { Store } from './store'

app.setName('VANTA')
app.setAppUserModelId('games.vanta.launcher')
const testDir = !app.isPackaged && process.env.VANTA_TEST_DIR
if (testDir) app.setPath('userData', path.resolve(testDir))
protocol.registerSchemesAsPrivileged([{
  scheme: 'vanta', privileges: { standard: true, secure: true, supportFetchAPI: true },
}])

function createWindow() {
  const area = screen.getPrimaryDisplay().workAreaSize
  const win = new BrowserWindow({
    title: 'VANTA', icon: path.join(webRoot, 'art', 'icon.png'), show: false,
    frame: false, backgroundColor: '#0a0a0d',
    width: Math.min(1440, area.width), height: Math.min(910, area.height),
    minWidth: Math.min(1060, area.width), minHeight: Math.min(660, area.height),
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true,
      allowRunningInsecureContent: false, webviewTag: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })
  Menu.setApplicationMenu(null)
  session.defaultSession.setPermissionRequestHandler((contents, permission, done) => {
    done(contents === win.webContents && String(permission) === 'gamepad')
  })
  session.defaultSession.setPermissionCheckHandler((contents, permission) =>
    contents === win.webContents && String(permission) === 'gamepad')
  session.defaultSession.on('will-download', event => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  win.webContents.on('will-attach-webview', event => event.preventDefault())
  win.once('ready-to-show', () => win.show())
  app.on('second-instance', () => {
    if (win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })
  return win
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Не удалось выполнить операцию.'
}

type Methods = Omit<Vanta, 'subscribe' | 'onMessage' | 'window'>

async function start() {
  const root = app.getPath('userData')
  const store = new Store(root, path.join(testDir || app.getPath('downloads'), 'VANTA'), curated)
  await store.load()
  const state = store.state
  const win = createWindow()
  const profile = new Profile(store, win)
  const media = new Media(root)
  let closing = false
  let connection = new AbortController()
  let pending: NodeJS.Timeout | undefined

  const send = (channel: string, payload: unknown) => {
    if (!closing && !win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('vanta:' + channel, payload)
    }
  }
  const notify = (text: string) => send('message', text)
  const publish = () => {
    if (pending) clearTimeout(pending)
    pending = undefined
    send('state', state)
  }
  // Coalesce bursts of worker notifications, e.g. a folder with dozens of games.
  const schedule = () => {
    pending ??= setTimeout(publish, 65)
  }
  const save = async () => {
    publish()
    await store.save()
  }
  const signal = () => connection.signal
  const library = new Library({ win, profile, store, publish: schedule, notify, signal })
  media.register(() => state.online, signal)

  async function refresh() {
    if (!state.online || state.syncing || closing) return
    const current = connection
    state.syncing = true
    schedule()
    try {
      const items = await syncCatalog(state.catalog, current.signal)
      if (current.signal.aborted || closing) return
      store.replaceCatalog(items)
      await store.save()
      if (!current.signal.aborted) warmCache(items, current.signal)
    } catch {
      if (!current.signal.aborted) notify('Не удалось обновить каталог. Доступны сохранённые игры.')
    } finally {
      if (connection === current) {
        state.syncing = false
        schedule()
      }
    }
  }

  function network() {
    const online = !state.settings.offline && net.isOnline()
    if (online === state.online || closing) return
    state.online = online
    if (online) {
      connection = new AbortController()
      void refresh()
    } else {
      connection.abort()
      state.syncing = false
      library.cancel()
    }
    schedule()
  }

  function game(id: string) {
    const found = state.catalog.find(g => g.id === id) ?? state.library.find(x => x.game.id === id)?.game
    if (!found) throw new Error('Игра не найдена.')
    return found
  }

  const loading = new Map<string, Promise<Game>>()
  async function fetchGame(id: string) {
    const original = game(id)
    if (!state.online || original.source !== 'api') return original
    const current = signal()
    let result: Game
    try {
      result = await details(original, current)
    } catch {
      return original
    }
    if (result.id !== id || current.aborted || closing || result === original) return original
    const index = state.catalog.findIndex(g => g.id === id)
    if (index >= 0) state.catalog[index] = result
    const entry = state.library.find(g => g.game.id === id)
    if (entry) {
      const { cover, banner } = entry.game
      entry.game = { ...result }
      if (isMedia(cover)) entry.game.cover = cover
      if (isMedia(banner)) entry.game.banner = banner
    }
    await save()
    return result
  }

  async function openSite(id: string) {
    if (!state.online) throw new Error('Сайт недоступен в автономном режиме.')
    const item = game(id)
    const site = item.source === 'curated' ? curated.find(g => g.id === id)?.site : item.site
    if (!site) throw new Error('Страница игры недоступна.')
    const url = new URL(site)
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        (item.source !== 'curated' && !['www.freetogame.com', 'freetogame.com'].includes(url.hostname))) {
      throw new Error('Открытие этого адреса запрещено.')
    }
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', message: 'Открыть страницу игры в браузере?',
      detail: url.href, buttons: ['Открыть', 'Отмена'], defaultId: 1, cancelId: 1, noLink: true,
    })
    if (response === 0 && state.online) await shell.openExternal(url.href)
  }

  const commands: Methods = {
    getState: async () => state,
    details(id) {
      const active = loading.get(id)
      if (active) return active
      const result = fetchGame(id).finally(() => loading.delete(id))
      loading.set(id, result)
      return result
    },
    async add(id) { library.add(id); await save() },
    async remove(id) { library.remove(id); await save() },
    install: id => library.install(id),
    async cancel() { library.cancel() },
    async play(id) { await library.play(id); await save() },
    async stop(id) { library.stop(id) },
    async locate(id) { await library.locate(id); await save() },
    openFolder: id => library.openFolder(id),
    openSite,
    scanDisk: () => library.discover(true),
    check: id => library.check(id),
    pickImage: () => media.pick(win),
    async changeArt(id, kind) {
      if (kind !== 'cover' && kind !== 'banner') throw new Error('Неизвестный тип изображения.')
      const image = await media.pick(win)
      if (!image) return
      library.entry(id).game[kind] = image
      await save()
    },
    async pickFolder(kind) { await profile.pickFolder(kind); await save() },
    async removeFolder(folder) { profile.removeFolder(folder); await save() },
    async save(patch) { profile.save(patch); network(); await save() },
    async saveKey(key) { await profile.saveKey(key); publish() },
    async post(data) { profile.post(data); await save() },
    async like(id) { profile.like(id); await save() },
    async comment(id, text) { profile.comment(id, text); await save() },
    refresh,
  }

  function trusted(event: IpcMainInvokeEvent | IpcMainEvent) {
    return !closing && !win.isDestroyed() && event.sender === win.webContents &&
      event.senderFrame === win.webContents.mainFrame && event.senderFrame.url.split('#')[0] === appURL
  }
  for (const [name, handler] of Object.entries(commands)) {
    ipcMain.handle('vanta:' + name, (event, ...args) => {
      if (!trusted(event)) throw new Error('Недопустимый источник запроса.')
      return Reflect.apply(handler, undefined, args)
    })
  }
  ipcMain.on('vanta:network', event => { if (trusted(event)) network() })
  ipcMain.on('vanta:window', (event, action) => {
    if (!trusted(event)) return
    if (action === 'minimize') win.minimize()
    if (action === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize()
    if (action === 'close') win.close()
  })

  const connectivity = setInterval(network, 8000)
  const periodic = setInterval(() => {
    if (state.library.some(g => g.startedAt)) void store.save().catch(error => notify(errorText(error)))
  }, 30_000)

  const shutdown = async () => {
    if (closing) return
    closing = true
    clearInterval(connectivity)
    clearInterval(periodic)
    clearTimeout(pending)
    connection.abort()
    try {
      await library.close()
      await store.backup()
    } catch (error) {
      dialog.showErrorBox('VANTA — ошибка сохранения', errorText(error))
    } finally {
      app.quit()
    }
  }

  win.on('close', event => {
    if (closing) return
    event.preventDefault()
    win.hide()
    void shutdown()
  })
  app.on('before-quit', event => {
    if (closing) return
    event.preventDefault()
    void shutdown()
  })
  network()
  await win.loadURL(appURL)
  if (store.recovered) notify('Библиотека восстановлена. Повреждённый файл сохранён отдельно.')
  library.resumeChecks()
  void library.discover(false).catch(error => notify(errorText(error)))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox('VANTA — не удалось открыть окно', errorText(error))
    app.quit()
  })
}
