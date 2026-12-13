import { Sun } from 'lucide-react'
import type { Opportunity } from './research.ts'
import { Photo } from './launch.tsx'
export function Art({ o, life = false }: { o: Opportunity; life?: boolean }) {
  return o.en === 'Family Handoff Board' ? (
    <img
      className="pf-art"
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
