import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { unlink } from 'node:fs/promises'
import { companyName, privateRead, privateSave } from './shift-auth.ts'
import type { draftPayload, verifyDraft } from './sideshift.ts'
import { angles, networks, type Network } from '../src/campaign.ts'
import { suggestBrief, type Angle } from '../src/brief.ts'
import { lookup } from './supply.ts'

type Payload = ReturnType<typeof draftPayload>
type Inspection = Awaited<ReturnType<typeof verifyDraft>>
type Evidence = {
  id: string
  checkedAt: string
  platforms: Network[]
  briefHash: string
  receipt: string
}
const digest = (v: string) => createHash('sha256').update(v).digest('hex')
const validHash = (value: string) => /^[a-f0-9]{64}$/.test(value)
const validId = (value: string) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,256}$/.test(value)
const proofFile = (dir: string, company: string, idea: string) =>
  join(dir, 'proof-' + digest(JSON.stringify([company, idea])) + '.json')
// The visible brief mirrors the existing guidelines. Retain legacy receipt keys.
const receiptKey = (company: string, { description, ...payload }: Payload) =>
  digest(JSON.stringify([company, payload]))
export const receiptPath = (dir: string, company: string, payload: Payload) =>
  join(dir, 'receipt-' + receiptKey(company, payload) + '.json')

export function proofIdea(url: URL) {
  const value = url.searchParams.get('idea')
  return value && /^[a-f0-9]{12}$/.test(value) ? value : undefined
}

// Only an existing creation receipt AND a verified read in the pinned company
// count. No prompt text, API token or creator data is needed in the proof file.
export async function recordShiftProof(
  dir: string,
  company: string,
  ideaId: string,
  payload: Payload,
  inspected: Inspection,
  created: boolean,
) {
  if (!/^[a-f0-9]{12}$/.test(ideaId) || !validId(inspected.id)) return
  if (!company || (await privateRead<string>(join(dir, 'company.json'))) !== company) return
  const receipt = await privateRead<{ id: string }>(receiptPath(dir, company, payload))
  if (receipt?.id !== inspected.id) return
  const file = proofFile(dir, company, ideaId)
  const previous = await privateRead<Evidence>(file)
  const same = previous?.id === inspected.id
  if (
    inspected.status !== 'draft' ||
    !inspected.brief ||
    inspected.brief !== payload.requirements.contentGuidelines
  ) {
    if (same) await unlink(file)
    return
  }
  // New drafts retain the idea from the approved preview even after renaming.
  // A read of an older receipt can only establish an association under one of
  // this idea's own generated names. Query parameters alone are never evidence.
  if (!created && !same) {
    const idea = await lookup(ideaId)
    if (
      !idea ||
      !(Object.keys(angles) as Angle[]).some(
        (angle) => 'Onda · ' + suggestBrief(idea, angle).name === payload.name,
      )
    )
      return
  }
  const evidence: Evidence = {
    id: inspected.id,
    checkedAt: new Date().toISOString(),
    platforms: payload.requirements.platforms as Network[],
    briefHash: digest(inspected.brief),
    receipt: receiptKey(company, payload),
  }
  await privateSave(file, evidence)
}

// Never contacts SideShift or reads credentials. This is a dated, local record
// of a past check, not evidence that the campaign is still a draft today.
export async function readShiftProof(dir: string, idea: string) {
  if (!/^[a-f0-9]{12}$/.test(idea)) return {}
  const pin = await privateRead<string>(join(dir, 'company.json'))
  if (!pin || typeof pin !== 'string') return {}
  const item = await privateRead<Evidence>(proofFile(dir, pin, idea))
  if (
    !item ||
    !validId(item.id) ||
    !validHash(item.receipt) ||
    !validHash(item.briefHash) ||
    !Number.isFinite(Date.parse(item.checkedAt)) ||
    !Array.isArray(item.platforms) ||
    !item.platforms.length ||
    !item.platforms.every((p) => Object.hasOwn(networks, p))
  )
    return {}
  const receipt = await privateRead<{ id: string }>(join(dir, 'receipt-' + item.receipt + '.json'))
  if (receipt?.id !== item.id) return {}
  return {
    company: companyName,
    checkedAt: item.checkedAt,
    platforms: item.platforms,
    briefHash: item.briefHash,
    id: item.id,
  }
}
