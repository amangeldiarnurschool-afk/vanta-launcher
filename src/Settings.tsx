import { useEffect, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Camera, ChevronRight, CircleCheck, CloudOff, Folder, FolderCog, FolderPlus, Gamepad2,
  HardDrive, Network, RefreshCw, ScanLine, ShieldCheck, Trash2, UserRound, Wifi, X
} from 'lucide-react'
import type { State } from '../shared/api'
import { formatTime, run } from './ui'
import { Avatar, PadControls, Sheet, Toggle, type ScreenProps } from './Controls'
import './settings.css'

const sections = [
  { name: 'Профиль', icon: UserRound },
  { name: 'Папки игр', icon: FolderCog },
  { name: 'Геймпад', icon: Gamepad2 },
  { name: 'Антивирус', icon: ShieldCheck },
  { name: 'Сеть', icon: Network }
]

function Profile({ state: { settings, library } }: { state: State }) {
  const [name, setName] = useState(settings.name)
  const [saving, setSaving] = useState(false)
  const [now, setNow] = useState(Date.now)
  const running = library.some(entry => entry.startedAt)
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])
  const total = library.reduce((sum, item) => sum + item.seconds +
    (item.startedAt ? Math.max(0, Math.floor((now - item.startedAt) / 1000)) : 0), 0)
  const level = 1 + Math.floor(total / 36000)
  function save(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || saving) return
    setSaving(true)
    run(window.vanta.save({ name: name.trim() }).then(() => setName(name.trim())).finally(() => setSaving(false)), 'Никнейм сохранён')
  }
  function pick() {
    run(window.vanta.pickImage().then(avatar => avatar ? window.vanta.save({ avatar }) : undefined))
  }
  return <>
    <div className="pref-avatar">
      <button className="pref-photo" onClick={pick} aria-label="Выбрать аватар">
        <Avatar name={settings.name} src={settings.avatar} size={90}/>
        <span><Camera size={15}/></span>
      </button>
      <div>
        <h3>{settings.name}</h3>
        <p>Уровень {level} · {formatTime(total)} в играх</p>
      </div>
      {settings.avatar && <button className="icon-btn" title="Вернуть стандартный аватар" aria-label="Вернуть стандартный аватар"
        onClick={() => run(window.vanta.save({ avatar: '' }))}><X size={17}/></button>}
    </div>
    <form className="pref-form" onSubmit={save}>
      <label htmlFor="pref-name">Никнейм</label>
      <div>
        <input data-pad-start="" id="pref-name" className="field" value={name} maxLength={32} required
          aria-label="Никнейм" autoComplete="off" onChange={e => setName(e.target.value)}/>
        <button className="btn primary" disabled={saving || !name.trim() || name.trim() === settings.name}>Сохранить</button>
      </div>
    </form>
    <section className="pref-section">
      <div className="pref-level-header">
        <h3>Прогресс уровня</h3>
        <span>{formatTime(total % 36000)} из 10 ч</span>
      </div>
      <div className="pref-level" role="progressbar" aria-label="Прогресс уровня"
        aria-valuemin={0} aria-valuemax={36000} aria-valuenow={total % 36000}>
        <motion.div initial={{ width: 0 }} animate={{ width: (total % 36000) / 360 + '%' }} />
      </div>
      <p>Каждые 10 часов в играх из библиотеки дают один уровень.</p>
    </section>
  </>
}

function Folders({ state: { settings, scanning } }: { state: State }) {
  return <>
    <section>
      <h3>Папка загрузок</h3>
      <p>Новые игры и установщики будут сохраняться здесь.</p>
      <div className="pref-folder">
        <HardDrive size={17}/><span>{settings.downloads}</span>
        <button className="btn" onClick={() => run(window.vanta.pickFolder('downloads'))}>Изменить</button>
      </div>
    </section>
    <section className="pref-section">
      <h3>Автопоиск игр</h3>
      <p>При запуске VANTA проверяет выбранные папки и до трёх уровней вложенных каталогов. Добавляйте только папки с играми.</p>
      {settings.folders.map(path => <div className="pref-folder" key={path}>
        <Folder size={17}/><span>{path}</span>
        <button className="icon-btn" aria-label={'Убрать из поиска ' + path} title="Убрать из поиска"
          disabled={scanning} onClick={() => run(window.vanta.removeFolder(path))}><X size={16}/></button>
      </div>)}
      <div className="pref-actions">
        <button className="btn" disabled={scanning} onClick={() => run(window.vanta.pickFolder('scan'))}>
          <FolderPlus size={16}/>Добавить папку
        </button>
        <button className="btn primary" disabled={!settings.folders.length || scanning} onClick={() => run(window.vanta.scanDisk())}>
          <ScanLine size={16}/>{scanning ? 'Поиск игр…' : 'Сканировать диск'}
        </button>
      </div>
    </section>
  </>
}

function Security({ state: { settings } }: { state: State }) {
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [remove, setRemove] = useState(false)
  const valid = /^[0-9a-f]{64}$/i.test(value.trim())
  function commit(key: string) {
    setSaving(true)
    run(window.vanta.saveKey(key).then(() => {
      setValue('')
      setRemove(false)
    }).finally(() => setSaving(false)), key ? 'Ключ VirusTotal сохранён' : 'Ключ VirusTotal удалён')
  }
  return <>
    <section>
      <h3><ShieldCheck size={18}/> Защитник Windows</h3>
      <p>VANTA отправляет скачанные и найденные .exe на локальную проверку Защитником Windows. Если проверка недоступна, вы увидите предупреждение. При обнаружении угрозы запуск блокируется.</p>
    </section>
    <section className="pref-section">
      <h3>VirusTotal {settings.hasKey && <span className="pref-key"><CircleCheck size={14}/>Ключ сохранён</span>}</h3>
      <p>При наличии ключа VANTA дополнительно отправляет в VirusTotal хеш SHA-256 файла. Сам файл остаётся на компьютере. В автономном режиме доступна только локальная проверка.</p>
      <form className="pref-form" onSubmit={e => { e.preventDefault(); if (valid && !saving) commit(value.trim()) }}>
        <label htmlFor="pref-key">API-ключ VirusTotal</label>
        <div>
          <input id="pref-key" type="password" className="field" autoComplete="off" spellCheck="false"
            value={value} placeholder={settings.hasKey ? 'Введите новый ключ' : '64 шестнадцатеричных символа'}
            onChange={e => setValue(e.target.value)} />
          <button className="btn primary" type="submit" disabled={saving || !valid}>
            {settings.hasKey ? 'Заменить' : 'Сохранить'}
          </button>
          {settings.hasKey && <button type="button" className="icon-btn" aria-label="Удалить ключ" title="Удалить ключ"
            disabled={saving} onClick={() => setRemove(true)}><Trash2 size={17}/></button>}
        </div>
        <p>{value && !valid ? 'Введите 64 символа от 0 до 9 и от A до F.' : 'Ключ хранится на компьютере в зашифрованном виде.'}</p>
      </form>
    </section>
    {remove && <Sheet title="Удалить ключ VirusTotal?" close={() => setRemove(false)}>
      <p>Дополнительная проверка по хешу отключится.</p>
      <div className="v-sheet-actions">
        <button className="btn" onClick={() => setRemove(false)}>Отмена</button>
        <button className="btn primary" disabled={saving} onClick={() => commit('')}>Удалить</button>
      </div>
    </Sheet>}
  </>
}

function NetworkSettings({ state }: { state: State }) {
  const [confirm, setConfirm] = useState(false)
  const toggle = (offline: boolean) => {
    if (offline && state.transfer) setConfirm(true)
    else run(window.vanta.save({ offline }))
  }
  return <>
    <section className="pref-network">
      <div>
        <h3>{state.online ? <Wifi size={18}/> : <CloudOff size={18}/>}Автономный режим</h3>
        <p>Использовать сохранённый каталог и запускать игры с диска. Загрузка новых игр и обращения к VirusTotal будут приостановлены.</p>
      </div>
      <Toggle label="Автономный режим" checked={state.settings.offline} onChange={toggle}/>
    </section>
    <section className="pref-section">
      <h3>Каталог игр</h3>
      <p>{state.online ? 'При подключении к сети VANTA автоматически обновляет каталог FreeToGame.' :
        state.settings.offline ? 'Чтобы обновить каталог, отключите автономный режим.' : 'Нет подключения к интернету. Каталог обновится при восстановлении связи.'}</p>
      <div className="pref-actions">
        <button className="btn" disabled={state.syncing || !state.online} onClick={() => run(window.vanta.refresh())}>
          <RefreshCw size={16} className={state.syncing ? 'pref-spin' : ''}/>{state.syncing ? 'Обновление…' : 'Обновить каталог'}
        </button>
      </div>
    </section>
    {confirm && <Sheet title="Перейти в автономный режим?" close={() => setConfirm(false)}>
      <p>Текущая загрузка будет отменена. Позже её можно будет начать заново.</p>
      <div className="v-sheet-actions">
        <button className="btn" onClick={() => setConfirm(false)}>Отмена</button>
        <button className="btn primary" onClick={() => run(window.vanta.save({ offline: true }).then(() => setConfirm(false)))}>
          Перейти
        </button>
      </div>
    </Sheet>}
  </>
}

export default function Settings({ state }: ScreenProps) {
  const [tab, setTab] = useState(0)
  return <div className="page pref-page">
    <section>
      <h1>Настройки</h1>
      <div className="pref-layout">
        <nav aria-label="Разделы настроек">
          {sections.map(({ name, icon: Icon }, index) =>
            <button key={name} aria-pressed={tab === index} onClick={() => setTab(index)}>
              <Icon size={18}/>{name}
              {tab === index && <>
                <ChevronRight size={16}/>
                <motion.span layoutId="pref-highlight" transition={{ type: 'spring', stiffness: 380, damping: 30 }}/>
              </>}
            </button>)}
        </nav>
        <AnimatePresence mode="wait" initial={false}>
          <motion.article key={tab} className="panel pref-panel" initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3, transition: { duration: .09 } }}
            transition={{ duration: .2 }}>
            <h2>{sections[tab].name}</h2>
            {tab === 0 && <Profile state={state}/>}
            {tab === 1 && <Folders state={state}/>}
            {tab === 2 && <PadControls settings={state.settings}/>}
            {tab === 3 && <Security state={state}/>}
            {tab === 4 && <NetworkSettings state={state}/>}
          </motion.article>
        </AnimatePresence>
      </div>
    </section>
  </div>
}
