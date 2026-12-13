import { showMode } from './hosted.ts'
import cached from '../data/demo-discover.json' with { type: 'json' }
import { Loading } from './loading.tsx'
import { useEffect, useState } from 'react'
import { Search, ArrowUpRight } from 'lucide-react'
import { Modal } from './ui.tsx'
import type { discoverMarkets } from '../server/discover-markets.ts'

type Results = Awaited<ReturnType<typeof discoverMarkets>>
// Descriptive translations only. Always keep the original title visible.
const categories: [RegExp, string][] = [
  [/ぬいぐるみ/, 'Peluche de personaje'],
  [/折りたためる.*キャリー/, 'Carrito plegable'],
  [/傘/, 'Paraguas compacto'],
  [/六角氷/, 'Hielo hexagonal para bebidas'],
  [/撥水スプレー/, 'Aerosol repelente al agua'],
  [/包丁研ぎ/, 'Afilador de cocina'],
  [/コーヒー|ドリップ/, 'Accesorios de café'],
  [/バッグ|リュック/, 'Bolsos y mochilas'],
  [/財布/, 'Billetera'],
  [/まな板/, 'Tabla de cocina'],
  [/シャツ/, 'Indumentaria'],
  [/ペット|猫用|犬用/, 'Mascotas'],
  [/スニーカー|シューズ/, 'Calzado'],
  [/収納/, 'Organización del hogar'],
  [/チェア|テーブル/, 'Muebles'],
  [/枕|布団/, 'Descanso'],
]
export function Discovery() {
  const [open, show] = useState(false)
  const [data, receive] = useState<Results | undefined>(showMode ? (cached as Results) : undefined)
  const [error, fail] = useState(false)
  useEffect(() => {
    if (!open || data) return
    const controller = new AbortController()
    fail(false)
    void fetch('/api/discover', { cache: 'no-store', signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw Error()
        const d: Results = await res.json()
        if (
          !Array.isArray(d.candidates) ||
          !d.candidates.every(
            (c) =>
              /^https:\/\/camp-fire\.jp\/projects\/\d+\/view$/.test(c.url) &&
              c.currency === 'JPY' &&
              c.buyers > 0 &&
              c.amount > 0,
          )
        )
          throw Error()
        receive(d)
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
    return () => controller.abort()
  }, [open, data])
  const products = data?.candidates.flatMap((c) => {
    const label = categories.find(([pattern]) => pattern.test(c.name))?.[1]
    return label ? [{ ...c, label }] : []
  })
  return (
    <>
      <button className="mk-filter mk-scan" onClick={() => show(true)}>
        <Search size={16} />
        Buscar casos nuevos
      </button>
      {open && (
        <Modal title="Nuevas preventas en Japón" close={() => show(false)}>
          <div className="mk-sources">
            {error ? (
              <p role="alert">La fuente no respondió. Cerrá y volvé a intentar.</p>
            ) : !data ? (
              <Loading variant="rows" label="Buscando preventas y revisando precios en CAMPFIRE…" />
            ) : (
              <>
                <p>
                  Campañas para investigar. Se muestra la opción con más apoyos en cada proyecto de producto
                  identificado. Falta revisar qué incluye, si se financió y dónde se puede replicar.
                </p>
                <small>
                  Consulta de {new Date(data.checkedAt).toLocaleString('es-AR')} · Los resultados se pueden
                  reutilizar durante una hora.
                </small>
                {!products?.length && <p>Sin nuevos productos identificables en esta consulta.</p>}
                {products?.map((c) => (
                  <div className="mk-proof" key={c.url}>
                    <strong>{c.label}</strong>
                    <p lang="ja">{c.name}</p>
                    <p>
                      {c.buyers.toLocaleString('es-AR')} apoyos · JPY {c.amount.toLocaleString('es-AR')} · Fin{' '}
                      {c.endDate}
                    </p>
                    <a href={c.url} target="_blank" rel="noreferrer">
                      Revisar campaña <ArrowUpRight size={14} />
                    </a>
                  </div>
                ))}
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
