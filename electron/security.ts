import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, realpath, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, join, normalize, resolve, sep } from 'node:path'
import { Readable, Transform } from 'node:stream'
import type { ReadableStream as WebStream } from 'node:stream/web'
import { pipeline } from 'node:stream/promises'
import type { Scan } from '../shared/api'
import { scanFile, sha256 } from './antivirus'
import { unpackGame } from './archive'
import { executable, gameDirectory, inside, localPath, pathKey } from './paths'
import { releases, type Asset } from './releases'

export { scanFile, sha256 }
export const releaseIds = Object.keys(releases)
type Progress = (received: number, total: number, phase: 'download' | 'extract' | 'scan') => void
type Installation = { path: string; installer: boolean; scan: Scan; root: string; args: string[] }

export function trustedAssetUrl(url: URL, origin: URL) {
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false
  if (url.href === origin.href) return true
  if (origin.hostname === 'github.com') {
    return ['release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(url.hostname)
  }
  return origin.hostname === 'downloads.sourceforge.net' && url.pathname === origin.pathname &&
    (url.hostname === origin.hostname || /^[a-z0-9-]+\.dl\.sourceforge\.net$/i.test(url.hostname))
}

async function request(asset: Asset, signal: AbortSignal) {
  const origin = new URL(asset.url)
  let url = origin
  for (let step = 0; step <= 6; step++) {
    if (!trustedAssetUrl(url, origin)) throw new Error('Переадресация на непроверенный сервер заблокирована.')
    const response = await fetch(url, { redirect: 'manual', signal, headers: { 'accept-encoding': 'identity' } })
    const length = response.headers.get('content-length')
    if (response.status === 200 && response.body && (!length || Number(length) === asset.bytes)) {
      return response.body
    }
    await response.body?.cancel()
    const next = response.headers.get('location')
    if (!next || ![301, 302, 303, 307, 308].includes(response.status)) {
      throw new Error('Не удалось получить файл релиза. Ответ сервера — ' + response.status + '.')
    }
    url = new URL(next, url)
  }
  throw new Error('Слишком много перенаправлений при загрузке.')
}

async function download(asset: Asset, root: string, signal: AbortSignal, progress: (bytes: number) => void) {
  const target = join(root, asset.file)
  const incomplete = target + '.part'
  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), 60_000)
  const active = AbortSignal.any([signal, timeout.signal])
  try {
    const body = await request(asset, active)
    const hash = createHash(asset.digest.length === 128 ? 'sha512' : 'sha256')
    let received = 0
    const meter = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        timer.refresh()
        received += chunk.byteLength
        if (received > asset.bytes) return done(new Error('Размер файла превышает заявленный.'))
        hash.update(chunk)
        progress(received)
        done(null, chunk)
      },
    })
    const stream = Readable.fromWeb(body as WebStream<Uint8Array>)
    await pipeline(stream, meter, createWriteStream(incomplete, { flags: 'wx' }), { signal: active })
    if (received !== asset.bytes || hash.digest('hex') !== asset.digest) {
      throw new Error('Контрольная сумма файла не совпадает с опубликованной разработчиком.')
    }
    await rename(incomplete, target)
    return target
  } catch (error) {
    if (timeout.signal.aborted) throw new Error('Сервер не отвечает. Попробуйте ещё раз.')
    if (error instanceof TypeError) throw new Error('Ошибка соединения с сервером загрузки.')
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export async function launchArgs(id: string, path: string): Promise<string[]> {
  if (id !== 'mindustry' || basename(path).toLowerCase() !== 'javaw.exe') return []
  const release = releases.mindustry
  const suffix = sep + normalize(release.entry)
  if (!release.extra || !normalize(path).toLowerCase().endsWith(suffix.toLowerCase())) {
    throw new Error('Для Mindustry нужна версия Java из комплекта игры.')
  }
  const game = normalize(path).slice(0, -suffix.length)
  const jar = join(dirname(game), release.extra.file)
  if (pathKey(await realpath(jar)) !== pathKey(jar) || await sha256(jar) !== release.extra.digest) {
    throw new Error('Файл Mindustry.jar изменён. Установите игру заново.')
  }
  return ['-jar', jar]
}

async function markDownloaded(path: string) {
  if (process.platform !== 'win32') return
  try {
    await writeFile(path + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n')
  } catch (error) {
    // FAT and exFAT do not support NTFS alternate data streams.
    if (!['EINVAL', 'ENOENT', 'ENOTSUP'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
  }
}

export async function installGame(id: string, downloadsDir: string, signal: AbortSignal,
                                  onProgress: Progress, apiKey?: string): Promise<Installation> {
  signal.throwIfAborted()
  if (!releaseIds.includes(id)) throw new Error('Для этой игры нет прямой загрузки.')
  if (!localPath(downloadsDir)) throw new Error('Выберите локальную папку для скачивания.')
  await mkdir(downloadsDir, { recursive: true })
  const destination = await gameDirectory(downloadsDir)
  const root = await mkdtemp(join(destination, 'VANTA-' + id + '-'))
  const build = releases[id]
  const total = build.bytes + (build.extra?.bytes ?? 0)
  let last = 0
  function update(received: number) {
    const now = Date.now()
    if (now - last > 100 || received === total) {
      last = now
      onProgress(received, total, 'download')
    }
  }
  try {
    update(0)
    const packageFile = await download(build, root, signal, update)
    if (build.extra) await download(build.extra, root, signal, count => update(build.bytes + count))
    const installer = build.file.endsWith('.exe')
    const base = installer ? root : join(root, 'game')
    const path = resolve(base, build.entry)
    let binaries = [packageFile]
    if (!installer) {
      onProgress(total, total, 'extract')
      binaries = await unpackGame(packageFile, base, signal)
      await unlink(packageFile)
    }
    if (!binaries.includes(path) || !inside(root, path)) throw new Error('В сборке отсутствует файл запуска.')
    // Check the main binary first so VirusTotal prioritizes it under a free API quota.
    onProgress(total, total, 'scan')
    let scan: Scan | undefined
    for (const binary of [path, ...binaries.filter(name => name !== path)]) {
      signal.throwIfAborted()
      await executable(binary)
      await markDownloaded(binary)
      const result = await scanFile(binary, apiKey, signal)
      if (result.status === 'threat' || !result.hash) throw new Error(result.message || 'Проверка файла не пройдена.')
      if (binary === path) scan = result
    }
    if (!scan || (installer && scan.hash !== build.digest)) throw new Error('Файл установки изменён.')
    const args = await launchArgs(id, path)
    signal.throwIfAborted()
    return { path, installer, root, args, scan }
  } catch (error) {
    // Only a newly created, still-canonical child can be removed after a failed install.
    const actual = await realpath(root).catch(() => undefined)
    if (actual && pathKey(actual) === pathKey(root) && pathKey(dirname(actual)) === pathKey(destination)) {
      await rm(actual, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
    }
    throw error
  }
}
