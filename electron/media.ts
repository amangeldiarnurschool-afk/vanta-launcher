import { dialog, nativeImage, protocol, type BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { cacheResponse } from './assets'
import { inside, localPath } from './paths'

export const webRoot = path.join(__dirname, '..', 'web')
export const appURL = 'vanta://app/index.html'
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.webp': 'image/webp',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.avif': 'image/avif', '.ico': 'image/x-icon',
}
const policy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:", "img-src 'self' vanta: data:", "object-src 'none'",
  "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'",
].join('; ')

export const isMedia = (value: unknown): value is string =>
  typeof value === 'string' && /^vanta:\/\/media\/[a-f0-9-]{36}\.png$/.test(value)

export class Media {
  readonly folder: string
  constructor(root: string) {
    this.folder = path.join(root, 'media')
  }

  register(online: () => boolean, signal: () => AbortSignal) {
    const missing = () => new Response(null, { status: 404 })
    protocol.handle('vanta', async request => {
      try {
        const url = new URL(request.url)
        if (request.method !== 'GET' || url.username || url.password || url.port) return missing()
        if (url.host === 'cache') return await cacheResponse(url, !online(), signal())
        const asset = decodeURIComponent(url.pathname.slice(1))
        if (!asset || !/^[\w./-]+$/.test(asset) || asset.split('/').some(v => !v || v.startsWith('.'))) {
          return missing()
        }
        const folder = url.host === 'app' ? webRoot : isMedia(url.href) ? this.folder : null
        const type = types[path.extname(asset).toLowerCase()]
        if (!type || !folder || (asset.endsWith('.html') && url.href !== appURL)) return missing()
        const full = path.resolve(folder, asset)
        if (!inside(folder, full)) return missing()
        return new Response(new Uint8Array(await readFile(full)), { headers: {
          'Content-Type': type, 'Content-Security-Policy': policy,
          'X-Content-Type-Options': 'nosniff',
        } })
      } catch {
        return missing()
      }
    })
  }

  async pick(win: BrowserWindow): Promise<string | undefined> {
    const { filePaths, canceled } = await dialog.showOpenDialog(win, {
      title: 'Выберите изображение', properties: ['openFile', 'dontAddToRecent'],
      filters: [{ name: 'Изображения', extensions: ['png', 'jpg', 'jpeg'] }],
    })
    if (canceled || !filePaths.length) return
    if (!localPath(filePaths[0])) throw new Error('Выберите локальное изображение.')
    const file = await open(filePaths[0], 'r')
    let raw: Buffer
    try {
      const info = await file.stat()
      if (!info.isFile() || info.size > 20 * 1024 * 1024) throw new Error('Файл должен быть меньше 20 МБ.')
      raw = await file.readFile()
    } finally {
      await file.close()
    }
    if (!withinPixelLimit(raw)) throw new Error('Выберите PNG или JPEG до 40 мегапикселей.')
    const image = nativeImage.createFromBuffer(raw)
    if (image.isEmpty()) throw new Error('Не удалось прочитать изображение.')
    const { width, height } = image.getSize()
    const longest = Math.max(width, height)
    const result = longest <= 2560 ? image : image.resize({
      width: Math.max(1, Math.round(width * 2560 / longest)),
      height: Math.max(1, Math.round(height * 2560 / longest)),
      quality: 'best',
    })
    await mkdir(this.folder, { recursive: true })
    const name = randomUUID() + '.png'
    await writeFile(path.join(this.folder, name), result.toPNG(), { flag: 'wx' })
    return 'vanta://media/' + name
  }
}

function withinPixelLimit(buffer: Buffer) {
  const valid = (w: number, h: number) => w > 0 && h > 0 && w * h <= 40_000_000
  if (buffer.length < 24) return false
  if (buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
    return valid(buffer.readUInt32BE(16), buffer.readUInt32BE(20))
  }
  if (buffer.readUInt16BE(0) !== 0xffd8) return false
  let at = 2
  while (at + 9 < buffer.length && buffer[at] === 0xff) {
    const marker = buffer[at + 1]
    if (marker === 0xff) {
      at++
      continue
    }
    if (marker >= 0xc0 && marker <= 0xc3) {
      return valid(buffer.readUInt16BE(at + 7), buffer.readUInt16BE(at + 5))
    }
    const size = buffer.readUInt16BE(at + 2)
    if (size < 2) break
    at += size + 2
  }
  return false
}
