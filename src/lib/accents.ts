/** Accent choices. `swatch` is the light-mode accent, reused for the browser's theme-color bar. */
export const ACCENTS = [
  { id: '', label: 'Emerald', swatch: '#047857' },
  { id: 'blue', label: 'Blue', swatch: '#1d4ed8' },
  { id: 'violet', label: 'Violet', swatch: '#6d28d9' },
  { id: 'rose', label: 'Rose', swatch: '#be123c' },
  { id: 'amber', label: 'Amber', swatch: '#b45309' },
  { id: 'graphite', label: 'Graphite', swatch: '#374151' },
]

const LIGHT_BAR = 'meta[name="theme-color"][media*="light"]'

export function applyAccent(id: string) {
  const root = document.documentElement
  const swatch = ACCENTS.find((a) => a.id === id)?.swatch ?? ACCENTS[0].swatch
  if (id) root.dataset.accent = id
  else root.removeAttribute('data-accent')
  document.querySelector(LIGHT_BAR)?.setAttribute('content', swatch)
  try {
    if (id) localStorage.setItem('tt-accent', id)
    else localStorage.removeItem('tt-accent')
  } catch {}
}

/** Runs in <head> before first paint: theme and accent, plus the colour of the browser bar. */
export const BOOT_SCRIPT = `try{var d=document.documentElement,t=localStorage.getItem('tt-theme'),a=localStorage.getItem('tt-accent');if(t)d.dataset.theme=t;if(a){d.dataset.accent=a;var c=${JSON.stringify(
  Object.fromEntries(ACCENTS.filter((x) => x.id).map((x) => [x.id, x.swatch])),
)}[a];if(c){var f=function(){var m=document.querySelector('${LIGHT_BAR}');if(m)m.setAttribute('content',c)};f();document.addEventListener('DOMContentLoaded',f)}}}catch(e){}`
