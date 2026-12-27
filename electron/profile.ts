import { dialog, safeStorage, type BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import type { Post, Settings, Vanta } from '../shared/api'
import { isMedia } from './media'
import { gameDirectory, pathKey } from './paths'
import type { Store } from './store'

function boundedText(value: unknown, max: number, name: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\0')) {
    throw new Error(name + ' должно содержать от 1 до ' + max + ' символов.')
  }
  return value.trim()
}

function image(value: unknown) {
  if (!value) return undefined
  if (!isMedia(value)) throw new Error('Заново выберите изображение с компьютера.')
  return value
}

export class Profile {
  constructor(private store: Store, private win: BrowserWindow) {}

  async apiKey() {
    const encrypted = this.store.data.secret
    if (!encrypted || !this.store.state.online) return
    try {
      const { result } = await safeStorage.decryptStringAsync(Buffer.from(encrypted, 'base64'))
      if (this.store.state.online && encrypted === this.store.data.secret) return result
    } catch {
      throw new Error('Не удалось прочитать ключ VirusTotal. Обновите его в настройках.')
    }
  }

  async saveKey(value: string) {
    if (typeof value !== 'string' || (value.trim() && !/^[a-f0-9]{64}$/i.test(value.trim()))) {
      throw new Error('Ключ VirusTotal должен состоять из 64 шестнадцатеричных символов.')
    }
    const key = value.trim()
    if (key && !(await safeStorage.isAsyncEncryptionAvailable())) {
      throw new Error('Windows не может защитить ключ. Повторите попытку позже.')
    }
    this.store.data.secret = key ? (await safeStorage.encryptStringAsync(key)).toString('base64') : undefined
    this.store.state.settings.hasKey = !!key
    // Replace both snapshots so that the previous encrypted key is also removed.
    await this.store.backup()
  }

  save(patch: Parameters<Vanta['save']>[0]) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Проверьте настройки.')
    const clean: Partial<Settings> = {}
    for (const [key, value] of Object.entries(patch)) {
      switch (key) {
        case 'name':
          clean.name = boundedText(value, 32, 'Имя').replace(/[\r\n]/g, ' ')
          break
        case 'avatar':
          clean.avatar = image(value)
          break
        case 'offline':
        case 'gamepad':
          if (typeof value !== 'boolean') throw new Error('Неверное значение переключателя.')
          clean[key] = value
          break
        case 'leftZone':
        case 'rightZone':
          if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 0.5) {
            throw new Error('Мёртвая зона должна быть от 0 до 50 %.')
          }
          clean[key] = value
          break
        default:
          throw new Error('Неизвестная настройка.')
      }
    }
    Object.assign(this.store.state.settings, clean)
  }

  async pickFolder(kind: 'downloads' | 'scan') {
    if (kind !== 'downloads' && kind !== 'scan') throw new Error('Неизвестный тип папки.')
    const { filePaths, canceled } = await dialog.showOpenDialog(this.win, {
      title: kind === 'scan' ? 'Выберите папку с играми' : 'Папка для загрузки игр',
      properties: ['openDirectory', 'createDirectory', 'dontAddToRecent'],
    })
    if (canceled || !filePaths.length) return
    const folder = await gameDirectory(filePaths[0])
    const { settings } = this.store.state
    if (kind === 'downloads') settings.downloads = folder
    else if (!settings.folders.some(f => pathKey(f) === pathKey(folder))) settings.folders.push(folder)
  }

  removeFolder(value: string) {
    const { settings } = this.store.state
    settings.folders = settings.folders.filter(folder => folder !== value)
  }

  post(data: Parameters<Vanta['post']>[0]) {
    const { settings, posts } = this.store.state
    const kind = data?.kind
    if (kind !== 'Скриншоты' && kind !== 'Гайды' && kind !== 'Обсуждения') {
      throw new Error('Выберите категорию публикации.')
    }
    const img = image(data.image)
    if (kind === 'Скриншоты' && !img) throw new Error('Прикрепите скриншот.')
    const item: Post = {
      id: randomUUID(), author: settings.name, avatar: settings.avatar, kind,
      title: boundedText(data.title, 140, 'Название'), text: boundedText(data.text, 10_000, 'Сообщение'),
      image: img, createdAt: Date.now(), likes: 0, liked: false, comments: [],
    }
    posts.unshift(item)
  }

  private find(id: string) {
    const item = this.store.state.posts.find(post => post.id === id)
    if (!item) throw new Error('Публикация не найдена.')
    return item
  }

  like(id: string) {
    const post = this.find(id)
    post.liked = !post.liked
    post.likes = Math.max(0, post.likes + (post.liked ? 1 : -1))
  }

  comment(id: string, value: string) {
    const text = boundedText(value, 2000, 'Сообщение')
    this.find(id).comments.push({ author: this.store.state.settings.name, text })
  }
}
