import { lerCron, proximoDisparo } from './cron.ts'
import { analisar, analisarModelo, conferirJson } from './expr.ts'
import type { Grafo, Item, Json, Ligacao, No, NoDe, Porta, TipoNo } from './tipos.ts'

export const MAX_ITENS = 500
export const GATILHOS: readonly TipoNo[] = ['manual', 'agenda', 'webhook']
export const ehGatilho = (n: { tipo: TipoNo }) => GATILHOS.includes(n.tipo)
export const portasDe = (tipo: TipoNo): Porta[] => (tipo === 'condicao' ? ['sim', 'nao'] : tipo === 'http' ? ['saida', 'erro'] : ['saida'])
export const chaveLigacao = (l: Ligacao) => `${l.de}.${l.porta}.${l.para}`

const gatilhosDe = (g: Grafo) => g.nos.filter(ehGatilho)
export const gatilhoDe = (g: Grafo): No | undefined => gatilhosDe(g)[0]

/** Nós que o gatilho alcança. O resto fica desenhado, mas nunca roda. */
export function alcancaveis(g: Grafo): Set<string> {
  const visto = new Set<string>()
  const fila = gatilhosDe(g).map((n) => n.id)
  for (let id = fila.pop(); id !== undefined; id = fila.pop()) {
    if (visto.has(id)) continue
    visto.add(id)
    for (const l of g.ligacoes) if (l.de === id) fila.push(l.para)
  }
  return visto
}

/** Ordem em que todo nó vem depois de quem o alimenta. `presos` são os nós dentro de um ciclo. */
export function ordenar(g: Grafo): { ordem: string[]; presos: string[] } {
  const podar = (ids: string[], ponta: 'de' | 'para') => {
    const restam = new Set(ids)
    const saiu: string[] = []
    for (let mudou = true; mudou;) {
      mudou = false
      for (const id of restam) {
        const outra = ponta === 'de' ? 'para' : 'de'
        if (g.ligacoes.some((l) => l[outra] === id && restam.has(l[ponta]))) continue
        restam.delete(id)
        saiu.push(id)
        mudou = true
      }
    }
    return { saiu, restam: [...restam] }
  }
  const ida = podar(g.nos.map((n) => n.id), 'de')
  // A segunda poda, de trás para a frente, tira quem só vem depois do ciclo.
  return { ordem: ida.saiu, presos: podar(ida.restam, 'para').restam }
}

export function criaCiclo(g: Grafo, de: string, para: string): boolean {
  const fila = [para]
  const visto = new Set<string>()
  for (let id = fila.pop(); id !== undefined; id = fila.pop()) {
    if (id === de) return true
    if (visto.has(id)) continue
    visto.add(id)
    for (const l of g.ligacoes) if (l.de === id) fila.push(l.para)
  }
  return false
}

/** Motivo para recusar uma ligação nova, ou null se ela pode entrar. */
export function impedimento(g: Grafo, l: Ligacao): string | null {
  const de = g.nos.find((n) => n.id === l.de)
  const para = g.nos.find((n) => n.id === l.para)
  if (!de || !para) return 'Ligação sem nó'
  if (!portasDe(de.tipo).includes(l.porta)) return `“${de.nome}” não tem essa saída`
  if (ehGatilho(para)) return 'O gatilho não recebe ligação'
  if (g.ligacoes.some((x) => chaveLigacao(x) === chaveLigacao(l))) return 'Essa ligação já existe'
  if (criaCiclo(g, l.de, l.para)) return 'A ligação faria o fluxo andar em círculo'
  return null
}

export interface Problema { no?: string; nivel: 'erro' | 'aviso'; texto: string }

export const NOME_CAMPO = /^[\p{L}_][\p{L}\p{N}_]*$/u
export const nomeDeCampo = (s: string) => NOME_CAMPO.test(s) && s !== '__proto__'

/** Texto JSON do gatilho para itens: um objeto ou uma lista de objetos. */
export function lerItens(v: Json): Item[] {
  const lista = Array.isArray(v) ? v : [v]
  if (!lista.length) throw new Error('A entrada está vazia')
  if (lista.length > MAX_ITENS) throw new Error(`A entrada passa de ${MAX_ITENS} itens`)
  if (!lista.every((x): x is Item => typeof x === 'object' && x !== null && !Array.isArray(x))) throw new Error('A entrada deve ser um objeto ou uma lista de objetos')
  return lista
}

function problemasDoNo(n: No, agora: number): string[] {
  const r: string[] = []
  const conferir = (rotulo: string, fn: () => unknown) => {
    try { fn() } catch (e) { r.push(`${rotulo}: ${e instanceof SyntaxError ? 'JSON inválido' : (e as Error).message}`) }
  }
  switch (n.tipo) {
    case 'manual': case 'webhook': conferir('Exemplo', () => lerItens(JSON.parse(n.params.exemplo) as Json)); break
    case 'agenda': conferir('Agenda', () => {
      if (proximoDisparo(lerCron(n.params.cron), agora, n.params.fuso) === null) throw new Error('essa data nunca acontece')
    }); break
    case 'filtro': case 'condicao':
      if (!n.params.condicao.trim()) r.push('Falta a condição')
      else conferir('Condição', () => analisar(n.params.condicao))
      break
    case 'transformar': {
      if (!n.params.campos.length) r.push('Nenhum campo definido')
      const vistos = new Set<string>()
      for (const c of n.params.campos) {
        if (!nomeDeCampo(c.nome)) r.push(c.nome ? `Campo “${c.nome}”: use letras, números e _` : 'Há campo sem nome')
        else if (vistos.has(c.nome)) r.push(`Campo “${c.nome}” repetido`)
        vistos.add(c.nome)
        conferir(`Campo “${c.nome}”`, () => analisarModelo(c.valor))
      }
      break
    }
    case 'esperar': if (!(n.params.quantidade > 0) || duracao(n) > 30 * 86_400_000) r.push('A espera vai até 30 dias'); break
    case 'http':
      if (!/^https?:\/\/[^\s/{]+(\/|$)/.test(n.params.url)) r.push('Endereço deve começar com https:// e um domínio fixo')
      else conferir('Endereço', () => analisarModelo(n.params.url))
      if (n.params.metodo !== 'GET' && n.params.corpo.trim()) conferir('Corpo', () => conferirJson(JSON.parse(n.params.corpo) as Json))
      if (n.params.modo === 'juntar' && !nomeDeCampo(n.params.guardar)) r.push('Guardar em: nome de campo inválido')
      break
    case 'gravar':
      if (!n.params.lista.trim()) r.push('Falta a lista')
      conferir('Chave', () => analisarModelo(n.params.chave))
  }
  return r
}

export function validar(g: Grafo, agora: number): Problema[] {
  const r: Problema[] = []
  const gatilhos = gatilhosDe(g)
  if (!gatilhos.length) r.push({ nivel: 'erro', texto: 'Falta um gatilho' })
  for (const n of gatilhos.slice(1)) r.push({ no: n.id, nivel: 'erro', texto: 'Só pode haver um gatilho' })
  if (new Set(g.nos.map((n) => n.id)).size !== g.nos.length) r.push({ nivel: 'erro', texto: 'Há nós com o mesmo identificador' })

  const parcial: Grafo = { nos: g.nos, ligacoes: [] }
  for (const l of g.ligacoes) {
    const motivo = impedimento(parcial, l)
    // O ciclo é apontado nos nós, logo abaixo; aqui apareceria só na última ligação.
    if (motivo && !motivo.includes('círculo')) r.push({ no: g.nos.some((n) => n.id === l.para) ? l.para : undefined, nivel: 'erro', texto: motivo })
    parcial.ligacoes.push(l)
  }
  for (const id of ordenar(g).presos) r.push({ no: id, nivel: 'erro', texto: 'Está num círculo' })

  const vivos = alcancaveis(g)
  for (const n of g.nos) {
    for (const texto of problemasDoNo(n, agora)) r.push({ no: n.id, nivel: 'erro', texto })
    if (gatilhos.length && !vivos.has(n.id)) r.push({ no: n.id, nivel: 'aviso', texto: 'Sem ligação com o gatilho, não roda' })
    if ((n.tipo === 'filtro' || n.tipo === 'condicao') && !g.ligacoes.some((l) => l.de === n.id)) r.push({ no: n.id, nivel: 'aviso', texto: 'Nada recebe o resultado' })
  }
  return r
}
export const temErro = (p: Problema[]) => p.some((x) => x.nivel === 'erro')

const MS = { s: 1000, min: 60_000, h: 3_600_000, d: 86_400_000 }
export const duracao = (n: NoDe<'esperar'>) => n.params.quantidade * MS[n.params.unidade]

export const PASSO_X = 218
export const PASSO_Y = 124
/** Coluna = maior distância até o gatilho; dentro dela, a altura média de quem alimenta. */
export function organizar(g: Grafo): Grafo {
  const { ordem, presos } = ordenar(g)
  if (presos.length) return g
  const coluna = new Map<string, number>()
  const linha = new Map<string, number>()
  for (const id of ordem) coluna.set(id, Math.max(-1, ...g.ligacoes.filter((l) => l.para === id).map((l) => coluna.get(l.de)!)) + 1)
  const colunas: string[][] = []
  for (const id of ordem) (colunas[coluna.get(id)!] ??= []).push(id)
  for (const ids of colunas) {
    const alvo = (id: string) => {
      const de = g.ligacoes.filter((l) => l.para === id)
      if (!de.length) return 0
      return de.reduce((s, l) => {
        const tipo = g.nos.find((n) => n.id === l.de)!.tipo
        const irmaos = portasDe(tipo).filter((p) => g.ligacoes.some((x) => x.de === l.de && x.porta === p))
        return s + linha.get(l.de)! + irmaos.indexOf(l.porta) - (irmaos.length - 1) / 2
      }, 0) / de.length
    }
    const altos = ids.map((id) => ({ id, y: alvo(id) })).sort((a, b) => a.y - b.y)
    altos.forEach((a, i) => { if (i) a.y = Math.max(a.y, altos[i - 1]!.y + 1) })
    for (const a of altos) linha.set(a.id, a.y)
  }
  const topo = Math.min(...linha.values())
  return { ...g, nos: g.nos.map((n) => ({ ...n, x: coluna.get(n.id)! * PASSO_X, y: Math.round((linha.get(n.id)! - topo) * PASSO_Y) })) }
}
