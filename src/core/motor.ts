import { avaliarCondicao, comoTexto, ErroExpr, preencher, preencherJson, preencherUrl } from './expr.ts'
import { alcancaveis, duracao, gatilhoDe, lerItens, MAX_ITENS, ordenar } from './grafo.ts'
import type { Grafo, Http, Item, Json, Ligacao, No, NoDe, Porta, StatusNo } from './tipos.ts'

/** O que já se sabe de cada item de um nó HTTP. Guardado entre tentativas para não repetir o que deu certo. */
export type Feito = { ok: true; corpo: Json } | { ok: false; erro: string; status: number; definitivo: boolean }
export type Saidas = Partial<Record<Porta, Item[]>>
export interface EstadoNo {
  status: StatusNo
  entrada: Item[]
  saidas: Saidas
  tentativa: number
  retomaEm: number | null
  feitos: Record<number, Feito>
  erro: string | null
  /** Veio de uma execução anterior, sem rodar de novo. */
  reuso: boolean
}
export type Estado = Record<string, EstadoNo>
export interface Gravacao { lista: string; chave: string; dados: Item }
export type Resultado =
  | { tipo: 'ok'; saidas: Saidas; gravacoes?: Gravacao[]; feitos?: Record<number, Feito> }
  | { tipo: 'dormir'; ate: number }
  | { tipo: 'tentar'; ate: number; erro: string; feitos: Record<number, Feito> }
  | { tipo: 'falhou'; erro: string; feitos?: Record<number, Feito> }
export type Acao =
  | { acao: 'rodar' | 'pular'; no: string; entrada: Item[] }
  | { acao: 'dormir'; ate: number }
  | { acao: 'fim'; status: 'ok' | 'falhou' }

export const estadoVazio = (): EstadoNo => ({ status: 'pendente', entrada: [], saidas: {}, tentativa: 0, retomaEm: null, feitos: {}, erro: null, reuso: false })

export function iniciar(g: Grafo, itens: Item[]): Estado {
  const gatilho = gatilhoDe(g)
  if (!gatilho) throw new Error('Falta um gatilho')
  lerItens(itens)
  const vivos = alcancaveis(g)
  const e: Estado = {}
  for (const id of ordenar(g).ordem) if (vivos.has(id)) e[id] = estadoVazio()
  e[gatilho.id] = { ...estadoVazio(), status: 'ok', entrada: itens, saidas: { saida: itens } }
  return e
}

const entradasDe = (g: Grafo, id: string) => g.ligacoes.filter((l) => l.para === id)
const resolvido = (s?: EstadoNo) => s?.status === 'ok' || s?.status === 'pulado'

/**
 * Decide o próximo passo só pelo estado gravado, então serve igual para começar, acordar de uma espera ou voltar de uma queda.
 * Um ramo esperando não segura os outros.
 */
export function proximo(g: Grafo, estado: Estado, agora: number): Acao {
  let acorda = Infinity
  for (const id of ordenar(g).ordem) {
    const s = estado[id]
    if (!s || resolvido(s) || s.status === 'falhou') continue
    if (s.status === 'esperando') {
      if (s.retomaEm! <= agora) return { acao: 'rodar', no: id, entrada: s.entrada }
      acorda = Math.min(acorda, s.retomaEm!)
      continue
    }
    // Ligação vinda de nó solto não conta: ele nunca vai rodar.
    const de = entradasDe(g, id).filter((l) => estado[l.de])
    if (!de.every((l) => resolvido(estado[l.de]))) continue
    const entrada = de.flatMap((l) => estado[l.de]!.saidas[l.porta] ?? [])
    return { acao: entrada.length ? 'rodar' : 'pular', no: id, entrada }
  }
  if (acorda < Infinity) return { acao: 'dormir', ate: acorda }
  return { acao: 'fim', status: Object.values(estado).some((s) => s.status === 'falhou') ? 'falhou' : 'ok' }
}

export function aplicar(estado: Estado, id: string, entrada: Item[], r: Resultado | { tipo: 'pular' }): Estado {
  const s: EstadoNo = { ...estado[id]!, entrada, retomaEm: null, erro: null }
  switch (r.tipo) {
    case 'pular': s.status = 'pulado'; break
    case 'ok': s.status = 'ok'; s.saidas = r.saidas; s.feitos = r.feitos ?? {}; s.tentativa++; break
    case 'dormir': s.status = 'esperando'; s.retomaEm = r.ate; break
    case 'tentar': s.status = 'esperando'; s.retomaEm = r.ate; s.erro = r.erro; s.feitos = r.feitos; s.tentativa++; break
    case 'falhou': s.status = 'falhou'; s.erro = r.erro; s.feitos = r.feitos ?? {}; s.tentativa++
  }
  return { ...estado, [id]: s }
}

export interface Ambiente { agora: number; execucao: number; raiz: number; http: Http }

/** Espera em ms antes da tentativa seguinte: base, 2x, 4x... até uma hora. */
export const recuo = (baseS: number, tentativa: number) => Math.min(baseS * 2 ** (tentativa - 1), 3600) * 1000

class Falha extends Error {}
function porItem<T>(entrada: Item[], fn: (item: Item, i: number) => T): T[] {
  return entrada.map((item, i) => {
    try { return fn(item, i) } catch (e) {
      if (!(e instanceof ErroExpr)) throw e
      throw new Falha(entrada.length > 1 ? `Item ${i + 1}: ${e.message}` : e.message)
    }
  })
}

export async function executarNo(g: Grafo, no: No, entrada: Item[], previo: EstadoNo, amb: Ambiente): Promise<Resultado> {
  const ctx = (item: Item, indice: number) => ({ item, indice, execucao: { id: amb.execucao, agora: new Date(amb.agora).toISOString() } })
  try {
    switch (no.tipo) {
      case 'manual': case 'agenda': case 'webhook': return { tipo: 'ok', saidas: { saida: entrada } }
      case 'filtro': case 'condicao': {
        const passa = porItem(entrada, (item, i) => avaliarCondicao(no.params.condicao, ctx(item, i)))
        const sim = entrada.filter((_, i) => passa[i])
        return { tipo: 'ok', saidas: no.tipo === 'filtro' ? { saida: sim } : { sim, nao: entrada.filter((_, i) => !passa[i]) } }
      }
      case 'transformar': {
        const saida = porItem(entrada, (item, i) => {
          const novos = no.params.campos.map((c) => [c.nome, preencher(c.valor, ctx(item, i))] as const)
          return Object.fromEntries([...(no.params.manter ? Object.entries(item) : []), ...novos])
        })
        return { tipo: 'ok', saidas: { saida } }
      }
      case 'esperar':
        return previo.status === 'esperando' ? { tipo: 'ok', saidas: { saida: entrada } } : { tipo: 'dormir', ate: amb.agora + duracao(no) }
      case 'gravar': {
        const gravacoes = porItem(entrada, (item, i) => {
          const chave = no.params.chave.trim() ? comoTexto(preencher(no.params.chave, ctx(item, i))).trim() : `${amb.raiz}-${no.id}-${i + 1}`
          if (!chave) throw new ErroExpr('a chave ficou vazia', 0)
          return { lista: no.params.lista.trim(), chave, dados: item }
        })
        return { tipo: 'ok', saidas: { saida: entrada }, gravacoes }
      }
      case 'http': return await executarHttp(g, no, entrada, previo, amb, ctx)
    }
  } catch (e) {
    if (e instanceof Falha) return { tipo: 'falhou', erro: e.message }
    throw e
  }
}

const temPortaErro = (g: Grafo, id: string) => g.ligacoes.some((l) => l.de === id && l.porta === 'erro')
/** Só vale insistir no que pode passar sozinho; um 404 vai continuar 404. */
const passageiro = (status: number) => status === 408 || status === 429 || status >= 500

async function executarHttp(g: Grafo, no: NoDe<'http'>, entrada: Item[], previo: EstadoNo, amb: Ambiente, ctx: (i: Item, n: number) => Record<string, Json>): Promise<Resultado> {
  const p = no.params
  const feitos: Record<number, Feito> = { ...previo.feitos }
  const tentativa = previo.tentativa + 1
  for (const [i, item] of entrada.entries()) {
    const antes = feitos[i]
    if (antes && (antes.ok || antes.definitivo)) continue
    feitos[i] = await chamar(item, i)
  }

  async function chamar(item: Item, i: number): Promise<Feito> {
    let url: string
    let corpo: Json = null
    try {
      url = preencherUrl(p.url, ctx(item, i))
      if (p.metodo !== 'GET' && p.corpo.trim()) corpo = preencherJson(JSON.parse(p.corpo) as Json, ctx(item, i))
    } catch (e) {
      if (!(e instanceof ErroExpr)) throw e
      return { ok: false, erro: e.message, status: 0, definitivo: true }
    }
    // A chave muda se o pedido mudar: corrigir o fluxo e refazer não pode receber a resposta do pedido antigo.
    const chave = `${amb.raiz}-${no.id}-${i}-${resumo(`${p.metodo} ${url} ${JSON.stringify(corpo)}`)}`
    try {
      const r = await amb.http({ metodo: p.metodo, url, corpo, chave })
      if (r.ms > p.limite) return { ok: false, erro: `Sem resposta em ${p.limite} ms`, status: 408, definitivo: false }
      if (r.status >= 200 && r.status < 300) {
        if (p.modo === 'itens' && !(Array.isArray(r.corpo) && r.corpo.every((x) => x && typeof x === 'object' && !Array.isArray(x)))) {
          return { ok: false, erro: 'A resposta não é uma lista de objetos', status: r.status, definitivo: true }
        }
        return { ok: true, corpo: r.corpo }
      }
      return { ok: false, erro: `Resposta ${r.status}`, status: r.status, definitivo: !passageiro(r.status) }
    } catch (e) {
      return { ok: false, erro: `Sem conexão: ${(e as Error).message}`, status: 0, definitivo: false }
    }
  }

  const falhas = entrada.flatMap((_, i) => { const f = feitos[i]!; return f.ok ? [] : [{ i, ...f }] })
  const passageira = falhas.find((f) => !f.definitivo)
  const descrever = (f: { i: number; erro: string }) => (entrada.length > 1 ? `${f.erro} (${falhas.length} de ${entrada.length} itens)` : f.erro)
  if (passageira && tentativa < p.tentativas) return { tipo: 'tentar', ate: amb.agora + recuo(p.espera, tentativa), erro: descrever(passageira), feitos }
  if (falhas.length && !temPortaErro(g, no.id)) return { tipo: 'falhou', erro: descrever(falhas[0]!), feitos }

  const saida = entrada.flatMap((item, i): Item[] => {
    const f = feitos[i]!
    if (!f.ok) return []
    return p.modo === 'itens' ? (f.corpo as Item[]) : [{ ...item, [p.guardar]: f.corpo }]
  })
  if (saida.length > MAX_ITENS) return { tipo: 'falhou', erro: `A resposta passa de ${MAX_ITENS} itens`, feitos }
  const erro = falhas.map((f): Item => ({ ...entrada[f.i]!, erro: { status: f.status, mensagem: f.erro } }))
  return { tipo: 'ok', saidas: { saida, erro }, feitos }
}

/** FNV-1a de 32 bits. Só distingue pedidos dentro da mesma execução e nó; não é segurança. */
function resumo(t: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * Estado inicial para refazer a partir da falha. Um nó é aproveitado se terminou, não mudou, recebe das mesmas
 * ligações e tudo antes dele também foi aproveitado. Mexer num nó refaz dele em diante.
 */
export function aproveitar(antes: Grafo, estado: Estado, depois: Grafo): Estado {
  const origem = gatilhoDe(antes)
  const itens = origem && estado[origem.id]?.saidas.saida
  if (!itens) throw new Error('A execução anterior não tem entrada')
  const novo = iniciar(depois, itens)
  const inicio = gatilhoDe(depois)!.id
  // Trocar o gatilho não muda o que ele entregou.
  const ligacoes = (g: Grafo, id: string, gat: string) =>
    entradasDe(g, id).map((l: Ligacao) => `${l.de === gat ? '*' : l.de}.${l.porta}`).sort().join()
  novo[inicio]!.reuso = true
  for (const id of ordenar(depois).ordem) {
    if (!novo[id] || id === inicio) continue
    const a = antes.nos.find((n) => n.id === id)
    const d = depois.nos.find((n) => n.id === id)!
    const velho = estado[id]
    if (!a || !velho || a.tipo !== d.tipo || JSON.stringify(a.params) !== JSON.stringify(d.params)) continue
    if (ligacoes(antes, id, origem.id) !== ligacoes(depois, id, inicio)) continue
    if (!entradasDe(depois, id).every((l) => !novo[l.de] || novo[l.de]!.reuso)) continue
    if (temPortaErro(antes, id) !== temPortaErro(depois, id) && resolvido(velho)) continue
    if (resolvido(velho)) novo[id] = { ...velho, reuso: true }
    // No nó que falhou, os itens que já tinham passado não são enviados de novo.
    else novo[id] = { ...novo[id]!, feitos: Object.fromEntries(Object.entries(velho.feitos).filter(([, f]) => f.ok)) }
  }
  return novo
}

export type TipoPasso = 'ok' | 'pulado' | 'dormiu' | 'tentar' | 'falhou' | 'reuso'
export interface Passo { no: string; tipo: TipoPasso; em: number; erro: string | null; ate: number | null; contagem: Partial<Record<Porta, number>> }
export interface Quadro { nos: Record<string, { tipo: TipoPasso; tentativas: number; erro: string | null }>; ligacoes: Record<string, number>; atual: string | null }

/** Fotografia do grafo depois dos `n` primeiros passos, para reproduzir a execução. */
export function quadro(g: Grafo, passos: Passo[], n: number): Quadro {
  const q: Quadro = { nos: {}, ligacoes: {}, atual: null }
  for (const p of passos.slice(0, n)) {
    const antes = q.nos[p.no]
    q.nos[p.no] = { tipo: p.tipo, tentativas: (antes?.tentativas ?? 0) + (p.tipo === 'tentar' || p.tipo === 'falhou' || p.tipo === 'ok' ? 1 : 0), erro: p.erro }
    q.atual = p.no
    if (p.tipo === 'ok' || p.tipo === 'reuso') for (const l of g.ligacoes) if (l.de === p.no) q.ligacoes[`${l.de}.${l.porta}.${l.para}`] = p.contagem[l.porta] ?? 0
  }
  return q
}
