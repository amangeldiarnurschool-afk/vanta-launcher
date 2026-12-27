import { opendir } from 'node:fs/promises'
import path from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import { executable, gameDirectory, pathKey } from './paths'

const ignoredFolder = /^(?:[.$].*|windows|system32|syswow64|appdata|programdata|node_modules|system volume information|_?commonredist|redistributables?|_?redist|support|directx|dotnet|easyanticheat|__installer|crashreporter|prerequisites|steamworks shared)$/i
const ignoredExe = /(?:^unins|uninstall|unwise|setup|install(?:er)?(?:[._-]|$)|unitycrashhandler|crash(?:handler|report|pad)|dxsetup|vcredist|vc_redist|dotnet|redist|eac_launcher|easyanticheat|battlEye|anticheat|updater|patcher|diagnostic|bugreport|cefprocess|webhelper|^javaw?$|^jpackage$|^vanta$|^git$|dedicated(?:server)?$|server$|^squirrel$|^update$|^steamservice$)/i

export async function discover(roots: string[], found: (file: string) => void) {
  const seen = new Map<string, number>()
  const files = new Set<string>()
  const inaccessible: string[] = []

  async function visit(dir: string, depth: number) {
    const key = pathKey(dir)
    if ((seen.get(key) ?? Infinity) <= depth) return
    seen.set(key, depth)
    const folder = await opendir(dir)
    for await (const item of folder) {
      if (item.isSymbolicLink()) continue
      const full = path.join(dir, item.name)
      if (item.isDirectory() && depth < 3 && !ignoredFolder.test(item.name) &&
          !/^vanta-[\w-]+-[\w-]+$/i.test(item.name)) {
        // A locked subfolder should never prevent discovering its neighbours.
        await visit(full, depth + 1).catch(() => inaccessible.push(full))
      } else if (item.isFile() && /\.exe$/i.test(item.name) && !ignoredExe.test(item.name.slice(0, -4))) {
        const valid = await executable(full).catch(() => undefined)
        if (valid && !files.has(pathKey(valid))) {
          files.add(pathKey(valid))
          found(valid)
        }
      }
    }
  }

  for (const root of roots) {
    try {
      await visit(await gameDirectory(root), 0)
    } catch {
      inaccessible.push(root)
    }
  }
  return { files: files.size, skipped: inaccessible.length }
}

if (parentPort) {
  const channel = parentPort
  discover(workerData, file => channel.postMessage({ file }))
    .then(result => channel.postMessage(result))
    .catch(() => channel.postMessage({ error: 'Не удалось завершить поиск игр.' }))
}
