import { createHash } from 'node:crypto'

export type Auth = { scheme: 'oauth' | 'key'; token: string }
export type Campaign = { id: string; name: string; status: string }
export type Submission = {
  id: string
  programId: string
  programName: string
  status: string
  submittedAt: string
}
export class SideShiftError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'SideShiftError'
    this.status = status
  }
}

const base = 'https://app.sideshift.app/api/oauth/v1/'
const limit = 25
const scopes = {
  campaigns: 'campaigns:read',
  'video-submissions': 'video-submissions:read',
  draft: 'campaigns:write',
} as const

function invalid(message: string): never {
  throw new SideShiftError(400, message)
}
function malformed(message = 'SideShift devolvió una respuesta inválida.'): never {
  throw new SideShiftError(502, message)
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && !!value && !Array.isArray(value)
}
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

function date(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    invalid('Usá una fecha válida en formato AAAA-MM-DD.')
  return value
}

// This allowlist is the sole path from a local proposal to the SideShift request.
// SideShift defaults to active, and extra fields can create jobs or turn on messages.
const draftFields = new Set(['name', 'startsAt', 'endsAt', 'platforms', 'brief', 'minPosts'])
export function draftPayload(input: unknown) {
  if (!record(input) || Object.keys(input).some((k) => !draftFields.has(k)))
    invalid('La solicitud debe contener solo los datos del borrador.')
  const name = text(input.name)
  if (!name || name.length > 180 || /[\u0000-\u001f\u007f]/.test(name))
    invalid('Usá un nombre de campaña de hasta 180 caracteres en una sola línea.')
  const startsAt = date(input.startsAt)
  const endsAt = input.endsAt === undefined ? undefined : date(input.endsAt)
  if (endsAt && endsAt < startsAt) invalid('La fecha de cierre debe ser igual o posterior al inicio.')
  const { platforms, minPosts, brief } = input
  if (
    !Array.isArray(platforms) ||
    !platforms.length ||
    platforms.length > 3 ||
    new Set(platforms).size !== platforms.length ||
    !Array.from(platforms).every(
      (p) => typeof p === 'string' && ['tiktok', 'instagram', 'youtube'].includes(p),
    )
  )
    invalid('Elegí TikTok, Instagram o YouTube sin repetir plataformas.')
  if (
    minPosts !== undefined &&
    (typeof minPosts !== 'number' || !Number.isInteger(minPosts) || minPosts < 1 || minPosts > 100)
  )
    invalid('Indicá de 1 a 100 publicaciones por creador.')
  if (
    brief !== undefined &&
    (typeof brief !== 'string' ||
      !brief.trim() ||
      brief.length > 8000 ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(brief))
  )
    invalid('Escribí un brief de hasta 8000 caracteres.')
  return {
    name,
    status: 'draft' as const,
    startsAt,
    ...(endsAt && { endsAt }),
    requirements: {
      platforms: [...platforms] as string[],
      ...(minPosts !== undefined && { minPosts }),
      ...(brief !== undefined && { contentGuidelines: brief.trim() }),
    },
    paymentStructure: { type: 'fixed' as const, analyticsOnly: true as const },
  }
}
function remoteError(status: number, scope: string): never {
  const messages: Record<number, string> = {
    400: 'SideShift rechazó los datos. Revisá el nombre, las fechas y los requisitos.',
    401: 'SideShift no reconoció las credenciales. Volvé a conectar la cuenta.',
    402: 'SideShift requiere una suscripción activa de la empresa.',
    403: 'SideShift denegó el acceso. Revisá el permiso ' + scope + ' y tu rol en la empresa.',
    404: 'SideShift no encontró el recurso en esta cuenta.',
    409: 'SideShift detectó un conflicto con una solicitud previa. Revisá los borradores antes de continuar.',
    429: 'Se alcanzó el límite de consultas de SideShift. Esperá unos minutos.',
  }
  if (Object.hasOwn(messages, status)) throw new SideShiftError(status, messages[status])
  throw new SideShiftError(502, 'SideShift respondió con HTTP ' + status + '.')
}

async function request(
  auth: Auth,
  operation: 'campaigns' | 'video-submissions' | ReturnType<typeof draftPayload>,
  campaignId?: string,
  status?: 'draft' | 'active',
) {
  const token = text(auth?.token)
  if (!token || /\s/.test(token) || !['oauth', 'key'].includes(auth?.scheme)) remoteError(401, '')
  const headers: Record<string, string> =
    auth.scheme === 'key' ? { 'x-api-key': token } : { Authorization: 'Bearer ' + token }
  const write = typeof operation !== 'string'
  const path = write
    ? 'campaigns'
    : campaignId
      ? 'campaigns/' + encodeURIComponent(campaignId)
      : operation + '?limit=' + limit + (status ? '&status=' + status : '')
  const body = write ? JSON.stringify(operation) : undefined
  if (body) {
    headers['Content-Type'] = 'application/json'
    // Identical reviewed drafts have identical request keys, including after a timeout.
    headers['Idempotency-Key'] = 'onda-' + createHash('sha256').update(body).digest('hex')
  }
  const response = await fetch(base + path, {
    method: write ? 'POST' : 'GET',
    headers,
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  }).catch(() => {
    throw new SideShiftError(
      502,
      write
        ? 'No se pudo confirmar el borrador. Revisá las campañas en SideShift antes de repetir la operación.'
        : 'No se pudo conectar con SideShift.',
    )
  })
  if (!response.ok) remoteError(response.status, scopes[write ? 'draft' : operation])
  const value: unknown = await response.json().catch(() => null)
  if (!record(value) || !('data' in value) || value.error) malformed()
  return value.data
}
function publicFields<T>(row: T, auth: Auth): T {
  if (JSON.stringify(row).includes(auth.token.trim())) malformed()
  return row
}
export async function listCampaigns(auth: Auth): Promise<Campaign[]> {
  const data = await request(auth, 'campaigns')
  if (!Array.isArray(data)) malformed()
  return data.slice(0, limit).map((entry) => {
    if (!record(entry) || !text(entry.id))
      malformed('SideShift devolvió una campaña sin identificador válido.')
    const id = text(entry.id)
    return publicFields(
      { id, name: text(entry.name) || id, status: text(entry.status) || 'Sin informar' },
      auth,
    )
  })
}
const validId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(id)
export async function inspectDraft(auth: Auth, id: string): Promise<Campaign & { brief?: string }> {
  if (!validId(id)) invalid('El identificador de campaña no es válido.')
  const data = await request(auth, 'campaigns', id)
  if (!record(data) || data.id !== id) malformed()
  const brief = record(data.requirements) ? text(data.requirements.contentGuidelines) : ''
  return publicFields(
    { id, name: text(data.name) || id, status: text(data.status) || 'Sin informar', ...(brief && { brief }) },
    auth,
  )
}
// The detail endpoint can omit status. The two filtered lists give independent
// checks of the same ID. An empty or ambiguous result stays unverified.
export async function verifyDraft(auth: Auth, id: string) {
  const row = await inspectDraft(auth, id)
  if (row.status !== 'Sin informar') return row
  const matches = async (status: 'draft' | 'active') => {
    const list = await request(auth, 'campaigns', undefined, status)
    if (!Array.isArray(list)) malformed()
    return list.some((item) => record(item) && item.id === id)
  }
  try {
    const [draft, active] = await Promise.all([matches('draft'), matches('active')])
    if (draft !== active) row.status = draft ? 'draft' : 'active'
  } catch {
    /* A missing status is not proof of a draft. */
  }
  return row
}
export async function listSubmissions(auth: Auth): Promise<Submission[]> {
  const data = await request(auth, 'video-submissions')
  if (!record(data) || data.success === false || !Array.isArray(data.submissions)) malformed()
  return data.submissions.slice(0, limit).map((item) => {
    if (!record(item) || !text(item.id)) malformed('SideShift devolvió una entrega sin identificador válido.')
    const programId = text(item.programId)
    const submittedAt = text(item.submittedAt)
    return publicFields(
      {
        id: text(item.id),
        programId,
        programName: text(item.programName) || programId || 'Sin campaña',
        status: text(item.displayStatus) || text(item.status) || 'Sin informar',
        submittedAt: Number.isFinite(Date.parse(submittedAt)) ? submittedAt : '',
      },
      auth,
    )
  })
}
export async function createDraft(auth: Auth, input: unknown) {
  const payload = draftPayload(input)
  const data = await request(auth, payload)
  if (
    !record(data) ||
    !validId(data.id) ||
    (data.status !== undefined && data.status !== 'draft') ||
    (Array.isArray(data.strippedKeys) && data.strippedKeys.length) ||
    data.marketplaceJob ||
    data.sideChat
  )
    malformed(
      'SideShift no confirmó el borrador completo. Revisá la campaña en tu cuenta antes de repetir la operación.',
    )
  return publicFields({ id: text(data.id), name: payload.name, status: payload.status }, auth)
}

// Keep the original read-only demo's public shape and HTTP error messages.
export async function sideShift(): Promise<{ configured: boolean; campaigns: Campaign[] }> {
  const token = process.env.SIDESHIFT_API_KEY?.trim()
  if (!token) return { configured: false, campaigns: [] }
  try {
    return { configured: true, campaigns: await listCampaigns({ scheme: 'key', token }) }
  } catch (error) {
    if (error instanceof SideShiftError && error.status < 500)
      throw new Error('SideShift respondió con HTTP ' + error.status + '.')
    throw error
  }
}
