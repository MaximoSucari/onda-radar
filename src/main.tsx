import './offline.ts'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource-variable/manrope/index.css'
import './style.css'

const params = new URLSearchParams(location.search)
if (import.meta.env.MODE === 'hosted' && params.get('show') === '1') {
  // Keep the walkthrough isolated, including links to the shop and dashboard.
  if (params.has('sell')) {
    params.set('pilot', params.get('sell')!)
    params.delete('sell')
    location.replace('/?' + params)
  }
  document.addEventListener(
    'click',
    (event) => {
      const a = event.target instanceof Element && event.target.closest('a')
      if (!a || a.hasAttribute('data-live') || !a.href || a.download) return
      const u = new URL(a.href, location.href)
      if (u.origin !== location.origin || u.pathname !== '/') return
      u.searchParams.set('show', '1')
      a.href = u.href
    },
    true,
  )
}
const initial = document.getElementById('onda-initial')
const pilot =
  ['store', 'sales', 'pilot', 'tiendas'].some((k) => params.has(k)) || params.get('demo') === 'completa'
const catalog = ['catalog', 'campaign', 'shift', 'suppliers', 'demo', 'lab'].some((k) => params.has(k))

// Start the selected entry chunk immediately. The static shell remains until React commits.
if (initial) {
  initial.dataset.layout = pilot
    ? params.has('store')
      ? 'store'
      : 'pilot'
    : params.has('sell') && !catalog
      ? 'merchant'
      : params.has('campaign')
        ? 'campaign'
        : 'ranking'
}

const app = pilot
  ? import('./pilot-app.tsx')
  : params.get('demo') === 'playa'
    ? import('./beach.tsx')
    : catalog
      ? import('./usa.tsx')
      : import('./market-hub.tsx')

void app.catch((error) => {
  console.error(error)
  if (!initial?.isConnected) return
  const notice = document.createElement('p')
  notice.textContent = 'No pudimos abrir Onda. Revisá la conexión y volvé a intentar.'
  const retry = document.createElement('button')
  retry.className = 'primary'
  retry.textContent = 'Reintentar'
  retry.addEventListener('click', () => location.reload())
  initial.className = 'ol-failed'
  initial.setAttribute('role', 'alert')
  initial.replaceChildren(notice, retry)
})
