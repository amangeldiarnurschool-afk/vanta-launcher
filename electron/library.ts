import { app, dialog, shell, type BrowserWindow } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import type { Entry, Game } from '../shared/api'
import type { Store } from './store'
import type { Profile } from './profile'
import { executable, gameDirectory, inside, pathKey } from './paths'
import { installGame, launchArgs, releaseIds, scanFile, sha256 } from './security'

type Context = {
  win: BrowserWindow
  profile: Profile
  store: Store
  publish(): void
  notify(text: string): void
  signal(): AbortSignal
}

function localGame(file: string): Game {
  const base = path.parse(file)
  const title = /^(?:game|launcher|start|play|win64)$/i.test(base.name) ? path.basename(base.dir) : base.name
  return {
    id: 'local-' + randomUUID(),
    title: title.replace(/[_]+/g, ' ').replace(/-Win(?:32|64)-Shipping$/i, ''),
    description: 'Игра с этого компьютера.',
    source: 'local', genre: 'Локальная игра', tags: ['Windows'],
    date: '', developer: '', cover: '', banner: '', shots: [], requirements: [], popularity: 0,
  }
}

function target(entry: Entry) {
  const file = entry.exe ?? entry.installer
  if (!file) throw new Error('Установите игру или укажите файл .exe.')
  return file
}

export class Library {
  private readonly playing = new Map<string, ChildProcess>()
  private readonly locks = new Set<string>()
  private readonly checking = new Map<Entry, Promise<void>>()
  private scanQueue = Promise.resolve()
  private worker?: Worker
  private transfer?: AbortController
  private transferDone?: Promise<void>
  private closing = false

  constructor(private ctx: Context) {}
  private get db() { return this.ctx.store }
  private get state() { return this.db.state }

  entry(id: string) {
    const item = this.state.library.find(e => e.game.id === id)
    if (!item) throw new Error('Игра не найдена в библиотеке.')
    return item
  }

  private verifyIdle(id: string) {
    if (this.playing.has(id)) throw new Error('Сначала остановите игру.')
    if (this.locks.has(id) || this.state.transfer?.id === id) {
      throw new Error('Дождитесь окончания текущей операции.')
    }
  }

  add(id: string) {
    const game = this.state.catalog.find(g => g.id === id)
    if (!game) throw new Error('Игра не найдена в каталоге.')
    if (this.state.library.some(item => item.game.id === id)) return
    this.state.library.unshift({ game: { ...game }, seconds: 0, addedAt: Date.now() })
  }

  remove(id: string) {
    this.verifyIdle(id)
    const item = this.entry(id)
    const file = item.exe || item.installer
    if (file && !this.db.data.hidden.includes(pathKey(file))) this.db.data.hidden.push(pathKey(file))
    this.state.library.splice(this.state.library.indexOf(item), 1)
    delete this.db.data.managed[id]
  }

  async openFolder(id: string) {
    const file = target(this.entry(id))
    const folder = await gameDirectory(path.dirname(file))
    const error = await shell.openPath(folder)
    if (error) throw new Error('Не удалось открыть папку игры.')
  }

  private lookupFile(file: string) {
    const key = pathKey(file)
    return this.state.library.find(e => {
      const current = e.exe || e.installer
      return current && pathKey(current) === key
    })
  }

  private async icon(item: Entry) {
    const file = target(item)
    try {
      const image = await app.getFileIcon(file, { size: 'normal' })
      if (!image.isEmpty() && (item.exe || item.installer) === file) item.icon = image.toDataURL()
    } catch {
      // The library still supports an executable without an embedded icon.
      if ((item.exe || item.installer) === file) delete item.icon
    }
  }

  async locate(id?: string) {
    if (id !== undefined) this.verifyIdle(id)
    const { filePaths, canceled } = await dialog.showOpenDialog(this.ctx.win, {
      title: 'Укажите исполняемый файл игры', properties: ['openFile', 'dontAddToRecent'],
      filters: [{ name: 'Приложения Windows', extensions: ['exe'] }],
    })
    if (canceled || !filePaths.length) return
    const file = await executable(filePaths[0])
    if (id !== undefined) this.verifyIdle(id)
    const found = this.lookupFile(file)
    if (found) {
      if (found.installer) throw new Error('Укажите файл установленной игры, а не установщик.')
      throw new Error('Этот файл уже есть в библиотеке.')
    }
    const item = id === undefined ? undefined : this.entry(id)
    if (item && this.checking.has(item)) throw new Error('Дождитесь проверки файла.')
    this.db.data.hidden = this.db.data.hidden.filter(x => x !== pathKey(file))
    if (id !== undefined) delete this.db.data.managed[id]
    this.register(file, item)
  }

  private register(file: string, item?: Entry) {
    const entry = item ?? { game: localGame(file), seconds: 0, addedAt: Date.now() }
    entry.exe = file
    delete entry.installer
    delete entry.icon
    if (!item) this.state.library.unshift(entry)
    this.backgroundCheck(entry)
  }

  private backgroundCheck(entry: Entry) {
    void this.inspect(entry).catch(error => this.ctx.notify(error.message))
  }

  private async key() {
    return this.ctx.profile.apiKey().catch((error: Error) => {
      this.ctx.notify(error.message)
      return undefined
    })
  }

  /** Defender scans are serial to avoid competing for the same disk. */
  private inspect(entry: Entry): Promise<void> {
    const existing = this.checking.get(entry)
    if (existing) return existing
    const file = target(entry)
    const previousThreat = entry.scan?.status === 'threat' ? entry.scan : undefined
    entry.scan = { status: 'pending' }
    this.ctx.publish()
    const job = this.scanQueue.then(async () => {
      if (this.closing || !this.state.library.includes(entry)) return
      try {
        await executable(file)
        const icon = this.icon(entry)
        const key = await this.key()
        const network = this.state.online ? this.ctx.signal() : undefined
        const scan = await scanFile(file, key, network)
        entry.scan = previousThreat && scan.status !== 'clean' ? previousThreat : scan
        await icon
      } catch (error) {
        entry.scan = previousThreat ?? {
          status: 'unknown', checkedAt: Date.now(),
          message: error instanceof Error ? error.message : 'Не удалось проверить файл.',
        }
      }
      if (entry.scan.status === 'threat') {
        this.ctx.notify('Запуск «' + entry.game.title + '» заблокирован. ' + (entry.scan.message ?? 'Проверьте файл.'))
      }
      this.ctx.publish()
      await this.db.save()
    }).finally(() => this.checking.delete(entry))
    this.checking.set(entry, job)
    this.scanQueue = job.catch(() => undefined)
    return job
  }

  check(id: string) {
    return this.inspect(this.entry(id))
  }

  resumeChecks() {
    for (const item of this.state.library) {
      if ((item.exe || item.installer) && (!item.scan || item.scan.status === 'pending')) {
        this.backgroundCheck(item)
      }
    }
  }

  async discover(manual: boolean) {
    if (this.state.scanning) return
    const roots = this.state.settings.folders
    if (!roots.length) {
      if (manual) this.ctx.notify('Добавьте папку автопоиска в настройках.')
      return
    }
    this.state.scanning = true
    this.ctx.publish()
    try {
      const script = app.isPackaged
        ? path.join(process.resourcesPath, 'app.asar.unpacked', 'out', 'main', 'discovery.cjs')
        : path.join(__dirname, 'discovery.cjs')
      const worker = this.worker = new Worker(script, { workerData: roots })
      let added = 0
      let skipped = 0
      await new Promise<void>((resolve, reject) => {
        worker.on('message', (result: { file?: string; error?: string; skipped?: number }) => {
          if (result.error) reject(new Error(result.error))
          if (result.skipped) skipped = result.skipped
          const file = result.file
          if (!file || this.closing || !this.state.settings.folders.some(root => inside(root, file))) return
          if (this.db.data.hidden.includes(pathKey(file)) || this.lookupFile(file) ||
            Object.values(this.db.data.managed).some(root => inside(root, file))) return
          this.register(file)
          added++
        })
        worker.once('error', reject)
        worker.once('exit', code => {
          if (code && !this.closing) reject(new Error('Поиск игр прерван.'))
          else resolve()
        })
      })
      if (this.closing) return
      if (manual || added || skipped) {
        this.ctx.notify('Добавлено игр — ' + added + (skipped ? '. Недоступно папок — ' + skipped : ''))
      }
      if (added) await this.db.save()
    } finally {
      this.worker = undefined
      this.state.scanning = false
      this.ctx.publish()
    }
  }

  async install(id: string) {
    const item = this.entry(id)
    if (!this.state.online) throw new Error('Загрузка недоступна в автономном режиме.')
    if (this.transfer) throw new Error('Уже выполняется другая загрузка.')
    this.verifyIdle(id)
    if (item.game.source !== 'curated' || !releaseIds.includes(id)) throw new Error('Нет прямой сборки для этой игры.')
    if (item.exe || item.installer) throw new Error('Файл игры уже добавлен.')
    const controller = this.transfer = new AbortController()
    this.state.transfer = { id, title: item.game.title, received: 0, total: 0, phase: 'download' }
    this.ctx.publish()
    const task = this.download(item, controller)
    this.transferDone = task
    try {
      await task
    } catch (error) {
      if (!controller.signal.aborted) throw error
      this.ctx.notify('Загрузка отменена.')
    } finally {
      this.transfer = undefined
      this.transferDone = undefined
      delete this.state.transfer
      this.ctx.publish()
    }
  }

  private async download(item: Entry, controller: AbortController) {
    const { id, title } = item.game
    const downloads = this.state.settings.downloads
    await mkdir(downloads, { recursive: true })
    const folder = await gameDirectory(downloads)
    const key = await this.key()
    controller.signal.throwIfAborted()
    let lastProgress = 0
    const result = await installGame(id, folder, controller.signal, (received, total, phase) => {
      const now = Date.now()
      const old = this.state.transfer
      this.state.transfer = { id, title, received, total, phase }
      if (now - lastProgress > 220 || phase !== old?.phase) {
        this.ctx.publish()
        lastProgress = now
      }
    }, key)
    if (!inside(folder, result.root) || !inside(result.root, result.path)) {
      throw new Error('Путь установки выходит за пределы выбранной папки.')
    }
    const file = await executable(result.path)
    this.db.data.managed[id] = result.root
    if (result.installer) item.installer = file
    else item.exe = file
    item.scan = result.scan
    await this.icon(item)
    await this.db.save()
    this.ctx.notify(result.installer ? 'Установщик загружен. Запустите его из библиотеки.' : title + ' готова к запуску.')
  }

  cancel() {
    this.transfer?.abort()
  }

  private async consent(item: Entry, file: string) {
    const installer = !!item.installer
    const unknown = item.scan?.status !== 'clean'
    if (!installer && !unknown) return true
    const text = [
      unknown ? 'Полная проверка недоступна. Запускайте только доверенные файлы.' : '',
      installer ? 'После установки укажите .exe игры в библиотеке.' : '',
      file,
    ].filter(Boolean).join('\n\n')
    const choice = await dialog.showMessageBox(this.ctx.win, {
      type: unknown ? 'warning' : 'question',
      message: installer ? 'Открыть установщик «' + item.game.title + '»?' : 'Подтвердите запуск игры',
      detail: text, buttons: ['Отмена', 'Запустить'], defaultId: 0, cancelId: 0, noLink: true,
    })
    return choice.response === 1
  }

  async play(id: string) {
    const item = this.entry(id)
    this.verifyIdle(id)
    this.locks.add(id)
    try {
      const file = await executable(target(item))
      if (this.checking.has(item)) await this.checking.get(item)
      if (!item.scan?.hash || await sha256(file) !== item.scan.hash) await this.inspect(item)
      if (item.scan?.status === 'threat') throw new Error(item.scan.message || 'Запуск заблокирован.')
      if (!item.scan?.hash) throw new Error('Не удалось подтвердить целостность файла.')
      const hash = item.scan.hash
      const confirm = item.installer || item.scan.status !== 'clean'
      if (!await this.consent(item, file)) return
      if (confirm && (await sha256(await executable(file))) !== hash) {
        throw new Error('Файл изменён после проверки.')
      }
      if (this.closing || item.scan?.hash !== hash) throw new Error('Повторите проверку перед запуском.')
      if (item.installer) {
        const error = await shell.openPath(file)
        if (error) throw new Error('Не удалось открыть установщик.')
        return
      }
      const args = this.db.data.managed[id] ? await launchArgs(id, file) : []
      await this.start(item, file, args)
    } finally {
      this.locks.delete(id)
    }
  }

  private start(item: Entry, file: string, args: string[]) {
    const { id } = item.game
    return new Promise<void>((resolve, reject) => {
      const child = spawn(file, args, {
        cwd: path.dirname(file), shell: false, detached: true, stdio: 'ignore',
      })
      child.once('spawn', () => {
        item.lastPlayed = item.startedAt = Date.now()
        this.playing.set(id, child)
        child.unref()
        resolve()
      })
      child.on('error', (error: Error) => {
        if (this.playing.has(id)) this.ctx.notify(error.message)
        else reject(new Error('Не удалось запустить игру. ' + error.message))
      })
      child.once('exit', () => {
        if (this.playing.get(id) !== child) return
        this.playing.delete(id)
        if (item.startedAt) item.seconds += Math.max(0, Math.floor((Date.now() - item.startedAt) / 1000))
        delete item.startedAt
        this.ctx.publish()
        void this.db.save().catch(() => this.ctx.notify('Не удалось сохранить время игры.'))
      })
    })
  }

  stop(id: string) {
    const child = this.playing.get(id)
    if (!child?.kill()) throw new Error('Не удалось остановить процесс игры.')
  }

  async close() {
    this.closing = true
    this.cancel()
    await Promise.allSettled([this.worker?.terminate(), this.transferDone])
  }
}
