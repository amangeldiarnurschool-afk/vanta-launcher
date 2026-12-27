import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Entry, Game, State } from '../shared/api'
import { seedPosts } from '../shared/posts'

type Persistent = Pick<State, 'settings' | 'catalog' | 'library' | 'posts'> & {
  secret?: string
  hidden: string[]
  managed: Record<string, string>
}

const validGame = (g: Game) => g && typeof g.id === 'string' && typeof g.title === 'string' &&
  Array.isArray(g.tags) && Array.isArray(g.requirements) && Array.isArray(g.shots)

function parseData(raw: string): Persistent {
  const data: Persistent = JSON.parse(raw)
  if (!data?.settings || !Array.isArray(data.settings.folders) ||
      !Array.isArray(data.catalog) || !data.catalog.every(validGame) ||
      !Array.isArray(data.library) || !data.library.every(x => validGame(x?.game)) ||
      !Array.isArray(data.posts) || !data.posts.every(x => x && Array.isArray(x.comments))) {
    throw new Error('Повреждён формат библиотеки.')
  }
  return data
}

/** Serialise snapshots and atomically replace the last known-good file. */
export class Store {
  readonly data: Persistent
  state: State
  recovered = false
  private readonly file: string
  private writing = Promise.resolve()
  private requested = 0
  private saved = 0

  constructor(readonly root: string, downloads: string, curated: Game[]) {
    this.file = path.join(root, 'library.json')
    this.data = {
      settings: {
        name: 'Player', downloads, folders: [], offline: false, hasKey: false,
        leftZone: 0.12, rightZone: 0.12, gamepad: true,
      },
      catalog: [...curated], library: [], posts: seedPosts(), hidden: [], managed: {},
    }
    this.state = this.snapshot()
  }

  private snapshot(): State {
    const { settings, catalog, library, posts } = this.data
    return { settings, catalog, library, posts, online: false, syncing: false, scanning: false }
  }

  async load() {
    await mkdir(this.root, { recursive: true })
    const defaults = this.data
    const curated = [...defaults.catalog]
    for (const file of [this.file, this.file + '.bak']) {
      let raw: string
      try {
        raw = await readFile(file, 'utf-8')
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') continue
        throw e
      }
      let previous: Persistent
      try {
        previous = parseData(raw)
      } catch {
        await rename(file, file + '.corrupt-' + randomUUID())
        this.recovered = true
        continue
      }
      Object.assign(this.data, previous, {
        settings: { ...defaults.settings, ...previous.settings, hasKey: !!previous.secret },
        catalog: curated.concat(previous.catalog.filter(g => g.source === 'api' &&
          !curated.some(c => c.id === g.id))),
      })
      for (const entry of previous.library) {
        delete entry.startedAt
        const fresh = curated.find(c => c.id === entry.game.id)
        if (fresh) {
          const { cover, banner } = entry.game
          entry.game = { ...fresh }
          if (cover?.startsWith('vanta://media/')) entry.game.cover = cover
          if (banner?.startsWith('vanta://media/')) entry.game.banner = banner
        }
      }
      break
    }
    this.state = this.snapshot()
  }

  replaceCatalog(items: Game[]) {
    this.state.catalog = this.data.catalog = items
  }

  save() {
    const requested = ++this.requested
    const write = this.writing.then(async () => {
      if (requested <= this.saved) return
      const version = this.requested
      // A running session belongs only to this process. Snapshot accrued play time.
      const now = Date.now()
      const library = this.data.library.map((item): Entry => {
        if (!item.startedAt) return item
        const seconds = item.seconds + Math.max(0, Math.floor((now - item.startedAt) / 1000))
        return { ...item, startedAt: undefined, seconds }
      })
      const json = JSON.stringify({ ...this.data, library })
      await writeFile(this.file + '.tmp', json, { encoding: 'utf8', flush: true })
      await rename(this.file + '.tmp', this.file)
      this.saved = version
    })
    this.writing = write.catch(error => console.error('Сохранение библиотеки', error))
    return write
  }

  async backup() {
    await this.save()
    await writeFile(this.file + '.bak.tmp', await readFile(this.file), { flush: true })
    await rename(this.file + '.bak.tmp', this.file + '.bak')
  }
}
