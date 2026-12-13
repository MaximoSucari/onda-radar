import { hosted } from './hosted.ts'

export async function api(path: string, init?: RequestInit) {
  if (hosted) return (await import('./hosted-api.ts')).demoRequest(path, init)
  return fetch(path, init)
}
