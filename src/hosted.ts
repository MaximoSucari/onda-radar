// Enabled only in the public, self-contained Vite build.
export const hosted = import.meta.env?.MODE === 'hosted'

// Demo navigation is opt-in. It never authorizes a live write.
export const showMode =
  hosted && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('show') === '1'
export const demoPath = (id: string) => '/?show=1&pilot=' + encodeURIComponent(id)
