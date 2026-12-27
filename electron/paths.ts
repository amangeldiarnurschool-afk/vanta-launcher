import { lstat, open, realpath } from 'node:fs/promises'
import path from 'node:path'

export const pathKey = (value: string) => path.resolve(value).toLowerCase()

export function inside(directory: string, candidate: string) {
  const relative = path.relative(directory, candidate)
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)
}

/** Prevent shell shortcuts, alternate data streams and UNC/device paths. */
export function localPath(value: string) {
  if (!path.isAbsolute(value) || value.includes('\0')) return false
  return process.platform !== 'win32' ||
    (/^[a-z]:[\\/]/i.test(value) && !value.slice(2).includes(':') && !/[\u0000-\u001f]/.test(value))
}

export async function gameDirectory(value: string) {
  if (!localPath(value)) throw new Error('Выберите локальную папку с играми.')
  const actual = await realpath(value)
  const system = process.env.SystemRoot
  if (!localPath(actual) || actual === path.parse(actual).root ||
      (system && inside(system, actual)) || !((await lstat(actual)).isDirectory())) {
    throw new Error('Выберите папку игр вне системного каталога и корня диска.')
  }
  return actual
}

/** Read only the DOS and PE headers. Renaming a document to .exe is not enough. */
export async function executable(value: string) {
  if (!localPath(value) || path.extname(value).toLowerCase() !== '.exe' ||
      !(await lstat(value)).isFile()) throw new Error('Укажите исполняемый файл .exe.')
  const actual = await realpath(value)
  if (!localPath(actual) || pathKey(actual) !== pathKey(value) ||
      (process.env.SystemRoot && inside(process.env.SystemRoot, actual))) {
    throw new Error('Системные файлы и ссылки не поддерживаются.')
  }
  const handle = await open(actual, 'r')
  try {
    const header = Buffer.alloc(64)
    if ((await handle.read(header, 0, 64, 0)).bytesRead === 64 && header.readUInt16LE(0) === 0x5a4d) {
      const offset = header.readUInt32LE(60)
      if (offset >= 64 && offset <= 16 * 1024 * 1024 &&
          (await handle.read(header, 0, 24, offset)).bytesRead === 24 &&
          header.readUInt32LE(0) === 0x4550 && (header.readUInt16LE(22) & 0x2002) === 2) {
        return actual
      }
    }
    throw new Error('Файл не является приложением Windows.')
  } finally {
    await handle.close()
  }
}
