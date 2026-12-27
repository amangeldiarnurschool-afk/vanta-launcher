import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, readdir, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Scan } from '../shared/api'
import { localPath, pathKey } from './paths'

const run = promisify(execFile)
type Result = Pick<Scan, 'status' | 'message'>

export async function sha256(path: string, signal?: AbortSignal) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path, { signal })) hash.update(chunk)
  return hash.digest('hex')
}

async function findDefender() {
  if (process.platform !== 'win32') return
  const platform = join(process.env.ProgramData ?? 'C:\\ProgramData', 'Microsoft', 'Windows Defender', 'Platform')
  const versions = (await readdir(platform).catch(() => [] as string[]))
    .filter(name => /^\d+(\.\d+)+(-\d+)?$/.test(name))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
  const folders = versions.map(name => join(platform, name))
  folders.push(join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Windows Defender'))
  for (const folder of folders) {
    const command = join(folder, 'MpCmdRun.exe')
    const actual = await realpath(command).catch(() => undefined)
    if (actual && localPath(actual) && pathKey(command) === pathKey(actual)) return actual
  }
}

async function defender(path: string): Promise<Result> {
  const command = await findDefender()
  if (!command) return { status: 'unknown', message: 'Microsoft Defender недоступен.' }
  try {
    await run(command, ['-Scan', '-ScanType', '3', '-File', path], {
      timeout: 180_000, windowsHide: true, shell: false,
    })
    return { status: 'clean', message: 'Microsoft Defender не обнаружил угроз.' }
  } catch (error) {
    // MpCmdRun code 2 includes both unresolved threats and scan errors.
    if ((error as { code?: unknown }).code === 2) {
      return { status: 'threat', message: 'Microsoft Defender сообщил об угрозе или ошибке проверки (код 2). Проверьте журнал защиты Windows.' }
    }
    return { status: 'unknown', message: 'Microsoft Defender не завершил проверку.' }
  }
}

export async function virusTotal(hash: string, apiKey: string, signal?: AbortSignal): Promise<Result> {
  const unknown = (message: string): Result => ({ status: 'unknown', message })
  if (!/^[0-9a-f]{64}$/.test(hash)) return unknown('Некорректная контрольная сумма SHA-256.')
  try {
    const deadline = AbortSignal.timeout(12_000)
    const response = await fetch('https://www.virustotal.com/api/v3/files/' + hash, {
      method: 'GET',
      redirect: 'error',
      headers: { 'x-apikey': apiKey, accept: 'application/json' },
      signal: signal ? AbortSignal.any([deadline, signal]) : deadline,
    })
    if (!response.ok) {
      await response.body?.cancel()
      if (response.status === 404) return unknown('Файл пока неизвестен VirusTotal.')
      if (response.status === 429) return unknown('Достигнут лимит запросов VirusTotal.')
      if ([401, 403].includes(response.status)) return unknown('Проверьте ключ VirusTotal.')
      return unknown('VirusTotal недоступен.')
    }
    const report = await response.json() as {
      data?: { id?: string; attributes?: { last_analysis_stats?: Record<string, number> } }
    }
    const stats = report.data?.attributes?.last_analysis_stats
    if (report.data?.id !== hash || !stats || !Number.isInteger(stats.malicious) ||
        !Number.isInteger(stats.suspicious)) return unknown('Неполный отчёт VirusTotal.')
    const hits = stats.malicious + stats.suspicious
    if (hits > 0) return { status: 'threat', message: 'VirusTotal сообщил о подозрительном файле. Срабатываний — ' + hits + '.' }
    if (stats.undetected > 0 || stats.harmless > 0) {
      return { status: 'clean', message: 'В отчёте VirusTotal нет срабатываний.' }
    }
    return unknown('VirusTotal ещё не завершил анализ.')
  } catch {
    return unknown('Не удалось получить отчёт VirusTotal.')
  }
}

export async function scanFile(path: string, apiKey?: string, signal?: AbortSignal): Promise<Scan> {
  let hash: string | undefined
  try {
    if (!localPath(path) || !(await lstat(path)).isFile() ||
        pathKey(await realpath(path)) !== pathKey(path)) throw new Error('Проверьте путь к файлу.')
    hash = await sha256(path)
    const local = await defender(path)
    if (local.status === 'threat') return { ...local, hash, checkedAt: Date.now() }
    const remote = apiKey && !signal?.aborted ? await virusTotal(hash, apiKey, signal) : undefined
    if (remote?.status === 'threat') return { ...remote, hash, checkedAt: Date.now() }
    // Defender can return zero after successful remediation. Never certify a changed file.
    if (await sha256(path) !== hash) throw new Error('Файл изменился.')
    return {
      hash, checkedAt: Date.now(), status: local.status,
      message: [local.message, remote?.message].filter(Boolean).join(' '),
    }
  } catch {
    return {
      status: hash ? 'threat' : 'unknown', hash, checkedAt: Date.now(),
      message: hash ? 'Файл изменён или перемещён во время проверки. Запуск заблокирован.' :
        'Не удалось прочитать файл. Проверьте путь и доступ.',
    }
  }
}
