import AdmZip from 'adm-zip'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, open, realpath, writeFile, type FileHandle } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { PassThrough, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { crc32, createInflateRaw, inflateRaw } from 'node:zlib'
import { inside, pathKey } from './paths'

const inflate = promisify(inflateRaw)
const MiB = 1024 * 1024
const corrupt = () => new Error('Повреждённый или неподдерживаемый ZIP-архив.')

async function readAt(file: FileHandle, position: number, length: number) {
  const bytes = Buffer.alloc(length)
  if (position < 0 || (await file.read(bytes, 0, length, position)).bytesRead !== length) throw corrupt()
  return bytes
}

// All pinned builds are single-volume ZIP32. Let adm-zip decode the directory,
// but stream the compressed file ranges instead of loading a 1.2 GB ZIP into RAM.
async function directory(file: FileHandle) {
  const { size } = await file.stat()
  const tail = await readAt(file, Math.max(0, size - 65557), Math.min(size, 65557))
  const position = tail.lastIndexOf(Buffer.from('PK\x05\x06'))
  if (position < 0 || position + 22 > tail.length) throw corrupt()
  const end = tail.subarray(position)
  const count = end.readUInt16LE(10)
  const length = end.readUInt32LE(12)
  const offset = end.readUInt32LE(16)
  if (end.readUInt32LE(4) !== 0 || !count || count > 30000 || end.readUInt16LE(8) !== count ||
      length > 8 * MiB || offset + length + end.length !== size ||
      end.readUInt16LE(20) !== end.length - 22) throw corrupt()
  const index = await readAt(file, offset, length)
  // Only the directory moved. Entry offsets still point at data in the source file.
  end.writeUInt32LE(0, 16)
  const entries = new AdmZip(Buffer.concat([index, end])).getEntries()
  if (entries.length !== count) throw corrupt()
  return { entries, offset }
}

export function archivePath(root: string, name: string) {
  const parts = name.replace(/\/$/, '').split('/')
  if (parts.length > 40 || parts.some(part => !part || part.length > 255 ||
      /[<>:"\\|?*\x00-\x1f]|[. ]$/.test(part) ||
      /^(?:aux|con|prn|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³])(?:\.|$)/i.test(part))) {
    throw new Error('Недопустимое имя файла в архиве.')
  }
  const output = join(root, ...parts)
  if (!inside(root, output)) throw corrupt()
  return output
}

async function unpackEntry(file: FileHandle, archive: string, entry: AdmZip.IZipEntry,
                            boundary: number, output: string, signal: AbortSignal) {
  const { method, offset, size, compressedSize, crc } = entry.header
  const local = await readAt(file, offset, 30)
  if (local.readUInt32LE(0) !== 0x04034b50 || local.readUInt16LE(8) !== method ||
      local.readUInt16LE(6) & 1 || local.readUInt16LE(26) !== entry.rawEntryName.length) throw corrupt()
  const name = await readAt(file, offset + 30, entry.rawEntryName.length)
  if (!name.equals(entry.rawEntryName)) throw corrupt()
  const start = offset + 30 + name.length + local.readUInt16LE(28)
  if (start + compressedSize > boundary) throw corrupt()
  if (Math.max(size, compressedSize) <= MiB) {
    const packed = await readAt(file, start, compressedSize)
    const bytes = method === 8 ? await inflate(packed, { maxOutputLength: Math.max(size, 1) }) : packed
    if (bytes.length !== size || crc32(bytes) !== crc) throw corrupt()
    await writeFile(output, bytes, { flag: 'wx', signal })
    return
  }
  let written = 0
  let checksum = 0
  const verify = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      written += chunk.byteLength
      if (written > size) return done(corrupt())
      checksum = crc32(chunk, checksum)
      done(null, chunk)
    },
  })
  await pipeline(
    createReadStream(archive, { start, end: start + compressedSize - 1 }),
    method === 8 ? createInflateRaw() : new PassThrough(),
    verify,
    createWriteStream(output, { flags: 'wx' }),
    { signal },
  )
  if (written !== size || checksum !== crc) throw corrupt()
}

/** Extract only into a fresh child directory of a verified game installation. */
export async function unpackGame(archive: string, root: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const file = await open(archive, 'r')
  const executables: string[] = []
  try {
    const { entries, offset } = await directory(file)
    const paths = new Set<string>()
    let total = 0
    const plan = entries.map(entry => {
      const output = archivePath(root, entry.entryName)
      const key = pathKey(output)
      const { flags, method, size, compressedSize } = entry.header
      total += size
      if (paths.has(key) || flags & 1 || ![0, 8].includes(method) ||
          size > 1024 * MiB || total > 4096 * MiB ||
          size > 256 * compressedSize || (method === 0 && compressedSize !== size)) throw corrupt()
      paths.add(key)
      return { entry, output }
    })
    await mkdir(root)
    const created = new Set([root])
    for (const { entry, output } of plan) {
      signal.throwIfAborted()
      // The multi-platform Xonotic archive also contains Unix symlinks. Never create links.
      if ((entry.attr >>> 28) === 10 || entry.entryName.includes('.app/')) continue
      let parent = root
      const folder = entry.isDirectory ? output : dirname(output)
      for (const part of folder.slice(root.length + 1).split(/[\\/]/).filter(Boolean)) {
        parent = join(parent, part)
        if (!created.has(parent)) {
          await mkdir(parent)
          created.add(parent)
        }
      }
      if (pathKey(await realpath(parent)) !== pathKey(parent)) throw corrupt()
      if (entry.isDirectory) continue
      await unpackEntry(file, archive, entry, offset, output, signal)
      if (/\.exe$/i.test(output)) executables.push(output)
    }
    return executables
  } finally {
    await file.close()
  }
}
