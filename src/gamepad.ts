import { useEffect, useRef } from 'react'
import type { State } from '../shared/api'
import './gamepad.css'

let preferredIndex: number | undefined

export function chooseController(index: number) {
  preferredIndex = index
}

export function controllers() {
  return Array.from(navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p?.connected)
}

export function activeController(pads = controllers()) {
  return pads.find(p => p.index === preferredIndex) ?? pads[0]
}

export function deviceName(pad: Gamepad) {
  if (/dualsense|0ce6|0df2/i.test(pad.id)) return 'DualSense'
  if (/dualshock|054c.*(05c4|09cc|0ba0)/i.test(pad.id)) return 'DualShock 4'
  if (/xbox|xinput/i.test(pad.id)) return 'Xbox'
  return pad.id.split(' (')[0] || 'Геймпад'
}

export function stick(pad: Gamepad | undefined, axis: 0 | 2, zone: number) {
  const x = pad?.axes[axis] ?? 0
  const y = pad?.axes[axis + 1] ?? 0
  const radius = Math.hypot(x, y)
  if (radius <= zone || radius === 0) return { x: 0, y: 0 }
  const scale = Math.min(1, (radius - zone) / (1 - zone)) / radius
  return { x: x * scale, y: y * scale }
}

const focusable = 'button, input, select, textarea, a[href], [tabindex]'

function controls() {
  const root = document.querySelector('dialog[open], [aria-modal="true"]') ?? document
  return Array.from(root.querySelectorAll<HTMLElement>(focusable)).filter(el =>
    el.tabIndex >= 0 && !el.matches(':disabled,[aria-disabled="true"]') &&
    !el.closest('[inert],[aria-hidden="true"],[data-pad-ignore]') &&
    el.checkVisibility({ visibilityProperty: true })
  )
}

function focus(el?: HTMLElement) {
  if (!el) return
  document.documentElement.classList.add('pad-input')
  el.focus({ preventScroll: true })
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
}

function move(dx: number, dy: number) {
  const items = controls()
  const current = items.find(el => el === document.activeElement)
  if (!current) {
    focus(items.find(el => el.hasAttribute('data-pad-start')) ?? items[0])
    return
  }
  if (dx && current instanceof HTMLInputElement && current.type === 'range') {
    dx < 0 ? current.stepDown() : current.stepUp()
    current.dispatchEvent(new Event('input', { bubbles: true }))
    return
  }
  if (dx && current instanceof HTMLSelectElement) {
    const index = Math.max(0, Math.min(current.length - 1, current.selectedIndex + dx))
    current.selectedIndex = index
    current.dispatchEvent(new Event('change', { bubbles: true }))
    return
  }
  const base = current.getBoundingClientRect()
  let best: HTMLElement | undefined
  let cost = Infinity
  for (const candidate of items) {
    if (candidate === current || candidate.contains(current)) continue
    const box = candidate.getBoundingClientRect()
    const x = box.left - base.left + (box.width - base.width) / 2
    const y = box.top - base.top + (box.height - base.height) / 2
    const ahead = dx * x + dy * y
    if (ahead < 3) continue
    const offset = Math.abs(dx ? y : x)
    const gap = Math.max(0, offset - (dx ? box.height + base.height : box.width + base.width) / 2)
    const score = ahead + offset * 0.55 + gap * 3
    if (score < cost) {
      cost = score
      best = candidate
    }
  }
  focus(best)
}

function select() {
  const items = controls()
  const target = items.find(el => el === document.activeElement)
  if (target) target.click()
  else focus(items.find(el => el.hasAttribute('data-pad-start')) ?? items[0])
}

function backAction(back: () => void) {
  const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')
  if (dialog) {
    const event = new Event('cancel', { cancelable: true })
    if (dialog.dispatchEvent(event)) dialog.close()
    return
  }
  const dismiss = document.querySelector<HTMLElement>('[aria-modal="true"] [data-pad-close], [data-pad-dismiss]')
  if (dismiss) dismiss.click()
  else back()
}

export function useGamepad(state: State, onBack: () => void) {
  const { gamepad: enabled, leftZone } = state.settings
  const latest = useRef({ leftZone, onBack })
  useEffect(() => { latest.current = { leftZone, onBack } }, [leftZone, onBack])
  useEffect(() => {
    if (!enabled) return
    let frame: number
    let accept = true
    let cancel = true
    let lastDirection = 0
    let nextRepeat = 0
    function tick(now: number) {
      frame = requestAnimationFrame(tick)
      const pad = document.hasFocus() ? activeController() : undefined
      if (!pad) {
        accept = cancel = true
        lastDirection = 0
        return
      }
      const down = (index: number) => !!pad.buttons[index]?.pressed
      const { x, y } = stick(pad, 0, latest.current.leftZone)
      const dx = down(14) ? -1 : down(15) ? 1 : Math.abs(x) > Math.max(0.42, Math.abs(y)) ? Math.sign(x) : 0
      const dy = down(12) ? -1 : down(13) ? 1 : !dx && Math.abs(y) > 0.42 ? Math.sign(y) : 0
      const direction = dy ? 2 * dy : dx
      if (direction && (direction !== lastDirection || now >= nextRepeat)) {
        move(dy ? 0 : dx, dy)
        nextRepeat = now + (direction === lastDirection ? 125 : 370)
      }
      lastDirection = direction
      if (down(1) && !cancel) backAction(latest.current.onBack)
      else if (down(0) && !accept) select()
      accept = down(0)
      cancel = down(1)
    }
    const pointer = () => { document.documentElement.classList.remove('pad-input') }
    document.addEventListener('pointerdown', pointer)
    frame = requestAnimationFrame(tick)
    return () => {
      pointer()
      document.removeEventListener('pointerdown', pointer)
      cancelAnimationFrame(frame)
    }
  }, [enabled])
}
