import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Circle, X } from 'lucide-react'
import { motion } from 'framer-motion'
import type { State, Settings } from '../shared/api'
import { Art, run } from './ui'
import './controls.css'

export type ScreenProps = {
  state: State
  selected?: string
  select: (id: string) => void
  onStore?: () => void
}

export function Toggle({ label, checked, onChange }: {
  label: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return <button type="button" className="v-switch" role="switch" aria-label={label} aria-checked={checked}
    onClick={() => onChange(!checked)}>
    <motion.span animate={{ x: checked ? 18 : 0 }} transition={{ type: 'spring', stiffness: 420, damping: 32 }} />
  </button>
}

export function Avatar({ name, src, size = 42 }: { name: string, src?: string, size?: number }) {
  return <span className="v-avatar" style={{ width: size, height: size, fontSize: size * 0.38 }}>
    {src ? <Art src={src} alt={name}/> : Array.from(name.trim())[0]?.toUpperCase() || 'V'}
  </span>
}

export function Sheet({ title, close, children, wide }: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-label={title} className={'v-sheet panel' + (wide ? ' wide' : '')}
    onCancel={e => { e.preventDefault(); close() }}
    onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="v-sheet-body">
      <header>
        <h2>{title}</h2>
        <button type="button" className="icon-btn" aria-label="Закрыть" data-pad-close="" onClick={close}><X size={18}/></button>
      </header>
      {children}
    </div>
  </dialog>
}

function AxisControl({ field, label, zone }: { field: 'leftZone' | 'rightZone', label: string, zone: number }) {
  const [draft, setDraft] = useState<number>()
  const value = draft ?? Math.round(zone * 100)
  const timer = useRef<number | undefined>(undefined)
  const submit = (n: number) => {
    window.clearTimeout(timer.current)
    setDraft(n)
    timer.current = window.setTimeout(() => {
      run(window.vanta.save({ [field]: n / 100 }).finally(() => setDraft(prev => prev === n ? undefined : prev)))
    }, 180)
  }
  return <label className="v-slider">
    <span>{label}<output>{value}%</output></span>
    <input type="range" min="0" max="50" step="1" value={value} aria-label={label}
      style={{ backgroundSize: value * 2 + '% 100%' }} onChange={e => submit(e.target.valueAsNumber)} />
  </label>
}

export function PadControls({ settings }: { settings: Settings }) {
  return <div className="v-padcontrols">
    <h3>Мёртвые зоны</h3>
    <AxisControl field="leftZone" label="Левый стик" zone={settings.leftZone}/>
    <AxisControl field="rightZone" label="Правый стик" zone={settings.rightZone}/>
    <div className="v-pad-nav">
      <div>
        <h3>Управление с геймпада</h3>
        <p>Крестовина или левый стик для навигации</p>
      </div>
      <Toggle label="Управление интерфейсом с геймпада" checked={settings.gamepad}
        onChange={gamepad => run(window.vanta.save({ gamepad }))} />
    </div>
    <div className="v-pad-help">
      <kbd>A</kbd><kbd><X size={13}/></kbd> Выбрать
      <i/><kbd>B</kbd><kbd><Circle size={10}/></kbd> Назад
    </div>
  </div>
}
