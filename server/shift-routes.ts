import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import {
  createDraft,
  draftPayload,
  verifyDraft,
  listCampaigns,
  listSubmissions,
  SideShiftError,
} from './sideshift.ts'
import { proofIdea, readShiftProof, recordShiftProof, receiptPath } from './shift-proof.ts'
import { companyName, createShiftSession, privateRead, privateSave } from './shift-auth.ts'

type Send = (r: ServerResponse, value: unknown, status?: number) => void
async function parse(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 35000) throw new SideShiftError(413, 'La propuesta es demasiado larga.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  } catch {
    throw new SideShiftError(400, 'Formato de propuesta inválido.')
  }
}

export function shiftRoutes(send: Send, dir = '.onda/shift') {
  const session = createShiftSession(dir)
  async function receipt(
    auth: Parameters<typeof verifyDraft>[0],
    id: string,
    payload: ReturnType<typeof draftPayload>,
    reused: boolean,
    companyId: string,
    idea?: string,
  ) {
    const inspected = await verifyDraft(auth, id).catch(() => null)
    if (idea && inspected) {
      // A local cache failure must never trigger a retry of a remote write.
      await recordShiftProof(dir, companyId, idea, payload, inspected, !reused).catch(() => {})
    }
    return {
      id,
      name: payload.name,
      company: companyName,
      status: inspected?.status || 'Sin informar',
      verified: inspected?.status === 'draft',
      briefVerified: !!inspected?.brief && inspected.brief === payload.requirements.contentGuidelines,
      reused,
    }
  }
  const reviews = new Map<string, { input: unknown; companyId: string; expires: number; idea?: string }>()
  const working = new Set<string>()
  const cookie = 'onda_ss_state'
  return async function handler(req: IncomingMessage, res: ServerResponse, url: URL) {
    res.setHeader('Cache-Control', 'no-store')
    const origin = 'http://' + req.headers.host
    const path = url.pathname
    if (path === '/oauth/callback' && req.method === 'GET') {
      const id =
        req.headers.cookie
          ?.split(/; */)
          .find((c) => c.startsWith(cookie + '='))
          ?.slice(cookie.length + 1) || ''
      let target = '/?shift=failed'
      try {
        const back = await session.finish(origin, url.searchParams, id)
        target = '/?shift=connected' + (back ? '&campaign=' + back : '')
      } catch (e) {
        if (e instanceof SideShiftError) target = '/?shift=' + encodeURIComponent(e.message)
      }
      res
        .writeHead(303, {
          Location: target,
          'Set-Cookie': cookie + '=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/oauth/callback',
        })
        .end()
      return
    }
    try {
      if (req.method === 'GET') {
        const proof = /^\/api\/shift\/proof\/([a-f0-9]{12})$/.exec(path)
        if (proof) return send(res, await readShiftProof(dir, proof[1]))
        if (path === '/api/shift/status') return send(res, await session.status())
        if (path === '/api/shift/summary') {
          const { auth } = await session.credentials()
          const [campaigns, submissions] = await Promise.allSettled([
            listCampaigns(auth),
            listSubmissions(auth),
          ])
          const result = (r: PromiseSettledResult<unknown[]>) =>
            r.status === 'fulfilled'
              ? { count: r.value.length }
              : { error: r.reason instanceof SideShiftError ? r.reason.message : 'No se pudo consultar.' }
          return send(res, { campaigns: result(campaigns), submissions: result(submissions) })
        }
        return send(res, {}, 404)
      }
      if (req.method !== 'POST') return send(res, {}, 405)
      if (
        req.headers.origin !== origin ||
        req.headers['x-onda-shift'] !== '1' ||
        req.headers['content-type'] !== 'application/json'
      )
        return send(res, {}, 403)
      const data = await parse(req)
      if (path === '/api/shift/connect') {
        const tx = await session.begin(origin, data?.back)
        res.setHeader(
          'Set-Cookie',
          cookie + '=' + tx.cookie + '; Max-Age=600; HttpOnly; SameSite=Lax; Path=/oauth/callback',
        )
        return send(res, { url: tx.url })
      }
      if (path === '/api/shift/disconnect') {
        reviews.clear()
        await session.disconnect()
        return send(res, { connected: false })
      }
      if (path === '/api/shift/check') {
        const payload = draftPayload(data)
        const pin = await privateRead<string>(join(dir, 'company.json'))
        if (!pin) return send(res, {})
        const previous = await privateRead<{ id: string }>(receiptPath(dir, pin, payload))
        if (!previous) return send(res, {})
        const { auth, companyId } = await session.credentials()
        if (companyId !== pin) throw new SideShiftError(403, 'La empresa vinculada cambió.')
        return send(res, await receipt(auth, previous.id, payload, true, companyId, proofIdea(url)))
      }
      if (path === '/api/shift/preview') {
        const payload = draftPayload(data)
        const { companyId, scope } = await session.credentials()
        if (!scope.includes('campaigns:write') || !scope.includes('campaigns:read'))
          throw new SideShiftError(403, 'Falta permiso para guardar y verificar el borrador.')
        const ticket = randomBytes(32).toString('hex')
        for (const [key, r] of reviews) if (r.expires < Date.now()) reviews.delete(key)
        reviews.set(ticket, { companyId, input: data, idea: proofIdea(url), expires: Date.now() + 600000 })
        return send(res, { ticket, payload, company: companyName })
      }
      if (path !== '/api/shift/draft') return send(res, {}, 404)
      const review = reviews.get(data?.ticket)
      if (
        !review ||
        review.expires < Date.now() ||
        data?.confirm !== 'draft' ||
        Object.keys(data).length !== 2
      )
        throw new SideShiftError(409, 'Revisá otra vez el borrador antes de guardarlo.')
      reviews.delete(data.ticket)
      const { auth, companyId, scope } = await session.credentials()
      if (!scope.includes('campaigns:write') || !scope.includes('campaigns:read'))
        throw new SideShiftError(403, 'Falta permiso para guardar y verificar el borrador.')
      if (companyId !== review.companyId)
        throw new SideShiftError(403, 'Cambió la cuenta de la vista previa.')
      const payload = draftPayload(review.input)
      const file = receiptPath(dir, companyId, payload)
      if (working.has(file)) throw new SideShiftError(409, 'Ya se está guardando este borrador.')
      working.add(file)
      try {
        const previous = await privateRead<{ id: string }>(file)
        const { id } = previous ?? (await createDraft(auth, review.input))
        if (!previous) await privateSave(file, { id })
        return send(res, await receipt(auth, id, payload, !!previous, companyId, review.idea))
      } finally {
        working.delete(file)
      }
    } catch (e) {
      if (e instanceof SideShiftError) return send(res, { error: e.message }, e.status)
      return send(res, { error: 'No se pudo verificar la conexión de SideShift.' }, 502)
    }
  }
}
