// ui-design-styles · tabs.js: behaviour for horizontal tabs (navigation/tabs.md). No dependencies.
//
//   import { tabs } from './tabs.js'
//   const t = tabs(document.querySelector('.tabbar'), { onSelect: (tab, i) => show(tab.dataset.section) })
//   t.select(2)          // programmatic
//   t.refresh()          // after adding/removing tabs or changing counts
//
// What it does (each can be switched off in opts):
//  - ARIA tablist: roving tabindex; ←/→ move and select, Home/End first/last (keys)
//  - ⌘1–⌘8 select that tab, ⌘9 the last; ⌃Tab / ⌃⇧Tab next/previous (shortcuts)
//  - holding ⌘ for 400 ms shows each tab's number (:root.show-keys) (revealKeys)
//  - overflow ladder for section tabs: 1) everything fits; 2) .compact: inactive tabs with an icon
//    drop their label; 3) tabs from the end (never the selected one) move into the "More" menu (overflow)
//  - document tabs (.tabs.docs): scroll the selected tab into view; wheel switches one tab per notch
//  - underline variant: positions .tab-indicator under the selected tab
//  - drag to reorder (reorder: (from, to) => void), 4 px threshold, drop marker
export function tabs(bar, opts = {}) {
  // active(): return false while something else owns the keyboard (a dialog, the palette, a text field
  // that uses ⌘ digits). By default shortcuts pause while any [aria-modal="true"] or .backdrop is open.
  const o = { keys: true, shortcuts: true, revealKeys: true, overflow: true, wheel: true,
    active: () => !document.querySelector('[aria-modal="true"], .backdrop'), ...opts }
  const list = bar.querySelector('.tabs')
  const more = bar.querySelector('.tab-more')
  const docs = list.classList.contains('docs')
  let indicator = list.querySelector('.tab-indicator')
  if (!indicator) { indicator = document.createElement('span'); indicator.className = 'tab-indicator'; list.append(indicator) }
  const all = () => [...list.querySelectorAll('.tab')]
  const visible = () => all().filter((t) => !t.hidden)
  const current = () => all().findIndex((t) => t.getAttribute('aria-selected') === 'true')

  const hist = []                                         // elements, most recent last (for close → previous)
  function select(i, { focus = false, silent = false } = {}) {
    const ts = all()
    if (!ts.length) return
    i = Math.max(0, Math.min(ts.length - 1, i))
    const h = hist.indexOf(ts[i]); if (h >= 0) hist.splice(h, 1); hist.push(ts[i])
    ts.forEach((t, k) => { t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1 })
    if (focus) ts[i].focus()
    layout()
    if (docs) ts[i].scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (!silent) o.onSelect?.(ts[i], i)
  }

  // keyboard inside the tablist
  list.addEventListener('keydown', (e) => {
    if (!o.keys) return
    const vs = visible(), at = vs.indexOf(document.activeElement)
    if (at < 0) return
    const go = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: vs.length - 1 }[e.key]
    if (go === undefined) return
    e.preventDefault()
    const target = vs[(go + vs.length) % vs.length]
    select(all().indexOf(target), { focus: true })
  })
  list.addEventListener('click', (e) => {
    const close = e.target.closest('.tab-close')
    const tab = e.target.closest('.tab')
    if (!tab) return
    if (close) { e.stopPropagation(); o.onClose?.(tab, all().indexOf(tab)); return }
    select(all().indexOf(tab))
  })
  list.addEventListener('auxclick', (e) => {               // middle-click closes a document tab
    const tab = e.target.closest('.tab')
    if (docs && tab && e.button === 1) o.onClose?.(tab, all().indexOf(tab))
  })

  // window shortcuts
  let holdTimer = null
  const onKey = (e) => {
    if (!o.active()) return
    if (o.shortcuts && e.metaKey && !e.altKey && !e.ctrlKey && /^[1-9]$/.test(e.key)) {
      e.preventDefault()
      select(e.key === '9' ? all().length - 1 : +e.key - 1)
    } else if (o.shortcuts && ((e.ctrlKey && e.key === 'Tab') || (e.metaKey && e.shiftKey && /^[\[\]{}]$/.test(e.key)))) {
      e.preventDefault()
      const n = all().length
      const back = e.key === 'Tab' ? e.shiftKey : e.key === '[' || e.key === '{'
      select((current() + (back ? n - 1 : 1)) % n)
    }
    if (o.revealKeys && e.key === 'Meta' && !holdTimer) {
      holdTimer = setTimeout(() => document.documentElement.classList.add('show-keys'), 400)
    }
  }
  const endHold = () => { clearTimeout(holdTimer); holdTimer = null; document.documentElement.classList.remove('show-keys') }
  const onKeyUp = (e) => { if (e.key === 'Meta') endHold() }
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', endHold)
  all().forEach((t, i) => { if (!t.querySelector('.tab-key') && i < 9) {
    const k = document.createElement('kbd'); k.className = 'tab-key'; k.textContent = `${i + 1}`; k.setAttribute('aria-hidden', 'true'); t.append(k) } })

  // wheel: one tab per notch, swipes throttled (Herdr: 20 px first step, 60 px after, ≥ 100 ms apart)
  const sw = { acc: 0, steps: 0, at: 0, last: 0 }
  bar.addEventListener('wheel', (e) => {
    if (!o.wheel || !docs) return
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
    if (!d) return
    e.preventDefault()
    const now = Date.now()
    if (now - sw.at > 250 || d * sw.acc < 0) Object.assign(sw, { acc: 0, steps: 0 })
    sw.at = now; sw.acc += d
    const need = e.deltaMode === 1 ? 1 : sw.steps ? 60 : 20
    if (Math.abs(sw.acc) < need || now - sw.last < 100) return
    sw.acc -= Math.sign(sw.acc) * need; sw.steps++; sw.last = now
    const n = all().length
    select((current() + (d > 0 ? 1 : n - 1)) % n)
  }, { passive: false })

  // drag to reorder
  if (o.reorder) {
    let from = -1, startX = 0, dragging = false
    list.addEventListener('pointerdown', (e) => {
      const t = e.target.closest('.tab'); if (!t || e.button !== 0 || e.target.closest('.tab-close')) return
      from = all().indexOf(t); startX = e.clientX; dragging = false
    })
    window.addEventListener('pointermove', (e) => {
      if (from < 0) return
      if (!dragging && Math.abs(e.clientX - startX) < 4) return
      dragging = true; all()[from].classList.add('is-dragging')
      all().forEach((t) => t.classList.remove('drop-before'))
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.tab')
      if (over && list.contains(over)) over.classList.add('drop-before')
    })
    window.addEventListener('pointerup', (e) => {
      if (from < 0) return
      const ts = all(); ts.forEach((t) => t.classList.remove('drop-before', 'is-dragging'))
      if (dragging) {
        const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.tab')
        const to = over && list.contains(over) ? ts.indexOf(over) : -1
        if (to >= 0 && to !== from) o.reorder(from, to)
      }
      from = -1; dragging = false
    })
  }

  // overflow ladder for section tabs + underline indicator
  let menu = null
  function closeMenu(refocus = false) {
    if (!menu) return
    menu.remove(); menu = null; more?.setAttribute('aria-expanded', 'false')
    document.removeEventListener('keydown', menuKeys, true)
    if (refocus) more?.focus()
  }
  function menuKeys(e) {
    if (!menu) return
    const items = [...menu.querySelectorAll('.tab-menu-item')], at = items.indexOf(document.activeElement)
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true) }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const n = items.length, next = e.key === 'ArrowDown' ? (at + 1) % n : (at - 1 + n) % n
      items[next]?.focus()
    } else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus() }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1]?.focus() }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); document.activeElement?.click() }
    else if (e.key === 'Tab') closeMenu(false)
  }
  more?.addEventListener('click', (e) => {
    e.stopPropagation()
    if (menu) return closeMenu()
    // own class names (.tab-menu*), so an app that already styles .menu or .row can't break it
    menu = document.createElement('div'); menu.className = 'tab-menu'; menu.setAttribute('role', 'menu')
    const r = more.getBoundingClientRect()
    Object.assign(menu.style, { position: 'fixed', top: `${r.bottom + 4}px`, left: `${Math.max(8, r.right - 220)}px`, zIndex: 70 })
    all().forEach((t, i) => {
      if (!t.hidden) return
      const row = document.createElement('div'); row.className = 'tab-menu-item'; row.setAttribute('role', 'menuitem'); row.tabIndex = -1
      row.innerHTML = `<span class="tab-menu-label"></span><span class="tab-menu-count"></span>`
      row.querySelector('.tab-menu-label').textContent = t.querySelector('.tab-label')?.textContent ?? t.textContent
      row.querySelector('.tab-menu-count').textContent = t.querySelector('.count')?.textContent ?? ''
      row.addEventListener('click', () => { closeMenu(); select(i, { focus: true }) })
      menu.append(row)
    })
    document.body.append(menu); more.setAttribute('aria-expanded', 'true')
    document.addEventListener('keydown', menuKeys, true)
    menu.querySelector('.tab-menu-item')?.focus()
  })
  document.addEventListener('click', () => closeMenu(false))

  const fits = () => list.scrollWidth <= list.clientWidth + 1
  function layout() {
    if (o.overflow && !docs) {
      const ts = all()
      ts.forEach((t) => { t.hidden = false })
      list.classList.remove('compact'); bar.classList.remove('has-overflow')
      if (!fits()) list.classList.add('compact')
      if (!fits()) {
        bar.classList.add('has-overflow')
        const sel = current()
        for (let i = ts.length - 1; i >= 0 && !fits(); i--) if (i !== sel) ts[i].hidden = true
      }
    }
    const sel = all()[current()]
    if (sel && indicator) {
      const lr = list.getBoundingClientRect(), r = sel.getBoundingClientRect()
      list.style.setProperty('--ind-x', `${r.left - lr.left + list.scrollLeft + 8}px`)
      list.style.setProperty('--ind-w', `${Math.max(0, r.width - 16)}px`)
    }
  }
  const ro = new ResizeObserver(() => layout())
  ro.observe(bar)
  select(Math.max(0, current()), { silent: true })

  return {
    select, refresh: layout,
    /** index of the tab used before the current one (for "close → go back"), or the neighbour */
    previous() {
      const ts = all(), cur = ts[current()]
      for (let k = hist.length - 1; k >= 0; k--) if (hist[k] !== cur && ts.includes(hist[k])) return ts.indexOf(hist[k])
      return Math.max(0, current() - 1)
    },
    destroy() { ro.disconnect(); window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKeyUp); closeMenu() },
  }
}
