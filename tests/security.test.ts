import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import AdmZip from 'adm-zip'
import { virusTotal } from '../electron/antivirus'
import { archivePath, unpackGame } from '../electron/archive'
import { releases } from '../electron/releases'
import { installGame, launchArgs, releaseIds, sha256, trustedAssetUrl } from '../electron/security'

async function scratch(t: TestContext) {
  // Windows CI may use an 8.3 alias for TEMP. Use the same canonical directory
  // as the installer before testing the extractor's strict path checks.
  const parent = await realpath(tmpdir())
  const root = await mkdtemp(join(parent, 'vanta-security-'))
  t.after(async () => {
    assert.equal(dirname(resolve(root)), parent)
    assert.equal(await realpath(root), root)
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
  })
  return root
}

test('All six releases have an exact length and a pinned publisher digest', () => {
  assert.deepEqual(releaseIds.toSorted(), ['0ad', 'mindustry', 'stk', 'veloren', 'wesnoth', 'xonotic'])
  for (const build of Object.values(releases)) {
    assert.match(build.entry, /\.exe$/)
    for (const asset of [build, build.extra]) {
      if (!asset) continue
      assert.equal(new URL(asset.url).protocol, 'https:')
      assert.match(asset.digest, /^(?:[0-9a-f]{64}|[0-9a-f]{128})$/)
      assert.ok(Number.isSafeInteger(asset.bytes) && asset.bytes > 0)
    }
  }
})

test('Redirects are restricted to the expected HTTPS release CDN', () => {
  const github = new URL(releases.veloren.url)
  const sourceforge = new URL(releases.wesnoth.url)
  assert.equal(trustedAssetUrl(new URL('https://release-assets.githubusercontent.com/file'), github), true)
  const mirror = new URL(sourceforge)
  mirror.hostname = 'master.dl.sourceforge.net'
  assert.equal(trustedAssetUrl(mirror, sourceforge), true)
  mirror.pathname = '/other.exe'
  assert.equal(trustedAssetUrl(mirror, sourceforge), false)
  for (const url of ['http://release-assets.githubusercontent.com/', 'https://release-assets.githubusercontent.com.example.org/',
    'https://user@release-assets.githubusercontent.com/', 'https://127.0.0.1/', 'https://release-assets.githubusercontent.com:444/']) {
    assert.equal(trustedAssetUrl(new URL(url), github), false)
  }
})

test('Rejects Windows devices, streams, dot paths, UNC and absolute ZIP names', () => {
  const root = resolve('games')
  for (const name of ['..', '../outside.exe', '/root.exe', 'C:/temp', 'C:\\temp', '\\\\host\\share', 'a//b',
    'folder/.', 'x.exe:other', 'NUL.txt', 'aux.', 'prn', 'COM1', 'LPT9.log', 'folder /name', 'name.']) {
    assert.throws(() => archivePath(root, name), name)
  }
  assert.equal(archivePath(root, 'assets/Шрифт 01.png'), join(root, 'assets', 'Шрифт 01.png'))
})

test('Extracts small and streamed records, checks CRC and never overwrites the destination', async t => {
  const root = await scratch(t)
  const packed = join(root, 'game.zip')
  const base = join(root, 'game')
  const zip = new AdmZip()
  const large = randomBytes(1200000)
  zip.addFile('folder/asset.dat', large)
  zip.addFile('folder/sample.exe', Buffer.from('abc'))
  zip.addFile('blank.txt', Buffer.alloc(0))
  const bytes = zip.toBuffer()
  await writeFile(packed, bytes)
  const signal = new AbortController().signal
  const exe = join(base, 'folder', 'sample.exe')
  assert.deepEqual(await unpackGame(packed, base, signal), [exe])
  assert.equal(await sha256(exe), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  assert.deepEqual(await readFile(join(base, 'folder', 'asset.dat')), large)
  await assert.rejects(unpackGame(packed, base, signal), { code: 'EEXIST' })
  bytes[bytes.indexOf(Buffer.from('PK\x01\x02')) + 16] ^= 1
  await writeFile(packed, bytes)
  await assert.rejects(unpackGame(packed, join(root, 'corrupt'), signal))
})

test('ZIP validation precedes file creation, including case collisions and expansion limits', async t => {
  const root = await scratch(t)
  const packed = join(root, 'game.zip')
  const base = join(root, 'game')
  const zip = new AdmZip()
  zip.addFile('game.exe', Buffer.from('first'))
  zip.addFile('GAME.exe', Buffer.from('second'))
  await writeFile(packed, zip.toBuffer())
  await assert.rejects(unpackGame(packed, base, new AbortController().signal))
  const huge = new AdmZip()
  huge.addFile('data', Buffer.alloc(1024 * 1024))
  await writeFile(packed, huge.toBuffer())
  await assert.rejects(unpackGame(packed, base, new AbortController().signal))
  await assert.rejects(unpackGame(packed, base, AbortSignal.abort()))
  assert.deepEqual(await readdir(root), ['game.zip'])
})

test('Truncated downloads, cancellation, unknown packages and invalid redirects leave no installation', async t => {
  const root = await scratch(t)
  const install = (id = 'stk', signal = new AbortController().signal) =>
    installGame(id, root, signal, received => assert.ok(received >= 0))
  const request = t.mock.method(globalThis, 'fetch', async () => new Response('truncated'))
  await assert.rejects(install('__proto__'))
  await assert.rejects(install('stk', AbortSignal.abort()))
  assert.equal(request.mock.callCount(), 0)
  await assert.rejects(install(), /Контрольная сумма/)
  request.mock.mockImplementation(async () => Response.redirect('https://example.com/other.zip'))
  await assert.rejects(install(), /Переадресация/)
  const controller = new AbortController()
  request.mock.mockImplementation(async () => new Response(new ReadableStream({
    start(stream) {
      stream.enqueue(new Uint8Array(4096))
      setTimeout(() => controller.abort(), 25)
    },
  })))
  await assert.rejects(install('stk', controller.signal), { name: 'AbortError' })
  assert.deepEqual(await readdir(root), [])
})

test('VirusTotal uses only a hash lookup, blocks flagged reports and handles unavailable reports', async t => {
  const hash = 'b'.repeat(64)
  const request = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://www.virustotal.com/api/v3/files/' + hash)
    assert.equal(init.method, 'GET')
    assert.equal(init.body, undefined)
    assert.equal(init.redirect, 'error')
    return Response.json({ data: { id: hash, attributes: { last_analysis_stats: { malicious: 0, suspicious: 1 } } } })
  })
  assert.equal((await virusTotal(hash, 'example')).status, 'threat')
  request.mock.mockImplementation(async () => new Response(null, { status: 429 }))
  assert.equal((await virusTotal(hash, 'example')).status, 'unknown')
  request.mock.mockImplementation(async () => Response.json({
    data: { id: hash, attributes: { last_analysis_stats: { malicious: 0, suspicious: 0, undetected: 50 } } },
  }))
  assert.equal((await virusTotal(hash, 'example')).status, 'clean')
  assert.equal((await virusTotal('invalid', 'example')).status, 'unknown')
  assert.equal(request.mock.callCount(), 3)
})

test('A replaced Mindustry jar cannot be passed to the Java runtime', async t => {
  const root = await scratch(t)
  await writeFile(join(root, 'Mindustry.jar'), 'replaced')
  const exe = join(root, 'game', releases.mindustry.entry)
  await assert.rejects(launchArgs('mindustry', exe), /Mindustry.jar/)
  await assert.rejects(launchArgs('mindustry', join(root, 'javaw.exe')))
  assert.deepEqual(await launchArgs('xonotic', join(root, 'xonotic.exe')), [])
})
