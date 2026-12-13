const gallery = document.querySelector('figure')
const photos = gallery.querySelectorAll('.photos img')
const thumbnails = gallery.querySelectorAll('.thumbnail')
const [previous, next] = gallery.querySelectorAll('.arrow')
let active = 0

function show(index) {
  active = (index + photos.length) % photos.length
  photos.forEach((photo, i) => {
    photo.hidden = i !== active
    thumbnails[i].setAttribute('aria-pressed', String(i === active))
  })
}

thumbnails.forEach((button, index) => button.addEventListener('click', () => show(index)))
previous.addEventListener('click', () => show(active - 1))
next.addEventListener('click', () => show(active + 1))
gallery.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  show(active + (event.key === 'ArrowRight' ? 1 : -1))
  thumbnails[active].focus({ preventScroll: true })
})

let start
const frame = gallery.querySelector('.photos')
frame.addEventListener(
  'touchstart',
  (event) => {
    start = event.touches.length === 1 ? event.touches[0] : undefined
  },
  { passive: true },
)
frame.addEventListener(
  'touchend',
  (event) => {
    if (!start) return
    const end = event.changedTouches[0]
    const dx = end.clientX - start.clientX
    const dy = end.clientY - start.clientY
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) show(active + (dx < 0 ? 1 : -1))
    start = undefined
  },
  { passive: true },
)
