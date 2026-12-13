import { api as ondaRequest } from './api.ts'
import { useState, useEffect } from 'react'
import { Link2, RefreshCw, LockKeyhole, ArrowUpRight } from 'lucide-react'
import { Modal } from './ui.tsx'
import { hosted } from './hosted.ts'

export type Connection = { connected: boolean; company?: string; writable?: boolean }
type Counts = {
  campaigns: { count?: number; error?: string }
  submissions: { count?: number; error?: string }
}
export async function shift<T>(path: string, body?: unknown): Promise<T> {
  if (hosted) {
    const action = path.split('?')[0]
    const result = await fetch('/api/creator', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-onda-shift': '1' },
      redirect: 'error',
      cache: 'no-store',
      body: JSON.stringify({ action, input: body, idea: (body as { back?: string })?.back }),
      signal: AbortSignal.timeout(action === 'draft' ? 45000 : 18000),
    }).catch(() => null)
    const data = await result?.json().catch(() => null)
    if (!result?.ok || !data)
      throw Error(data?.error || 'No se pudo consultar SideShift. Tu guion sigue disponible.')
    return data
  }
  const options: RequestInit =
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-onda-shift': '1' },
          body: JSON.stringify(body),
        }
  const res = await ondaRequest('/api/shift/' + path, options).catch(() => {
    throw Error('No se pudo contactar al servidor local.')
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) throw Error(data?.error || 'No se pudo consultar SideShift.')
  return data
}
export function useConnection(enabled = true) {
  const [connection, set] = useState<Connection>()
  const [error, show] = useState('')
  const [loading, setLoading] = useState(false)
  async function run(fn: () => Promise<void>) {
    setLoading(true)
    show('')
    try {
      await fn()
    } catch (e) {
      show((e as Error).message)
    } finally {
      setLoading(false)
    }
  }
  function check() {
    if (!enabled) return
    void run(async () => set(await shift<Connection>('status')))
  }
  useEffect(() => {
    check()
  }, [])
  return {
    connection,
    error,
    loading,
    check,
    connect: (back = '') =>
      run(async () => {
        const { url } = await shift<{ url: string }>('connect', { back })
        if (new URL(url).origin !== 'https://app.sideshift.app')
          throw Error('Destino de autorización inválido.')
        location.assign(url)
      }),
    disconnect: () => run(async () => set(await shift<Connection>('disconnect', {}))),
  }
}
export function ShiftPanel() {
  if (hosted)
    return (
      <section className="card shift-panel">
        <div className="shift-logo">
          <LockKeyhole />
        </div>
        <div className="shift-body">
          <h2>
            Campañas UGC <small>Demo privada</small>
          </h2>
          <p>
            Armá el guion y el presupuesto, guardá el borrador en tu navegador y descargá el brief. Los
            creadores y la pauta se simulan.
          </p>
        </div>
        <div className="shift-buttons">
          <a href="/?demo=campana">
            Preparar campaña <ArrowUpRight size={14} />
          </a>
        </div>
      </section>
    )
  return <AccountPanel />
}
function AccountPanel() {
  const { connection, error, loading, connect, check, disconnect } = useConnection()
  const [counts, setCounts] = useState<Counts>()
  const [issue, setIssue] = useState('')
  const [confirm, setConfirm] = useState(false)
  const linked = connection?.connected
  useEffect(() => {
    if (!linked) return
    let active = true
    void shift<Counts>('summary')
      .then((s) => {
        if (active) setCounts(s)
      })
      .catch((e) => {
        if (active) setIssue(e.message)
      })
    return () => {
      active = false
    }
  }, [linked, connection])
  const feedback = new URLSearchParams(location.search).get('shift')
  return (
    <section className="card shift-panel">
      <div className="shift-logo">
        <Link2 />
      </div>
      <div className="shift-body">
        <h2>
          SideShift{' '}
          <small>{linked ? 'Kora Creators · Conectada' : loading ? 'Verificando…' : 'Sin conexión'}</small>
        </h2>
        {linked ? (
          <>
            <p>
              {connection.writable ? 'Solo se guardan borradores privados.' : 'Lectura de cuenta.'} Sin
              invitaciones, pagos ni publicaciones.
            </p>
            {counts && (
              <small>
                Últimas consultas, hasta 25 por lista ·{' '}
                {counts.campaigns.error ||
                  counts.campaigns.count + (counts.campaigns.count === 1 ? ' campaña' : ' campañas')}{' '}
                ·{' '}
                {counts.submissions.error ||
                  counts.submissions.count + (counts.submissions.count === 1 ? ' entrega' : ' entregas')}
              </small>
            )}
          </>
        ) : (
          <p>
            Elegí Kora Creators en SideShift. Onda comprueba la empresa y permite guardar borradores privados.
            No accede a otras marcas.
          </p>
        )}
        {(error || issue || (!linked && feedback && feedback !== 'connected' && feedback !== 'panel')) && (
          <p className="warn" role="alert">
            {error ||
              issue ||
              'No se completó la autorización. Elegí solo Kora Creators y revisá los permisos.'}
          </p>
        )}
      </div>
      <div className="shift-buttons">
        {linked ? (
          <>
            <a href="https://app.sideshift.app/campaigns" target="_blank" rel="noreferrer">
              Ver campañas <ArrowUpRight size={14} />
            </a>
            <button
              className="icon"
              disabled={loading}
              onClick={() => {
                setIssue('')
                check()
              }}
              title="Actualizar SideShift"
              aria-label="Actualizar SideShift"
            >
              <RefreshCw size={16} />
            </button>
            <button className="outline" disabled={loading} onClick={() => setConfirm(true)}>
              Desconectar
            </button>
          </>
        ) : (
          <button className="primary" disabled={loading} onClick={() => void connect()}>
            <LockKeyhole size={16} />
            Conectar SideShift
          </button>
        )}
      </div>
      {confirm && (
        <Modal title="Desconectar SideShift" close={() => setConfirm(false)}>
          <p>Onda dejará de consultar la cuenta. Tus borradores seguirán guardados en Kora Creators.</p>
          <button className="button" onClick={() => setConfirm(false)}>
            Cancelar
          </button>{' '}
          <button
            className="primary"
            onClick={() => {
              setConfirm(false)
              void disconnect()
            }}
          >
            Desconectar cuenta
          </button>
        </Modal>
      )}
    </section>
  )
}
