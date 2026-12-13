import { api as ondaRequest } from './api.ts'
import { useEffect, useState } from 'react'
import { ArrowUpRight, BadgeCheck, Download, FileText } from 'lucide-react'
import { asMarkdown, campaign, campaignKey, networks, type Network, type Settings } from './campaign.ts'
import { hosted } from './hosted.ts'
import { download } from './ui.tsx'
import type { PilotPlan } from './commerce.ts'
import type { Opportunity } from './research.ts'
import './shift-proof.css'

type Props = {
  o: Opportunity
  plan: PilotPlan
  settings?: Settings
  editor?: string
  onEdit?: () => void
  variant?: string | null
}
type Proof = {
  id: string
  checkedAt: string
  platforms: Network[]
  briefHash: string
  company: string
}
const stamp = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' })
function valid(d: Proof) {
  return (
    d?.company === 'Kora Creators' &&
    typeof d.id === 'string' &&
    /^[A-Za-z0-9_-]{1,256}$/.test(d.id) &&
    Number.isFinite(Date.parse(d.checkedAt)) &&
    /^[a-f0-9]{64}$/.test(d.briefHash) &&
    Array.isArray(d.platforms) &&
    d.platforms.length > 0 &&
    d.platforms.every((p) => Object.hasOwn(networks, p))
  )
}

// Compare the *whole* saved script, using all destinations it was originally
// written for. The demo can test just one of those destinations per visit.
function useMatchingScript(o: Opportunity, plan: PilotPlan, proof?: Proof, settings?: Settings) {
  const [match, set] = useState<{ text: string; hash: string }>()
  const text = proof && settings ? campaign(o, settings).brief.trim() : ''
  useEffect(() => {
    if (!text || !crypto.subtle) return
    let active = true
    crypto.subtle
      .digest('SHA-256', new TextEncoder().encode(text))
      .then((bytes) => {
        const hash = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
        if (active) set({ text, hash })
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [text])
  if (!proof) return ''
  if (!proof.platforms.includes(plan.channel)) return 'Otro canal en la demo'
  if (!settings || text !== match?.text) return ''
  return match.hash === proof.briefHash ? 'Mismo guion' : 'Variante local del guion'
}

type BrowserDraft = { text: string; created: string }
const browserKey = (id: string, variant?: string | null) => 'onda:browser-ugc:v1:' + campaignKey(id, variant)
export function readBrowserDraft(id: string, variant?: string | null): BrowserDraft | undefined {
  if (!hosted) return
  try {
    const d = JSON.parse(localStorage.getItem(browserKey(id, variant)) ?? 'null')
    if (typeof d?.text === 'string' && Number.isFinite(Date.parse(d.created))) return d
  } catch {
    /* Storage unavailable. */
  }
}
export function saveBrowserDraft(o: Opportunity, s: Settings, variant?: string | null) {
  if (!hosted) return
  const text = asMarkdown(o, s)
  const existing = readBrowserDraft(o.id, variant)
  if (existing?.text === text) return existing
  const draft = { text, created: new Date().toISOString() }
  try {
    localStorage.setItem(browserKey(o.id, variant), JSON.stringify(draft))
  } catch {
    throw new Error('No se pudo guardar el borrador en este navegador. Podés descargar el brief.')
  }
  return draft
}
function BrowserProof({ o, settings, editor, onEdit, variant }: Props) {
  const [draft, setDraft] = useState(() => readBrowserDraft(o.id, variant))
  useEffect(() => {
    const update = () => setDraft(readBrowserDraft(o.id, variant))
    update()
    window.addEventListener('storage', update)
    return () => window.removeEventListener('storage', update)
  }, [o.id, variant])
  const changed = draft && settings && draft.text !== asMarkdown(o, settings)
  return (
    <div className={'shift-proof' + (draft && !changed ? ' has-proof' : '')}>
      <div className="sp-row">
        <FileText size={16} />
        <strong>UGC · {draft ? 'Borrador en este navegador' : 'Guion de prueba'}</strong>
        {editor && (
          <a href={editor} onClick={onEdit} target="_blank" rel="noreferrer">
            Editar guion <ArrowUpRight size={13} />
          </a>
        )}
      </div>
      <div className="sp-row">
        <span>
          {changed ? 'Cambios sin guardar' : draft ? stamp.format(new Date(draft.created)) : 'Simulación'} ·
          Sin enviar
        </span>
        {draft && (
          <button
            className="link"
            onClick={() => download('Onda-' + o.id + '.md', draft.text, 'text/markdown')}
          >
            <Download size={13} />
            Descargar borrador
          </button>
        )}
      </div>
    </div>
  )
}
export function ShiftProof(props: Props) {
  return hosted ? <BrowserProof {...props} /> : <SideShiftProof {...props} />
}
function SideShiftProof({ o, plan, settings, editor, onEdit }: Props) {
  const [cached, set] = useState<{ idea: string; proof?: Proof; failed?: boolean }>()
  useEffect(() => {
    const abort = new AbortController()
    let revision = 0
    async function refresh() {
      const current = ++revision
      try {
        const response = await ondaRequest('/api/shift/proof/' + o.id, {
          cache: 'no-store',
          redirect: 'error',
          signal: abort.signal,
        })
        if (!response.ok) throw Error()
        const data: Proof = await response.json()
        if (current === revision && !abort.signal.aborted)
          set({ idea: o.id, proof: valid(data) ? data : undefined })
      } catch {
        if (current === revision && !abort.signal.aborted) set({ idea: o.id, failed: true })
      }
    }
    void refresh()
    window.addEventListener('focus', refresh)
    return () => {
      abort.abort()
      window.removeEventListener('focus', refresh)
    }
  }, [o.id])
  const info = cached?.idea === o.id ? cached : undefined
  const proof = info?.proof
  const label = useMatchingScript(o, plan, proof, settings)
  const launch = editor && (
    <a
      href={editor}
      onClick={onEdit}
      target="_blank"
      rel="noreferrer"
      aria-label="Abrir el editor de SideShift"
    >
      {proof ? 'Editar guion' : 'Abrir el editor de SideShift'} <ArrowUpRight size={13} />
    </a>
  )
  return (
    <div className={'shift-proof' + (proof ? ' has-proof' : '')}>
      <div className="sp-row">
        {proof ? <BadgeCheck size={17} /> : <FileText size={16} />}
        <strong>SideShift · {proof ? 'Borrador en Kora Creators' : 'Guion local'}</strong>
        {proof && (
          <a
            href={'https://app.sideshift.app/campaigns/' + encodeURIComponent(proof.id)}
            target="_blank"
            rel="noreferrer"
          >
            Ver campaña <ArrowUpRight size={13} />
          </a>
        )}
      </div>
      {proof ? (
        <div className="sp-row">
          <details>
            <summary>
              Verificado el {stamp.format(new Date(proof.checkedAt))}
              {label ? ' · ' + label : ''}
            </summary>
            <p>
              Última consulta guardada. SideShift confirmó el borrador y el guion para{' '}
              {proof.platforms.map((p) => networks[p]).join(' y ')}. Los creadores y la pauta se simulan en
              Onda.
            </p>
          </details>
          {launch}
        </div>
      ) : (
        <div className="sp-row">
          <span>
            {info?.failed
              ? 'Verificación no disponible'
              : info
                ? 'Sin borrador verificado'
                : 'Buscando comprobante…'}
          </span>
          {launch}
        </div>
      )}
    </div>
  )
}
