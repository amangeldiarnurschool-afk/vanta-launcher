import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  CalendarDays, Check, ChevronRight, Clock3, Download, ExternalLink, FilePlus2, FolderOpen,
  HardDrive, ImagePlus, LoaderCircle, MonitorPlay, Play, Plus, ScanLine, Search,
  ShieldAlert, ShieldCheck, ShieldQuestion, Square, Trash2, X
} from 'lucide-react'
import type { Entry, State } from '../shared/api'
import { Art, formatTime, run } from './ui'
import { Sheet, type ScreenProps } from './Controls'
import './library.css'

const groups = ['Все игры', 'Установленные', 'Недавние'] as const
const date = (timestamp: number) => new Date(timestamp).toLocaleString('ru-RU', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
})

function Playtime({ entry }: { entry: Entry }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!entry.startedAt) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [entry.startedAt])
  const elapsed = entry.startedAt ? Math.max(0, Math.floor((now - entry.startedAt) / 1000)) : 0
  const seconds = entry.seconds + elapsed
  return <span>{formatTime(seconds)}{entry.startedAt && <small> {seconds % 60} с</small>}</span>
}

function ScanButton({ state }: { state: State }) {
  const scan = async () => {
    if (state.settings.folders.length === 0) {
      await window.vanta.pickFolder('scan')
      if (!(await window.vanta.getState()).settings.folders.length) return
    }
    await window.vanta.scanDisk()
  }
  return <button className="btn" disabled={state.scanning} onClick={() => run(scan())}>
    {state.scanning ? <LoaderCircle className="lib-spin" size={17}/> : <ScanLine size={17}/>}
    {state.scanning ? 'Поиск игр…' : 'Сканировать диск'}
  </button>
}

function LibraryAction({ entry, state }: { entry: Entry, state: State }) {
  const api = window.vanta
  const { game: { id, source, site }, exe, installer, startedAt, scan } = entry
  const [busy, setBusy] = useState(false)
  const act = (task: Promise<void>) => {
    setBusy(true)
    run(task.finally(() => setBusy(false)))
  }
  if (state.transfer?.id === id) return <button className="btn" onClick={() => run(api.cancel())}>
    <X size={17}/> Отменить загрузку
  </button>
  if (startedAt) return <button className="btn primary" data-pad-start="" disabled={busy} onClick={() => act(api.stop(id))}>
    <Square size={14} fill="currentColor"/> ОСТАНОВИТЬ
  </button>
  if (exe || installer) {
    const checking = scan?.status === 'pending'
    const blocked = scan?.status === 'threat'
    return <button data-pad-start="" className="btn primary" disabled={busy || checking || blocked}
      onClick={() => act(api.play(id))}>
      {busy || checking ? <LoaderCircle className="lib-spin" size={17}/> :
        blocked ? <ShieldAlert size={17}/> : <Play size={16} fill="currentColor"/>}
      {checking ? 'ПРОВЕРКА' : blocked ? 'ЗАБЛОКИРОВАНО' : exe ? 'ИГРАТЬ' : 'ЗАПУСТИТЬ УСТАНОВЩИК'}
    </button>
  }
  if (source === 'curated') return <button data-pad-start="" className="btn primary"
    disabled={busy || !state.online || !!state.transfer} onClick={() => act(api.install(id))}>
    <Download size={18}/>УСТАНОВИТЬ
  </button>
  if (site) return <button className="btn primary" data-pad-start="" disabled={!state.online} onClick={() => run(api.openSite(id))}>
    <ExternalLink size={17}/>САЙТ ИГРЫ
  </button>
  return <button className="btn primary" data-pad-start="" onClick={() => run(api.locate(id))}><FilePlus2 size={17}/>ВЫБРАТЬ .EXE</button>
}

function GameDetails({ entry, state }: { entry: Entry, state: State }) {
  const { game, exe, installer, scan, startedAt, lastPlayed } = entry
  const [sheet, setSheet] = useState<'remove'|'art'|'security'>()
  const id = game.id
  const active = !!startedAt
  const working = state.transfer?.id === id
  const checkBusy = scan?.status === 'pending'
  const file = exe || installer
  const security = {
    clean: 'Проверено: угроз нет',
    unknown: 'Не удалось проверить',
    pending: 'Идёт проверка',
    threat: 'Обнаружена угроза'
  }
  const SecurityIcon = scan?.status === 'clean' ? ShieldCheck : scan?.status === 'threat' ? ShieldAlert : ShieldQuestion
  const securityLabel = scan ? security[scan.status] : 'Нет проверки'
  const phase = state.transfer?.phase === 'download' ? 'Загрузка' : state.transfer?.phase === 'scan' ? 'Проверка' : 'Распаковка'
  const status = active ? 'Запущено' : working ? phase : exe ? 'Установлено' :
    installer ? 'Установщик загружен' : !state.online ? 'Автономный режим' : game.source === 'api' ?
      'Страница на FreeToGame' : state.transfer ? 'Дождитесь окончания загрузки' : 'В библиотеке'
  const close = () => setSheet(undefined)
  return <motion.article className="lib-detail" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .22 }}>
    <header className="lib-hero">
      <Art src={game.banner || game.cover} alt="" className="lib-banner"/>
      <div>
        <span className="lib-category">{[game.genre, game.developer].filter(Boolean).join('   /   ')}</span>
        <h1 className={game.title.length > 32 ? 'lib-long' : ''}>{game.title}</h1>
      </div>
    </header>
    <div className="lib-info">
      <section className="lib-main-controls">
        <LibraryAction state={state} entry={entry}/>
        <span className={'lib-status' + (active ? ' running' : '')}>
          {active ? <i/> : !state.online && !file ? <HardDrive size={16}/> : <Check size={16}/>} {status}
        </span>
        <button className="icon-btn" title="Сменить обложку или фон" aria-label="Сменить обложку или фон"
          onClick={() => setSheet('art')}><ImagePlus size={19}/></button>
        <button className="icon-btn" title="Удалить из библиотеки" aria-label="Удалить из библиотеки"
          disabled={active || working || checkBusy} onClick={() => setSheet('remove')}><Trash2 size={18}/></button>
      </section>
      <section className="lib-stats">
        <div><Clock3/><div><p>Время в игре</p><Playtime entry={entry}/></div></div>
        <div><CalendarDays/><div><p>Последний запуск</p><span>{lastPlayed ? date(lastPlayed) : 'Не запускалась'}</span></div></div>
        <button onClick={() => setSheet('security')} disabled={!file} aria-label="Подробности проверки">
          <SecurityIcon/><div><p>Антивирус</p><span className={file && scan?.status === 'clean' ? 'lib-verified' : ''}>{file ? securityLabel : 'После установки'}</span></div>
          {file && <ChevronRight size={15}/>}
        </button>
      </section>
      {game.description && <section className="lib-about">
        <h2>Об игре</h2>
        <p>{game.description}</p>
      </section>}
      <section className="lib-files">
        <h2>Файлы игры</h2>
        {file && <p title={file}><HardDrive size={15}/>{file}</p>}
        <div>
          <button className="btn" disabled={working || active || checkBusy} onClick={() => run(window.vanta.locate(id))}>
            <FilePlus2 size={16}/> Указать .exe вручную
          </button>
          <button className="btn" disabled={!file} onClick={() => run(window.vanta.openFolder(id))}>
            <FolderOpen size={16}/> Открыть папку игры
          </button>
          {file && <button className="btn" disabled={active || checkBusy} onClick={() => run(window.vanta.check(id))}>
            <ShieldCheck size={16}/>{checkBusy ? 'Проверка…' : 'Проверить снова'}
          </button>}
        </div>
      </section>
    </div>
    {sheet === 'remove' && <Sheet title="Удалить из библиотеки?" close={close}>
      <p className="lib-copy">«{game.title}» исчезнет из библиотеки. Файлы игры останутся на диске.</p>
      <div className="v-sheet-actions">
        <button className="btn" onClick={close}>Отмена</button>
        <button className="btn primary" onClick={() => run(window.vanta.remove(id).then(close), 'Игра удалена из библиотеки')}>
          Удалить
        </button>
      </div>
    </Sheet>}
    {sheet === 'art' && <Sheet title="Оформление игры" close={close}>
      <div className="lib-art-picker">
        {(['cover','banner'] as const).map(kind =>
          <button key={kind} onClick={() => run(window.vanta.changeArt(id, kind))}>
            <Art src={game[kind]} alt=""/>
            <span><ImagePlus size={16}/>{kind === 'cover' ? 'Сменить обложку' : 'Сменить фон'}</span>
          </button>
        )}
      </div>
      <p className="lib-copy">PNG или JPEG до 20 МБ</p>
    </Sheet>}
    {sheet === 'security' && <Sheet title="Проверка файла" close={close}>
      <div className="lib-check">
        <strong><SecurityIcon size={19}/>{securityLabel}</strong>
        <p className="lib-copy">{scan?.message || 'Защитник Windows'}</p>
        {scan?.checkedAt && <p className="lib-copy">{date(scan.checkedAt)}</p>}
        {scan?.hash && <div><span>SHA-256</span><code>{scan.hash}</code></div>}
        <button className="btn" disabled={active || checkBusy} onClick={() => run(window.vanta.check(id))}>
          <ShieldCheck size={16}/>{checkBusy ? 'Проверка…' : 'Проверить снова'}
        </button>
      </div>
    </Sheet>}
  </motion.article>
}

function Empty({ state, onStore }: ScreenProps) {
  return <div className="lib-empty">
    <div className="lib-stack" aria-hidden="true">
      {state.catalog.slice(0, 3).map(game => <Art src={game.cover || game.banner} alt="" key={game.id}/>)}
    </div>
    <h2>В библиотеке пока нет игр</h2>
    <p>Найдите игру в магазине или добавьте её с компьютера.</p>
    <div>
      {onStore && <button className="btn primary" data-pad-start="" onClick={onStore}>Перейти в магазин</button>}
      <button className="btn" onClick={() => run(window.vanta.locate())}><Plus size={17}/>Добавить .exe</button>
    </div>
  </div>
}

export default function Library(props: ScreenProps) {
  const { state, selected, select } = props
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<typeof groups[number]>('Все игры')
  const items = state.library.filter(entry =>
    entry.game.title.toLowerCase().includes(query.toLowerCase().trim()) &&
    (group === 'Все игры' || (group === 'Установленные' ? entry.exe : entry.lastPlayed)))
  if (group === 'Недавние') items.sort((a,b) => b.lastPlayed! - a.lastPlayed!)
  else items.sort((a,b) => a.game.title.localeCompare(b.game.title, 'ru', { numeric: true }))
  const current = items.find(e => e.game.id === selected) ?? items[0]
  return <div className="lib-shell">
    <aside>
      <div className="lib-head">
        <h2>Мои игры<span>{state.library.length}</span></h2>
        <button className="icon-btn" title="Добавить игру с компьютера" aria-label="Добавить игру с компьютера"
          onClick={() => run(window.vanta.locate())}><Plus size={18}/></button>
      </div>
      <label className="lib-search">
        <Search size={16}/>
        <input aria-label="Поиск по библиотеке" value={query} placeholder="Поиск по библиотеке" onChange={e => setQuery(e.target.value)}/>
        {query && <button aria-label="Очистить поиск" onClick={() => setQuery('')}><X size={15}/></button>}
      </label>
      <div className="lib-tabs">
        {groups.map(g => <button key={g} aria-pressed={g === group} onClick={() => setGroup(g)}>
          {g}{g === group && <motion.span layoutId="lib-tab" transition={{ type: 'spring', stiffness: 380, damping: 30 }}/>}
        </button>)}
      </div>
      <div className="lib-list">
        {items.map(entry => <button key={entry.game.id} aria-pressed={entry === current} onClick={() => select(entry.game.id)}>
          {entry.icon && !entry.game.cover.startsWith('vanta://media/') ?
            <Art src={entry.icon} alt="" className="lib-game-icon" lazy/> : <Art src={entry.game.cover} alt="" lazy/>}
          <span>{entry.game.title}</span>
          {entry.startedAt ? <i className="running" title="Запущено"/> :
            state.transfer?.id === entry.game.id ? <LoaderCircle className="lib-spin" size={14}/> :
            entry.exe ? <i title="Установлено"/> : <Download size={13}/>}
        </button>)}
        {!items.length && <p>{state.library.length ? 'Нет совпадений' : 'Список пуст'}</p>}
      </div>
      <div className="lib-scan"><ScanButton state={state}/></div>
    </aside>
    <AnimatePresence initial={false}>
      {current ? <GameDetails key={current.game.id} state={state} entry={current}/> :
        state.library.length ? <div className="lib-empty">
          <MonitorPlay size={46} strokeWidth={1.3}/>
          <h2>Игры не найдены</h2>
          <button className="btn" onClick={() => { setGroup('Все игры'); setQuery('') }}>Сбросить фильтры</button>
        </div> : <Empty {...props}/>}
    </AnimatePresence>
  </div>
}
