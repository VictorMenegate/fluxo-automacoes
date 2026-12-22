/** Webhook assinado: HMAC-SHA256 de "momento.corpo". O momento entra na conta para uma captura antiga não valer depois. */
export const TOLERANCIA_MS = 5 * 60_000
const enc = new TextEncoder()
const chaveDe = (segredo: string, uso: 'sign' | 'verify') => crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, [uso])

export async function assinar(segredo: string, momento: string, corpo: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.sign('HMAC', await chaveDe(segredo, 'sign'), enc.encode(`${momento}.${corpo}`)))
  return `sha256=${[...b].map((x) => x.toString(16).padStart(2, '0')).join('')}`
}

/** Devolve o motivo da recusa, ou null se confere. A comparação é a do Web Crypto, em tempo constante. */
export async function recusa(segredo: string, momento: string, corpo: string, assinatura: string, agora: number): Promise<string | null> {
  if (!/^\d{10}$/.test(momento)) return 'Falta x-momento, em segundos'
  const hex = /^sha256=([0-9a-f]{64})$/.exec(assinatura)?.[1]
  if (!hex) return 'Falta x-assinatura no formato sha256=...'
  const bytes = Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16))
  if (!(await crypto.subtle.verify('HMAC', await chaveDe(segredo, 'verify'), bytes, enc.encode(`${momento}.${corpo}`)))) return 'Assinatura não confere'
  if (Math.abs(agora - Number(momento) * 1000) > TOLERANCIA_MS) return 'Momento fora da tolerância de 5 minutos'
  return null
}

export function aleatorio(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((x) => x.toString(16).padStart(2, '0')).join('')
}
