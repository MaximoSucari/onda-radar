import { hosted } from './hosted.ts'

const params = new URLSearchParams(location.search)
if (hosted && (params.get('show') === '1' || params.get('demo') === 'completa')) void prepare()

async function prepare() {
  const badge = document.createElement('div')
  badge.setAttribute('role', 'status')
  badge.style.cssText = [
    'position:fixed',
    'right:12px',
    'bottom:max(8px,env(safe-area-inset-bottom))',
    'font:600 11px/1.4 "DM Sans Variable",sans-serif',
    'z-index:25',
    'pointer-events:none',
    'border-radius:24px',
    'padding:5px 10px',
    'background:#ffffffef',
    'border:1px solid #dce1ef',
    'box-shadow:0 2px 10px #1524480b',
    'font-variant-numeric:tabular-nums',
  ].join(';')
  document.body.append(badge)
  function show(state: 'loading' | 'ready' | 'failed', percent = 0) {
    badge.style.color = state === 'ready' ? '#08744f' : state === 'failed' ? '#93551c' : '#3449c0'
    const text =
      state === 'ready'
        ? 'Lista sin conexión'
        : state === 'failed'
          ? 'Sin copia offline'
          : 'Preparando sin conexión · ' + percent + ' %'
    if (badge.textContent !== text) badge.textContent = text
  }
  show('loading')
  if (!('serviceWorker' in navigator)) return show('failed')
  const sw = navigator.serviceWorker
  sw.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.data?.type !== 'onda-offline') return
    const { state, percent } = event.data
    if (state === 'loading' || state === 'failed' || state === 'ready') show(state, percent)
  })
  function status() {
    sw.controller?.postMessage({ type: 'onda-offline-status' })
  }
  sw.addEventListener('controllerchange', status)
  try {
    const reg = await sw.register('/onda-sw.js', { scope: '/', updateViaCache: 'none' })
    if (reg.installing) {
      const worker = reg.installing
      worker.addEventListener('statechange', () => {
        if (worker.state === 'redundant') {
          if (sw.controller) status()
          else show('failed')
        }
      })
    } else if (reg.active) reg.active.postMessage({ type: 'onda-offline-status' })
  } catch {
    if (sw.controller) status()
    else show('failed')
  }
}
