import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, writeFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { SideShiftError, type Auth } from './sideshift.ts'

const issuer = 'https://app.sideshift.app'
const base = issuer + '/api/oauth/v1/'
export const companyName = 'Kora Creators'
const scopes = ['campaigns:read', 'campaigns:write', 'video-submissions:read', 'settings:read']
const opaque = () => randomBytes(32).toString('base64url')
const sha = (s: string) => createHash('sha256').update(s).digest('base64url')
type Client = { id: string; registrationToken: string; redirect: string }
type Tokens = {
  client: string
  access: string
  refresh: string
  expires: number
  scope: string
  companyId: string
}
type Pending = {
  state: string
  verifier: string
  origin: string
  client: Client
  until: number
  back: string
}
const fail = (status: number, message: string): never => {
  throw new SideShiftError(status, message)
}
export async function privateSave(file: string, value: unknown) {
  const tmp = file + '.' + opaque() + '.tmp'
  await writeFile(tmp, JSON.stringify(value), { mode: 0o600, flag: 'wx' })
  await rename(tmp, file)
}
export async function privateRead<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return
    throw new SideShiftError(500, 'No se pudo leer la conexión local.')
  }
}

export async function call(path: string, options: RequestInit) {
  const res = await fetch(base + path, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  }).catch(() => fail(502, 'No se pudo contactar a SideShift. Probá otra vez.'))
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 402) fail(402, 'SideShift requiere una suscripción activa para esta empresa.')
    if (res.status === 403) fail(403, 'SideShift necesita permiso para consultar el perfil de Kora Creators.')
    if (res.status === 401 || body?.error === 'invalid_grant')
      fail(401, 'Volvé a conectar SideShift para renovar el acceso.')
    fail(502, 'SideShift no pudo completar la conexión. Revisá los permisos de Kora Creators.')
  }
  if (!body || typeof body !== 'object') fail(502, 'SideShift devolvió una respuesta incompleta.')
  return body
}

export async function verifyCompany(auth: Auth, expected?: string): Promise<string> {
  const result = await call('company', {
    headers:
      auth.scheme === 'oauth' ? { Authorization: 'Bearer ' + auth.token } : { 'x-api-key': auth.token },
  })
  const { id, name } = result.data ?? {}
  if (
    typeof id !== 'string' ||
    !id.trim() ||
    typeof name !== 'string' ||
    name.trim().toLowerCase() !== companyName.toLowerCase() ||
    (expected && expected !== id)
  )
    fail(403, 'Empresa incorrecta. Onda solo admite Kora Creators. Volvé a conectar con esa cuenta.')
  return id
}

export function createShiftSession(dir = '.onda/shift') {
  const grantFile = join(dir, 'grant.json'),
    pinFile = join(dir, 'company.json')
  const pending = new Map<string, Pending>()
  let renewal: Promise<Tokens> | undefined
  async function setup() {
    await mkdir(dir, { recursive: true, mode: 0o700 })
  }
  async function begin(origin: string, back = '') {
    await setup()
    if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) fail(403, 'Origen local no válido.')
    const redirect = origin + '/oauth/callback'
    const clientFile = join(dir, 'client-' + sha(redirect).slice(0, 12) + '.json')
    let client = await privateRead<Client>(clientFile)
    if (!client) {
      const data = await call('register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: 'Onda · Kora Creators',
          redirect_uris: [redirect],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          scope: scopes.join(' '),
          token_endpoint_auth_method: 'none',
        }),
      })
      if (!data.client_id || !data.registration_access_token)
        fail(502, 'No se pudo registrar la aplicación local.')
      client = { id: data.client_id, registrationToken: data.registration_access_token, redirect }
      await privateSave(clientFile, client)
    }
    const verifier = opaque(),
      state = opaque(),
      cookie = opaque()
    for (const [k, v] of pending) if (v.until < Date.now()) pending.delete(k)
    pending.set(cookie, {
      state,
      verifier,
      origin,
      client,
      until: Date.now() + 600000,
      back: /^[a-f0-9]{12}$/.test(back) ? back : '',
    })
    const search = new URLSearchParams({
      response_type: 'code',
      client_id: client.id,
      redirect_uri: redirect,
      scope: scopes.join(' '),
      state,
      code_challenge: sha(verifier),
      code_challenge_method: 'S256',
    })
    return { url: base + 'authorize?' + search, cookie }
  }
  async function exchange(params: Record<string, string>, old?: Tokens): Promise<Tokens> {
    const data = await call('token', { method: 'POST', body: new URLSearchParams(params) })
    const scope = data.scope ?? old?.scope
    if (
      typeof data.access_token !== 'string' ||
      !data.access_token ||
      typeof data.refresh_token !== 'string' ||
      !data.refresh_token ||
      !(Number(data.expires_in) > 0) ||
      typeof scope !== 'string' ||
      !scope.split(' ').includes('settings:read')
    )
      fail(403, 'Revisá los permisos para identificar tu empresa en SideShift.')
    const pin = await privateRead<string>(pinFile)
    if (pin && old && pin !== old.companyId) fail(403, 'La empresa vinculada no coincide.')
    const companyId = await verifyCompany(
      { scheme: 'oauth', token: data.access_token },
      pin || old?.companyId,
    )
    const pair = {
      client: params.client_id,
      access: data.access_token,
      refresh: data.refresh_token,
      expires: Date.now() + Number(data.expires_in) * 1000,
      scope,
      companyId,
    }
    if (!pin) await privateSave(pinFile, companyId)
    await privateSave(grantFile, pair)
    return pair
  }
  async function finish(origin: string, query: URLSearchParams, cookie: string) {
    const tx = pending.get(cookie)
    if (!tx || tx.origin !== origin || query.get('state') !== tx.state || tx.until < Date.now())
      throw new SideShiftError(403, 'Sesión de autorización inválida.')
    pending.delete(cookie)
    const code = query.get('code')
    if (!code || query.get('iss') !== issuer) throw new SideShiftError(403, 'No se aprobó la conexión.')
    await exchange({
      grant_type: 'authorization_code',
      client_id: tx.client.id,
      code,
      redirect_uri: tx.client.redirect,
      code_verifier: tx.verifier,
    })
    return tx.back
  }
  async function credentials(): Promise<{ auth: Auth; scope: string[]; companyId: string }> {
    let pair = await privateRead<Tokens>(grantFile)
    if (!pair) throw new SideShiftError(401, 'Conectá Kora Creators con SideShift.')
    if (pair.expires <= Date.now() + 60000) {
      renewal ??= exchange(
        { grant_type: 'refresh_token', client_id: pair.client, refresh_token: pair.refresh },
        pair,
      ).finally(() => {
        renewal = undefined
      })
      pair = await renewal
    }
    const pin = await privateRead<string>(pinFile)
    if (!pin || pair.companyId !== pin) fail(403, 'La identidad de la empresa debe verificarse de nuevo.')
    const auth: Auth = { scheme: 'oauth', token: pair.access }
    await verifyCompany(auth, pin)
    return { auth, scope: pair.scope.split(' '), companyId: pair.companyId }
  }
  async function status() {
    const pair = await privateRead<Tokens>(grantFile)
    if (!pair) return { connected: false }
    const { auth, scope } = await credentials()
    return {
      connected: true,
      company: companyName,
      method: auth.scheme,
      writable: scope.includes('campaigns:write') && scope.includes('campaigns:read'),
    }
  }
  async function disconnect() {
    pending.clear()
    const pair = await privateRead<Tokens>(grantFile)
    if (!pair) return
    const r = await fetch(base + 'revoke', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({
        client_id: pair.client,
        token: pair.refresh,
        token_type_hint: 'refresh_token',
      }),
    })
    if (!r.ok) fail(502, 'SideShift no confirmó la desconexión.')
    await unlink(grantFile)
    pending.clear()
  }
  // Rotating refresh tokens and disconnects must be serialized in this local single-server app.
  let queue: Promise<void> = Promise.resolve()
  function serial<A extends unknown[], T>(fn: (...a: A) => Promise<T>) {
    return (...a: A) => {
      const action = queue.then(() => fn(...a))
      queue = action.then(
        () => {},
        () => {},
      )
      return action
    }
  }
  return {
    begin: serial(begin),
    finish: serial(finish),
    credentials: serial(credentials),
    status: serial(status),
    disconnect: serial(disconnect),
  }
}
