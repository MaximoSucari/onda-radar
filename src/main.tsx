import '@fontsource-variable/dm-sans/index.css'
import '@fontsource-variable/manrope/index.css'
import './style.css'
const params = new URLSearchParams(location.search)
if (['store', 'sales', 'pilot', 'tiendas'].some((k) => params.has(k)) || params.get('demo') === 'completa')
  void import('./pilot-app.tsx')
else if (params.get('demo') === 'playa') void import('./beach.tsx')
else if (['catalog', 'campaign', 'shift', 'suppliers', 'demo', 'lab'].some((k) => params.has(k)))
  void import('./usa.tsx')
else void import('./market-hub.tsx')
