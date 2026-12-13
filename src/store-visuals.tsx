import { Sun } from 'lucide-react'
import { useState } from 'react'
import current from '../data/ultimo-informe.json' with { type: 'json' }
import archive from '../data/archivo-usa.json' with { type: 'json' }
import { MarketPhoto } from './market-photo.tsx'
import { marketEntry } from './markets.ts'
import { Sector } from './ui.tsx'
import type { Opportunity } from './research.ts'
import { Photo } from './launch.tsx'

type Subject = Pick<Opportunity, 'id' | 'en' | 'title' | 'sector'>
type CatalogImageProps = {
  ideaId: string
  src?: string
  detail?: boolean
  alt: string
  o?: Subject
  placement: 'store' | 'badge' | 'gallery'
}

// The PNGs in a hosted or Vendure catalog can lag behind a cached listing.
// Fall back to the same local art used by the campaign editor.
export function CatalogImage({ ideaId, src, detail = false, alt, o, placement }: CatalogImageProps) {
  const entry = marketEntry(ideaId)
  const source = src
  const [failed, setFailed] = useState('')
  if (entry)
    return (
      <MarketPhoto
        item={entry}
        alt={alt}
        detail={detail}
        className={placement === 'store' ? 'pf-art' : undefined}
      />
    )
  if (source && failed !== source)
    return (
      <img
        className={placement === 'store' ? 'pf-art' : undefined}
        src={source}
        alt={alt}
        onError={() => setFailed(source)}
      />
    )
  const subject =
    o ?? current.ideas.find((x) => x.id === ideaId) ?? archive.ideas.find((x) => x.id === ideaId)
  let picture = subject ? <Photo o={subject} detail={detail} /> : <Sun aria-label={alt} />
  if (subject?.en === 'Family Handoff Board' && src?.startsWith('/demo-assets/')) {
    picture = <Art o={subject} life={detail} />
  } else if (
    detail &&
    archive.ideas.some((item) => item.id === ideaId) &&
    subject?.en !== 'Family Handoff Board'
  ) {
    picture = (
      <div className="mock-fallback">
        <Sector sector={subject?.sector ?? ''} />
      </div>
    )
  }
  if (placement === 'store') return picture
  const badge = placement === 'badge'
  return (
    <span
      style={{
        display: 'grid',
        placeItems: 'center',
        position: 'relative',
        overflow: 'hidden',
        borderRadius: 8,
        flex: 'none',
        width: badge ? 40 : '100%',
        height: badge ? 44 : 'clamp(125px, 28vh, 280px)',
        background: '#f4f6f9',
      }}
    >
      {picture}
    </span>
  )
}
export function Art({ o, life = false }: { o: Subject; life?: boolean }) {
  return o.en === 'Family Handoff Board' ? (
    <CatalogImage
      placement="store"
      ideaId={o.id}
      o={o}
      src={life ? '/relay-life.png' : '/relay.png'}
      alt={life ? 'A parent moving a task card on the board' : 'Magnetic family board on a refrigerator'}
    />
  ) : (
    <Photo o={o} detail={life} />
  )
}
export function Wordmark({ brand }: { brand: string }) {
  return (
    <div className="pf-logo" lang="en">
      {brand.toLowerCase()}
      <Sun aria-hidden size={25} />
    </div>
  )
}
