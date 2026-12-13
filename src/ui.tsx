import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowUpRight, Bookmark, X } from 'lucide-react'
import type { Idea, Evidence } from './catalog.ts'
import { showDate } from './engine.ts'

import { sectors } from './sector-index.ts'

export function Sector({ sector, large = false }: { sector: string; large?: boolean }) {
  const index = sectors.indexOf(sector)
  const n = index === -1 ? 14 : index
  const art = (
    <span
      aria-hidden="true"
      className="sector-art"
      style={{ backgroundPosition: ((n % 4) * 100) / 3 + '% ' + (Math.floor(n / 4) * 100) / 3 + '%' }}
    />
  )
  return large ? <div className="sector-hero">{art}</div> : art
}
export function Picture({ idea, large = false }: { idea: Idea; large?: boolean }) {
  if (idea.business) return <Sector sector={idea.business.sector} large={large} />
  const extra = idea.tile < 0
  return (
    <div
      className={'picture ' + (large ? 'large' : '')}
      role="img"
      aria-label={idea.title + ' · ilustración conceptual'}
    >
      <div
        style={
          extra
            ? {
                backgroundImage: 'url(/estampas.png)',
                aspectRatio: '2',
                backgroundSize: '100% 200%',
                backgroundPosition: 'center ' + (idea.id === 'rayas' ? 'top' : 'bottom'),
              }
            : {
                backgroundPosition: (idea.tile % 2) * 100 + '% ' + Math.floor(idea.tile / 2) * 25 + '%',
              }
        }
      />
    </div>
  )
}
export function BookmarkButton({ saved, act, name }: { saved: boolean; act: () => void; name: string }) {
  const text = (saved ? 'Quitar de guardadas · ' : 'Guardar · ') + name
  return (
    <button
      className={'icon save ' + (saved ? 'saved' : '')}
      title={text}
      aria-label={text}
      aria-pressed={saved}
      onClick={act}
    >
      <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} />
    </button>
  )
}
export function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children} <ArrowUpRight size={14} />
    </a>
  )
}
export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <div className="dialog-body">
        <div className="line">
          <h2>{title}</h2>
          <button className="icon" aria-label="Cerrar" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Sources({ items }: { items: Evidence[] }) {
  return (
    <div className="sources">
      {items.map((e) => (
        <div className="source" key={e.url}>
          <External href={e.url}>{e.source}</External>{' '}
          <small>
            {showDate(e.date)} {e.from === 'rss' ? '· Feed' : e.from === 'manual' ? '· Manual' : ''}
          </small>
          <p>{e.title}</p>
        </div>
      ))}
    </div>
  )
}
export function download(name: string, data: string, type = 'application/json') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
