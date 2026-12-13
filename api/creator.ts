import type { IncomingMessage, ServerResponse } from 'node:http'
import { createHash } from 'node:crypto'
import { call, companyName, verifyCompany } from '../server/shift-auth.ts'
import {
  createDraft,
  draftPayload,
  listCampaigns,
  verifyDraft,
  SideShiftError,
  type Auth,
} from '../server/sideshift.ts'
import {
  cookie,
  ideaId,
  init,
  nonce,
  origin,
  post,
  read,
  redirect,
  seal,
  send,
  unseal,
} from '../server/cloud-session.ts'

const redirectUri = origin + '/api/creator'
const scope = ['settings:read', 'campaigns:read', 'campaigns:write']
const pending = 'onda-ss-login'
const key = 'onda-ss'
type Pair = { access: string; refresh: string; expires: number; company: string; session: string }
type Login = { state: string; verifier: string; back: string }
type Ticket = { input: unknown; company: string; session: string }
const info = { connected: true, company: companyName, writable: true }
const digest = (s: string) => createHash('sha256').update(s).digest('base64url')

async function exchange(res: ServerResponse, params: Record<string, string>, company: string, prev?: Pair) {
  const data = await call('token', { method: 'POST', body: new URLSearchParams(params) })
  if (
    !data.access_token ||
    !data.refresh_token ||
    !(data.expires_in > 0) ||
    ((!prev || data.scope) && !scope.every((s) => data.scope?.split(' ').includes(s)))
  )
    throw new SideShiftError(401, 'Faltan permisos para guardar campañas.')
  const pair: Pair = {
    access: data.access_token,
    refresh: data.refresh_token,
    expires: Date.now() + data.expires_in * 1000,
    company,
    session: prev?.session || nonce(),
  }
  await verifyCompany({ scheme: 'oauth', token: pair.access }, company)
  cookie(res, key, pair, 86400)
  return pair
}

async function inspect(auth: Auth, id: string, payload: ReturnType<typeof draftPayload>, reused: boolean) {
  const row = await verifyDraft(auth, id)
  return {
    id,
    name: row.name,
    company: companyName,
    status: row.status,
    verified: row.status === 'draft',
    briefVerified: !!row.brief && row.brief === payload.description,
    hasBrief: !!row.brief,
    reused,
  }
}
async function previous(auth: Auth, payload: ReturnType<typeof draftPayload>) {
  const match = (await listCampaigns(auth)).find((r) => r.name === payload.name)
  return match ? inspect(auth, match.id, payload, true) : undefined
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const { SIDESHIFT_COMPANY_ID: company, SIDESHIFT_CLIENT_ID: client } = process.env
  if (!init(req, res) || !company || !client) return send(res, { error: 'Falta configurar SideShift.' }, 503)
  if (req.method === 'GET') {
    const login = read<Login>(req, pending)
    const p = new URL(req.url || '', origin).searchParams
    cookie(res, pending, null, 0)
    const back = '/?campaign=' + (ideaId(login?.back) || '2b2c18e1b4da')
    try {
      if (!login || !p.get('code') || p.get('state') !== login.state) throw Error()
      await exchange(
        res,
        {
          grant_type: 'authorization_code',
          client_id: client,
          code: p.get('code')!,
          code_verifier: login.verifier,
          redirect_uri: redirectUri,
        },
        company,
      )
      return redirect(res, back + '&shift=connected')
    } catch {
      return redirect(res, back + '&shift=failed')
    }
  }
  const data = await post(req, 'x-onda-shift')
  if (!data) return send(res, { error: 'Solicitud inválida.' }, 403)
  const { action, input } = data
  if (action === 'connect') {
    const state = nonce(),
      verifier = nonce()
    cookie(res, pending, { state, verifier, back: ideaId(data.idea) }, 600)
    return send(res, {
      url:
        'https://app.sideshift.app/api/oauth/v1/authorize?' +
        new URLSearchParams({
          response_type: 'code',
          client_id: client,
          redirect_uri: redirectUri,
          scope: scope.join(' '),
          state,
          code_challenge: digest(verifier),
          code_challenge_method: 'S256',
        }),
    })
  }
  let pair = read<Pair>(req, key)
  if (action === 'disconnect') {
    cookie(res, key, null, 0)
    return send(res, { connected: false })
  }
  if (!pair || pair.company !== company)
    return action === 'status'
      ? send(res, { connected: false })
      : send(res, { error: 'Conectá tu cuenta de SideShift.' }, 401)
  try {
    if (pair.expires < Date.now() + 60000) {
      pair = await exchange(
        res,
        { grant_type: 'refresh_token', client_id: client, refresh_token: pair.refresh },
        company,
        pair,
      )
    }
    if (action === 'status') return send(res, info)
    const auth: Auth = { scheme: 'oauth', token: pair.access }
    if (action === 'check') {
      const payload = draftPayload(input)
      return send(res, (await previous(auth, payload)) || {})
    }
    if (action === 'preview') {
      const payload = draftPayload(input)
      const ticket = seal('ugc-review', { input, company, session: pair.session }, 600)
      return send(res, { ticket, payload, company: companyName })
    }
    if (action !== 'draft') return send(res, {}, 404)
    const request = input as { ticket?: unknown; confirm?: string }
    const review = unseal<Ticket>('ugc-review', request?.ticket)
    if (
      !review ||
      review.session !== pair.session ||
      review.company !== company ||
      request.confirm !== 'draft' ||
      Object.keys(request).length !== 2
    )
      return send(res, { error: 'Revisá el brief antes de guardar.' }, 409)
    const payload = draftPayload(review.input)
    await verifyCompany(auth, company)
    const already = await previous(auth, payload)
    if (already) return send(res, already)
    const created = await createDraft(auth, review.input)
    const receipt = await inspect(auth, created.id, payload, false).catch(() => ({
      id: created.id,
      name: created.name,
      company: companyName,
      status: 'Sin informar',
      verified: false,
      briefVerified: false,
      reused: false,
    }))
    return send(res, receipt)
  } catch (e) {
    if (e instanceof SideShiftError) {
      if (e.status === 401) cookie(res, key, null, 0)
      return send(res, { error: e.message }, e.status)
    }
    return send(res, { error: 'No se pudo comprobar el borrador en SideShift.' }, 502)
  }
}
