import { preencherJson } from '../core/expr.ts'
import type { Json, Metodo, PedidoHttp, RespostaHttp } from '../core/tipos.ts'
import type { Db } from './db.ts'

export interface Destino { id: number; metodo: Metodo; url: string; modo: 'ok' | 'instavel' | 'fora'; status: number; falhas: number; ms: number; resposta: string }

/** "/pedidos/:id" casa um trecho do caminho. A busca ("?a=1") é ignorada. */
export function casarUrl(modelo: string, url: string): Record<string, string> | null {
  const a = modelo.split('?')[0]!.replace(/\/$/, '').split('/')
  const b = url.split('?')[0]!.replace(/\/$/, '').split('/')
  if (a.length !== b.length) return null
  const r: Record<string, string> = {}
  for (const [i, parte] of a.entries()) {
    // Só depois do domínio, senão a porta de "localhost:3000" viraria parâmetro.
    if (i > 2 && parte.startsWith(':')) {
      try { r[parte.slice(1)] = decodeURIComponent(b[i]!) } catch { return null }
    } else if (parte !== b[i]) return null
  }
  return r
}

export const VARS_RESPOSTA = ['pedido'] as const

/** Responde no lugar da internet. Nenhum pedido sai do processo. */
export function criarSimulador(db: Db, relogio: () => number) {
  return async (p: PedidoHttp): Promise<RespostaHttp> => {
    const responder = (status: number, corpo: Json, ms: number, repetida = false): RespostaHttp => {
      db.run('INSERT INTO chamada (metodo, url, corpo, chave, status, resposta, ms, em, repetida) VALUES (?,?,?,?,?,?,?,?,?)',
        p.metodo, p.url, JSON.stringify(p.corpo), p.chave, status, JSON.stringify(corpo), ms, relogio(), repetida ? 1 : 0)
      return { status, corpo, ms }
    }
    // Como um destino bem comportado: chave já atendida devolve a mesma resposta, sem fazer de novo.
    const antes = db.get<{ resposta: string; status: number }>('SELECT status, resposta FROM chamada WHERE chave = ? AND status BETWEEN 200 AND 299 LIMIT 1', p.chave)
    if (antes) return responder(antes.status, JSON.parse(antes.resposta) as Json, 5, true)

    const achado = db.all<Destino>('SELECT * FROM destino WHERE metodo = ? ORDER BY url LIKE \'%/:%\', id', p.metodo)
      .map((d) => ({ d, params: casarUrl(d.url, p.url) })).find((x) => x.params)
    if (!achado) return responder(404, { erro: 'Nenhum serviço nesse endereço' }, 5)
    const { d, params } = achado
    if (d.modo === 'fora') return responder(503, { erro: 'Serviço fora do ar' }, d.ms)
    if (d.modo === 'instavel' && db.get<{ n: number }>('SELECT count(*) n FROM chamada WHERE chave = ?', p.chave)!.n < d.falhas) return responder(503, { erro: 'Instável' }, d.ms)
    try {
      return responder(d.status, preencherJson(JSON.parse(d.resposta) as Json, { pedido: { corpo: p.corpo, params, chave: p.chave } }, VARS_RESPOSTA), d.ms)
    } catch (e) {
      return responder(500, { erro: (e as Error).message }, d.ms)
    }
  }
}
