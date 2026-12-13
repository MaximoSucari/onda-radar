import { useState, type ImgHTMLAttributes } from 'react'
import { conceptUrl } from './campaign.ts'
import { photoFiles, type Entry } from './markets.ts'
import { hosted } from './hosted.ts'

// A network failure must not leave broken media in a presentation.
// Use the other view, then the bundled illustration if the photo files are unavailable.
export function MarketPhoto({
  item,
  detail = false,
  ...props
}: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'onError'> & { item: Entry; detail?: boolean }) {
  const [failed, fail] = useState<string[]>([])
  const [main, life] = photoFiles(item)
  const standard = '/photos/' + main
  const closeup = life
    ? '/photos/' + life
    : hosted
      ? '/demo-assets/' + item.id + '/1.png'
      : standard + '#detail'
  const image = [
    ...(detail ? [closeup] : []),
    standard,
    ...(hosted ? ['/demo-assets/' + item.id + '/0.png'] : []),
  ].find((src) => !failed.includes(src))
  const src = image || conceptUrl(item.slug, detail)
  const crop = src.endsWith('#detail')
  return (
    <img
      {...props}
      src={src}
      alt={props.alt ?? item.title}
      style={crop ? { ...props.style, objectViewBox: 'inset(15%)' } : props.style}
      onError={image ? () => fail((prev) => [...prev, image]) : undefined}
    />
  )
}
