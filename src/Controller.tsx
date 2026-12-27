import { useEffect, useRef, useState } from 'react'
import { Gamepad2, SlidersHorizontal, Vibrate } from 'lucide-react'
import { activeController, chooseController, controllers, deviceName, stick } from './gamepad'
import { PadControls, type ScreenProps } from './Controls'
import { notify, run } from './ui'
import './controller.css'

function Thumb({ x, y, side }: { x: number, y: number, side: number }) {
  return <g transform={'translate(' + x + ' ' + y + ')'}>
    <circle r="47" fill="#101014" stroke="#39393f" strokeWidth="2"/>
    <circle r="43" fill="url(#p-socket)" stroke="#070709" strokeWidth="3"/>
    <g data-stick={side}>
      <circle r="34" cy="5" fill="#070709"/>
      <circle r="34" className="pad-face" fill="url(#p-stick)" stroke="#767679"/>
      <circle r="30" fill="none" stroke="#7a7a7e" strokeDasharray="1 2" strokeWidth="3"/>
      <circle r="26" className="pad-face" fill="url(#p-socket)" stroke="#434348" />
      <circle r="24" className="pad-face" fill="url(#p-stick)"/>
      <text y="1" className="pad-glyph pad-stick-letter">{side === 0 ? 'L' : 'R'}</text>
    </g>
  </g>
}

function ControllerSVG({ sony, extra }: { sony: boolean, extra: number }) {
  const symbols = ['A', 'B', 'X', 'Y']
  const shapes = ['M-6 -6L6 6M-6 6L6 -6', 'M-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0', 'M-7 -7H7V7H-7Z', 'M0 -9L9 7H-9Z']
  const shell = 'M164 83 Q190 79 226 85 H414 Q450 79 476 83 C539 85 564 134 580 197 C602 283 626 387 578 397 C535 406 507 328 471 307 Q458 299 434 302 H206 Q182 299 169 307 C133 328 105 406 62 397 C14 387 38 283 60 197 C76 134 101 85 164 83Z'
  return <svg className="pad-model" viewBox="0 0 640 440" role="img" aria-label="Интерактивная схема геймпада">
    <defs>
      <linearGradient id="p-shell" x1="0" y1="0" x2=".14" y2="1">
        <stop stopColor="#434348"/><stop offset=".28" stopColor="#303034"/>
        <stop offset=".75" stopColor="#222226"/><stop offset="1" stopColor="#131316"/>
      </linearGradient>
      <linearGradient id="p-stick" x1="0" y1="0" x2=".2" y2="1">
        <stop stopColor="#49494e"/><stop offset="1" stopColor="#1f1f24"/>
      </linearGradient>
      <linearGradient id="p-socket" x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#080809"/><stop offset="1" stopColor="#35353a"/>
      </linearGradient>
      <pattern id="p-texture" width="5" height="5" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r=".72" fill="#aaa" opacity=".26"/>
      </pattern>
    </defs>
    {[0, 1].map(i => <g key={i} transform={i ? 'translate(640 0) scale(-1 1)' : undefined}>
      <g data-button={6+i}>
        <path className="pad-face" d="M122 63L128 35Q131 23 146 22H189Q201 23 201 35V63Z" fill="url(#p-stick)" stroke="#78787d"/>
        <text x="165" y="43" transform={i ? 'translate(330 0) scale(-1 1)' : undefined} className="pad-glyph">
          {i ? 'R' : 'L'}{sony ? '2' : 'T'}
        </text>
      </g>
      <g data-button={4+i}>
        <path className="pad-face" d="M91 106Q99 64 140 61L218 65Q226 66 226 73V106Z" fill="url(#p-stick)" stroke="#747478"/>
        <text x="163" y="74" transform={i ? 'translate(326 0) scale(-1 1)' : undefined} className="pad-glyph">
          {i ? 'R' : 'L'}{sony ? '1' : 'B'}
        </text>
      </g>
    </g>)}
    <path d={shell} fill="#0a0a0d" transform="translate(0 6)" stroke="#45454b" strokeWidth="2"/>
    <path d={shell} fill="url(#p-shell)" stroke="#747478" strokeWidth="1.7"/>
    {[0,1].map(i => <g key={i} transform={i ? 'translate(640 0) scale(-1 1)' : undefined}>
      <path d="M52 227Q84 270 121 291L145 326Q117 378 92 391Q14 424 52 227Z" fill="url(#p-texture)"/>
      <path d="M63 234Q84 272 121 291L145 326" fill="none" stroke="#18181c" strokeWidth="2"/>
      <g data-button={8+i}>
        <circle cx="267" cy="167" r="16" fill="#09090b" stroke="#49494d"/>
        <circle cx="267" cy="166" r="13" className="pad-face" fill="url(#p-stick)" stroke="#616166"/>
        <path d={i ? 'M261 162h12M261 166h12M261 170h12' : 'M261 162h8v6h-8zM265 165h8v6h-8z'}
          stroke="#ddd" strokeWidth="1.4" className="pad-detail" fill="none" />
      </g>
    </g>)}
    <g data-button="16">
      <circle cx="320" cy="129" r="25" fill="#0d0d10" stroke="#64646a"/>
      <circle cx="320" cy="128" r="21" fill="#1d1d20" className="pad-face"/>
      <path d="M306 118H313L320 131L327 118H334L322 139H318Z" fill="#efefef" className="pad-glyph"/>
    </g>
    <g transform={sony ? 'translate(153 172)' : 'translate(237 246)'}>
      <circle r="46" fill="url(#p-socket)" stroke="#47474e"/>
      {[12,15,13,14].map((b, i) => <g key={b} transform={'rotate(' + 90*i + ')'} data-button={b}>
        <path d="M-12 -35Q0 -39 12 -35V-13L0 -2L-12 -13Z" fill="url(#p-stick)" stroke="#66666a" className="pad-face"/>
        <path d="M0 -30L6 -23H-6Z" fill="#b0b0b6" className="pad-glyph"/>
      </g>)}
    </g>
    <Thumb x={sony ? 237 : 153} y={sony ? 246 : 172} side={0}/>
    <Thumb x={403} y={246} side={1}/>
    {[[490,210],[530,170],[450,170],[490,130]].map(([x,y],index) =>
      <g key={index} data-button={index} transform={'translate(' + x + ' ' + y + ')'}>
        <circle r="23" cy="2" fill="#0b0b0d" stroke="#414145"/>
        <circle r="19" className="pad-face" fill="url(#p-stick)" stroke="#76767b"/>
        {sony ? <path d={shapes[index]} fill="none" stroke="#dedee2" strokeWidth="2.3" className="pad-detail"/> :
          <text className="pad-glyph pad-action-letter" y="1">{symbols[index]}</text>}
      </g>
    )}
    {extra > 0 && <g data-button="17" transform="translate(320 210)">
      <rect x="-30" y="-14" width="60" height="28" rx="8" className="pad-face" fill="#16161b" stroke="#606066"/>
      {sony ? <path className="pad-detail" d="M-22 -6H22M-22 0H22M-16 6H16" stroke="#aaa" strokeWidth="2" strokeDasharray="2 4"/> :
        <text className="pad-glyph" y="1">17</text>}
    </g>}
  </svg>
}

function ControllerBoard({ pad, left, right }: { pad?: Gamepad, left: number, right: number }) {
  const board = useRef<HTMLDivElement>(null)
  const sony = !!pad && /dual|054c|playstation/i.test(pad.id)
  const extra = Math.max(0, (pad?.buttons.length ?? 0) - 17)
  useEffect(() => {
    const root = board.current!
    const buttons = [...root.querySelectorAll<SVGGElement | HTMLSpanElement>('[data-button]')]
    const sticks = [...root.querySelectorAll<SVGGElement>('[data-stick]')]
    const readings = [...root.querySelectorAll<HTMLElement>('output')]
    const axes = [...root.querySelectorAll<HTMLElement>('[data-axis]')]
    let frame: number
    const tick = () => {
      const live = pad ? navigator.getGamepads()?.[pad.index] : null
      for (const node of buttons) {
        const button = live?.buttons[Number(node.dataset.button)]
        node.classList.toggle('active', !!button && (button.pressed || button.value > .03))
      }
      for (const node of axes) {
        const value = live?.axes[Number(node.dataset.axis)] ?? 0
        const text = value.toFixed(2)
        if (node.textContent !== text) node.textContent = text
      }
      sticks.forEach((node, i) => {
        const { x, y } = stick(live ?? undefined, i === 0 ? 0 : 2, i === 0 ? left : right)
        const transform = 'translate(' + (x*13).toFixed(2) + ' ' + (y*13).toFixed(2) + ')'
        if (node.getAttribute('transform') !== transform) node.setAttribute('transform', transform)
        node.classList.toggle('active', !!live?.buttons[10+i]?.pressed || !!(x || y))
        const value = live ? 'X ' + x.toFixed(2) + '   Y ' + y.toFixed(2) : 'X —   Y —'
        if (readings[i].textContent !== value) readings[i].textContent = value
      })
      if (pad) frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [pad, left, right, extra])
  return <div className="pad-board panel" ref={board}>
    <div className="pad-board-top">
      <Gamepad2 size={19} />
      <strong title={pad?.id}>{pad ? deviceName(pad) : 'Геймпад не подключён'}</strong>
      <span className={'pad-signal' + (pad ? ' live' : '')}>{pad ? 'Подключён' : 'Ожидание'}</span>
    </div>
    <ControllerSVG sony={sony} extra={extra}/>
    {pad && (extra > 1 || pad.axes.length > 4 || pad.mapping === '') && <div className="pad-raw">
      {pad.mapping === '' && <p>Раскладка устройства может отличаться от схемы.</p>}
      {Array.from(pad.buttons, (_, index) => (pad.mapping === '' || index >= 18) &&
        <span key={'btn' + index} data-button={index}>{index}</span>)}
      {Array.from(pad.axes, (_, index) => index >= 4 && <span key={'axis' + index}>Ось {index} <b data-axis={index}/></span>)}
    </div>}
    <div className="pad-meters">
      <div><b>L</b><output/></div><div><b>R</b><output/></div>
    </div>
  </div>
}

async function rumble(pad: Gamepad) {
  const actuator = navigator.getGamepads()[pad.index]?.vibrationActuator
  if (!actuator?.playEffect) return notify('Вибрация на этом устройстве недоступна')
  const result = await actuator.playEffect('dual-rumble', {
    duration: 420, startDelay: 0, weakMagnitude: .6, strongMagnitude: .85
  })
  if (result !== 'complete') notify('Контроллер прервал тест вибрации')
}

export default function Controller({ state: { settings } }: ScreenProps) {
  const [pads, setPads] = useState(controllers)
  const pad = activeController(pads)
  useEffect(() => {
    const refresh = () => setPads(controllers())
    window.addEventListener('gamepadconnected', refresh)
    window.addEventListener('gamepaddisconnected', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('gamepadconnected', refresh)
      window.removeEventListener('gamepaddisconnected', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return <div className="page pad-page">
    <section>
      <header>
        <div>
          <h1>Контроллер</h1>
          <p>{pad ? 'Нажмите кнопку или отклоните стик, чтобы проверить отклик.' :
            'Подключите геймпад по USB или Bluetooth и нажмите любую кнопку.'}</p>
        </div>
        {pads.length > 1 && <select value={pad?.index} aria-label="Выбрать геймпад" className="field"
          onChange={e => { chooseController(Number(e.target.value)); setPads(controllers()) }}>
          {pads.map(controller => <option key={controller.index} value={controller.index}>
            {deviceName(controller)} · {controller.index+1}
          </option>)}
        </select>}
      </header>
      <div className="pad-layout">
        <ControllerBoard pad={pad} left={settings.leftZone} right={settings.rightZone}/>
        <div className="panel pad-options">
          <h2><SlidersHorizontal size={19}/> Настройка</h2>
          <PadControls settings={settings}/>
          <button className="btn pad-rumble" disabled={!pad || !pad.vibrationActuator?.playEffect}
            title={pad && !pad.vibrationActuator?.playEffect ? 'Вибрация недоступна для этого геймпада' : undefined}
            onClick={() => pad && run(rumble(pad))}><Vibrate size={18}/>Тест вибрации</button>
        </div>
      </div>
    </section>
  </div>
}
