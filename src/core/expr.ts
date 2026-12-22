import type { Json } from './tipos.ts'

/** Erro de escrita ou de cálculo, com a posição no texto original. */
export class ErroExpr extends Error {
  pos: number
  constructor(mensagem: string, pos: number) { super(mensagem); this.pos = pos }
}

type Ast =
  | { t: 'lit'; v: Json }
  | { t: 'lista'; itens: Ast[] }
  | { t: 'var'; nome: string; pos: number }
  | { t: 'campo'; de: Ast; chave: Ast; pos: number }
  | { t: 'chama'; nome: string; args: Ast[]; pos: number }
  | { t: 'un'; op: '!' | '-'; de: Ast; pos: number }
  | { t: 'bin'; op: string; a: Ast; b: Ast; pos: number }
  | { t: 'se'; c: Ast; a: Ast; b: Ast; pos: number }

type Contexto = Record<string, Json>
interface Simbolo { t: 'num' | 'texto' | 'nome' | 'op' | 'fim'; v: string; n?: number; pos: number }

const MAX_TEXTO = 4000
const MAX_FUNDO = 40
const MAX_SAIDA = 100_000
export const VARIAVEIS = ['item', 'indice', 'execucao'] as const

const NOMES_TIPO: Record<string, string> = { number: 'número', string: 'texto', boolean: 'sim ou não', object: 'objeto' }
export const tipoDe = (v: Json) => (v === null ? 'vazio' : Array.isArray(v) ? 'lista' : NOMES_TIPO[typeof v]!)
const ehObjeto = (v: Json): v is { [k: string]: Json } => typeof v === 'object' && v !== null && !Array.isArray(v)

export function comoTexto(v: Json): string {
  if (v === null) return ''
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}

/** Arredonda meio para longe do zero, sem o tropeço binário de 1.005: a vírgula anda no texto, não na conta. */
function arredondar(n: number, casas: number) {
  const mover = (x: number, c: number) => { const [m, e = '0'] = String(x).split('e'); return Number(`${m}e${Number(e) + c}`) }
  const r = mover(Math.round(mover(Math.abs(n), casas)), -casas)
  return n < 0 && r ? -r : r
}

const pedeNum = (v: Json | undefined) => { if (typeof v !== 'number') throw new Error(`esperava número, veio ${tipoDe(v ?? null)}`); return v }
const pedeTexto = (v: Json | undefined) => { if (typeof v !== 'string') throw new Error(`esperava texto, veio ${tipoDe(v ?? null)}`); return v }
const pedeLista = (v: Json | undefined) => { if (!Array.isArray(v)) throw new Error(`esperava lista, veio ${tipoDe(v ?? null)}`); return v }
const campoDe = (v: Json, k: string): Json => (ehObjeto(v) && Object.hasOwn(v, k) ? v[k]! : null)

/** Tudo o que uma expressão consegue chamar. Nada fora daqui existe para ela. */
export const FUNCOES = new Map<string, { uso: string; args: [number, number]; fn: (...a: Json[]) => Json }>([
  ['maiusculas', { uso: 'maiusculas(texto)', args: [1, 1], fn: (a) => pedeTexto(a).toLocaleUpperCase('pt-BR') }],
  ['minusculas', { uso: 'minusculas(texto)', args: [1, 1], fn: (a) => pedeTexto(a).toLocaleLowerCase('pt-BR') }],
  ['aparar', { uso: 'aparar(texto)', args: [1, 1], fn: (a) => pedeTexto(a).trim() }],
  ['substituir', { uso: 'substituir(texto, de, para)', args: [3, 3], fn: (a, b, c) => {
    if (pedeTexto(b) === '') throw new Error('o trecho a trocar está vazio')
    return pedeTexto(a).split(b as string).join(pedeTexto(c))
  } }],
  ['dividir', { uso: 'dividir(texto, separador)', args: [2, 2], fn: (a, b) => pedeTexto(a).split(pedeTexto(b)) }],
  ['juntar', { uso: 'juntar(lista, separador)', args: [2, 2], fn: (a, b) => pedeLista(a).map(comoTexto).join(pedeTexto(b)) }],
  ['contem', { uso: 'contem(texto ou lista, valor)', args: [2, 2], fn: (a, b) => (Array.isArray(a) ? a.includes(b!) : pedeTexto(a).includes(pedeTexto(b))) }],
  ['comeca', { uso: 'comeca(texto, trecho)', args: [2, 2], fn: (a, b) => pedeTexto(a).startsWith(pedeTexto(b)) }],
  ['tamanho', { uso: 'tamanho(texto ou lista)', args: [1, 1], fn: (a) => (Array.isArray(a) ? a.length : pedeTexto(a).length) }],
  ['numero', { uso: 'numero(texto)', args: [1, 1], fn: (a) => {
    if (typeof a === 'number') return a
    const t = pedeTexto(a).trim()
    if (!/^-?\d+(\.\d+)?$/.test(t)) throw new Error(`“${t.slice(0, 30)}” não é número`)
    return Number(t)
  } }],
  ['texto', { uso: 'texto(valor)', args: [1, 1], fn: (a) => comoTexto(a!) }],
  ['arredondar', { uso: 'arredondar(número, casas)', args: [1, 2], fn: (a, b = 0) => {
    const casas = pedeNum(b)
    if (!Number.isInteger(casas) || casas < 0 || casas > 10) throw new Error('casas vai de 0 a 10')
    return arredondar(pedeNum(a), casas)
  } }],
  ['minimo', { uso: 'minimo(a, b)', args: [2, 2], fn: (a, b) => Math.min(pedeNum(a), pedeNum(b)) }],
  ['maximo', { uso: 'maximo(a, b)', args: [2, 2], fn: (a, b) => Math.max(pedeNum(a), pedeNum(b)) }],
  ['soma', { uso: 'soma(lista, "campo")', args: [1, 2], fn: (a, b) => pedeLista(a).reduce<number>((s, x) => s + pedeNum(b === undefined ? x : campoDe(x, pedeTexto(b))), 0) }],
  ['reais', { uso: 'reais(centavos)', args: [1, 1], fn: (a) => {
    const [int, dec] = (Math.abs(Math.round(pedeNum(a))) / 100).toFixed(2).split('.') as [string, string]
    return `${pedeNum(a) < 0 ? '-' : ''}R$ ${int.replace(/\B(?=(\d{3})+$)/g, '.')},${dec}`
  } }],
])

const OPS = ['}}', '==', '!=', '<=', '>=', '&&', '||', '??', '<', '>', '+', '-', '*', '/', '%', '!', '?', ':', '(', ')', '[', ']', ',', '.']
const FORCA: Record<string, number> = { '??': 1, '||': 2, '&&': 3, '==': 4, '!=': 4, '<': 5, '<=': 5, '>': 5, '>=': 5, '+': 6, '-': 6, '*': 7, '/': 7, '%': 7 }

class Leitor {
  fonte: string
  i: number
  vars: readonly string[]
  atual: Simbolo
  fundo = 0
  constructor(fonte: string, inicio: number, vars: readonly string[]) {
    this.fonte = fonte
    this.i = inicio
    this.vars = vars
    this.atual = this.ler()
  }

  ler(): Simbolo {
    const f = this.fonte
    while (/\s/.test(f[this.i] ?? '')) this.i++
    const pos = this.i
    const c = f[pos]
    if (c === undefined) return { t: 'fim', v: '', pos }
    const resto = f.slice(pos)
    const num = /^\d+(\.\d+)?/.exec(resto)
    if (num) { this.i += num[0].length; return { t: 'num', v: num[0], n: Number(num[0]), pos } }
    const nome = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(resto)
    if (nome) { this.i += nome[0].length; return { t: 'nome', v: nome[0], pos } }
    if (c === '"' || c === "'") {
      let v = ''
      for (this.i++; f[this.i] !== c; this.i++) {
        if (f[this.i] === undefined) throw new ErroExpr('Faltou fechar as aspas', pos)
        if (f[this.i] === '\\') { this.i++; v += f[this.i] === 'n' ? '\n' : (f[this.i] ?? '') } else v += f[this.i]
      }
      this.i++
      return { t: 'texto', v, pos }
    }
    const op = OPS.find((o) => resto.startsWith(o))
    if (!op) throw new ErroExpr(c === '=' ? 'Para comparar, use ==' : `“${c}” não é aceito aqui`, pos)
    this.i += op.length
    return { t: 'op', v: op, pos }
  }

  avancar() { const s = this.atual; this.atual = this.ler(); return s }
  eh(op: string) { return this.atual.t === 'op' && this.atual.v === op }
  exigir(op: string) {
    if (!this.eh(op)) throw new ErroExpr(`Faltou “${op}”`, this.atual.pos)
    return this.avancar()
  }

  expressao(): Ast {
    if (++this.fundo > MAX_FUNDO) throw new ErroExpr('Expressão aninhada demais', this.atual.pos)
    const c = this.binaria(1)
    let r = c
    if (this.eh('?')) {
      const pos = this.avancar().pos
      const a = this.expressao()
      this.exigir(':')
      r = { t: 'se', c, a, b: this.expressao(), pos }
    }
    this.fundo--
    return r
  }

  binaria(min: number): Ast {
    let a = this.unaria()
    while (this.atual.t === 'op' && (FORCA[this.atual.v] ?? 0) >= min) {
      const { v: op, pos } = this.avancar()
      a = { t: 'bin', op, a, b: this.binaria(FORCA[op]! + 1), pos }
    }
    return a
  }

  unaria(): Ast {
    // Laço em vez de recursão: "!!!!..." não pode estourar a pilha.
    const ops: { op: '!' | '-'; pos: number }[] = []
    while (this.eh('!') || this.eh('-')) { const s = this.avancar(); ops.push({ op: s.v as '!' | '-', pos: s.pos }) }
    if (ops.length > MAX_FUNDO) throw new ErroExpr('Expressão aninhada demais', this.atual.pos)
    return ops.reduceRight<Ast>((de, o) => ({ t: 'un', ...o, de }), this.acesso())
  }

  acesso(): Ast {
    let a = this.primaria()
    for (;;) {
      if (this.eh('.')) {
        const pos = this.avancar().pos
        if (this.atual.t !== 'nome') throw new ErroExpr('Faltou o nome do campo', this.atual.pos)
        a = { t: 'campo', de: a, chave: { t: 'lit', v: this.avancar().v }, pos }
      } else if (this.eh('[')) {
        const pos = this.avancar().pos
        const chave = this.expressao()
        this.exigir(']')
        a = { t: 'campo', de: a, chave, pos }
      } else return a
    }
  }

  lista(fim: string): Ast[] {
    const itens: Ast[] = []
    while (!this.eh(fim)) {
      itens.push(this.expressao())
      if (!this.eh(',')) break
      this.avancar()
    }
    this.exigir(fim)
    return itens
  }

  primaria(): Ast {
    const s = this.avancar()
    if (s.t === 'num') return { t: 'lit', v: s.n! }
    if (s.t === 'texto') return { t: 'lit', v: s.v }
    if (s.t === 'op' && s.v === '(') { const e = this.expressao(); this.exigir(')'); return e }
    if (s.t === 'op' && s.v === '[') return { t: 'lista', itens: this.lista(']') }
    if (s.t === 'nome') {
      if (s.v === 'true' || s.v === 'false') return { t: 'lit', v: s.v === 'true' }
      if (s.v === 'null') return { t: 'lit', v: null }
      if (this.eh('(')) {
        this.avancar()
        const f = FUNCOES.get(s.v)
        if (!f) throw new ErroExpr(`A função “${s.v}” não existe`, s.pos)
        const args = this.lista(')')
        if (args.length < f.args[0] || args.length > f.args[1]) throw new ErroExpr(`Use ${f.uso}`, s.pos)
        return { t: 'chama', nome: s.v, args, pos: s.pos }
      }
      if (!this.vars.includes(s.v)) throw new ErroExpr(`“${s.v}” não existe. Comece por ${this.vars.join(', ')}`, s.pos)
      return { t: 'var', nome: s.v, pos: s.pos }
    }
    throw new ErroExpr(s.t === 'fim' || s.v === '}}' ? 'A expressão está incompleta' : `“${s.v}” fora de lugar`, s.pos)
  }
}

function limitar(fonte: string) { if (fonte.length > MAX_TEXTO) throw new ErroExpr(`Passou de ${MAX_TEXTO} caracteres`, MAX_TEXTO) }

export function analisar(fonte: string, vars: readonly string[] = VARIAVEIS): Ast {
  limitar(fonte)
  const l = new Leitor(fonte, 0, vars)
  const a = l.expressao()
  if (l.atual.t !== 'fim') throw new ErroExpr(`“${l.atual.v}” fora de lugar`, l.atual.pos)
  return a
}

function calcular(n: Ast, ctx: Contexto): Json {
  switch (n.t) {
    case 'lit': return n.v
    case 'lista': return n.itens.map((i) => calcular(i, ctx))
    case 'var': return ctx[n.nome] ?? null
    case 'campo': {
      const de = calcular(n.de, ctx)
      const k = calcular(n.chave, ctx)
      if (de === null) return null
      if (Array.isArray(de) && typeof k === 'number') return de[k] ?? null
      if (ehObjeto(de) && typeof k === 'string') return campoDe(de, k)
      throw new ErroExpr(`Não dá para ler “${comoTexto(k)}” de ${tipoDe(de)}`, n.pos)
    }
    case 'chama': {
      const args = n.args.map((a) => calcular(a, ctx))
      try { return FUNCOES.get(n.nome)!.fn(...args) } catch (e) { throw new ErroExpr(`${n.nome}: ${(e as Error).message}`, n.pos) }
    }
    case 'un': {
      const v = calcular(n.de, ctx)
      if (n.op === '!') return !logico(v, n.pos)
      if (typeof v !== 'number') throw new ErroExpr(`“-” pede número, veio ${tipoDe(v)}`, n.pos)
      return -v
    }
    case 'se': return calcular(logico(calcular(n.c, ctx), n.pos) ? n.a : n.b, ctx)
    case 'bin': return binario(n, ctx)
  }
}

function logico(v: Json, pos: number): boolean {
  if (typeof v !== 'boolean') throw new ErroExpr(`Esperava sim ou não, veio ${tipoDe(v)}`, pos)
  return v
}

function binario(n: Extract<Ast, { t: 'bin' }>, ctx: Contexto): Json {
  const a = calcular(n.a, ctx)
  if (n.op === '??') return a ?? calcular(n.b, ctx)
  if (n.op === '&&') return logico(a, n.pos) && logico(calcular(n.b, ctx), n.pos)
  if (n.op === '||') return logico(a, n.pos) || logico(calcular(n.b, ctx), n.pos)
  const b = calcular(n.b, ctx)
  if (n.op === '==' || n.op === '!=') {
    if ((typeof a === 'object' && a) || (typeof b === 'object' && b)) throw new ErroExpr('Só dá para comparar valores simples', n.pos)
    return (a === b) === (n.op === '==')
  }
  if (n.op === '+' && (typeof a === 'string' || typeof b === 'string')) {
    const r = comoTexto(a) + comoTexto(b)
    if (r.length > MAX_SAIDA) throw new ErroExpr('O texto ficou grande demais', n.pos)
    return r
  }
  if ('<=>='.includes(n.op) && typeof a === 'string' && typeof b === 'string') return comparar(n.op, a < b ? -1 : a > b ? 1 : 0)
  if (typeof a !== 'number' || typeof b !== 'number') throw new ErroExpr(`“${n.op}” não combina ${tipoDe(a)} com ${tipoDe(b)}`, n.pos)
  if ('<=>='.includes(n.op)) return comparar(n.op, a - b)
  if ((n.op === '/' || n.op === '%') && b === 0) throw new ErroExpr('Divisão por zero', n.pos)
  const r = n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : n.op === '/' ? a / b : a % b
  if (!Number.isFinite(r)) throw new ErroExpr('O número ficou grande demais', n.pos)
  return r
}
const comparar = (op: string, d: number) => (op === '<' ? d < 0 : op === '<=' ? d <= 0 : op === '>' ? d > 0 : d >= 0)

export const avaliar = (fonte: string, ctx: Contexto, vars?: readonly string[]) => calcular(analisar(fonte, vars), ctx)

/** Condição precisa dar sim ou não: "vazio vira falso" esconderia campo digitado errado. */
export function avaliarCondicao(fonte: string, ctx: Contexto): boolean {
  const v = avaliar(fonte, ctx)
  if (typeof v !== 'boolean') throw new ErroExpr(`A condição deve dar sim ou não, deu ${tipoDe(v)}`, 0)
  return v
}

/** Separa "Olá {{ item.nome }}" em textos e expressões. O leitor de símbolos acha o fim, então "}}" entre aspas não atrapalha. */
export function analisarModelo(fonte: string, vars: readonly string[] = VARIAVEIS): (string | Ast)[] {
  limitar(fonte)
  const partes: (string | Ast)[] = []
  let i = 0
  for (;;) {
    const abre = fonte.indexOf('{{', i)
    if (abre < 0) break
    if (abre > i) partes.push(fonte.slice(i, abre))
    const l = new Leitor(fonte, abre + 2, vars)
    const ast = l.expressao()
    if (!l.eh('}}')) throw new ErroExpr(l.atual.t === 'fim' ? 'Faltou fechar com }}' : `“${l.atual.v}” fora de lugar`, l.atual.pos)
    partes.push(ast)
    // O símbolo }} já foi lido, mas nada depois dele: a posição do leitor é o começo do texto seguinte.
    i = l.i
  }
  if (i < fonte.length) partes.push(fonte.slice(i))
  return partes
}

/** Um modelo que é só uma expressão conserva o tipo (número continua número); misturado com texto, vira texto. */
export function preencher(fonte: string, ctx: Contexto, vars?: readonly string[]): Json {
  const partes = analisarModelo(fonte, vars)
  if (partes.length === 1 && typeof partes[0] !== 'string') return calcular(partes[0]!, ctx)
  const r = partes.map((p) => (typeof p === 'string' ? p : comoTexto(calcular(p, ctx)))).join('')
  if (r.length > MAX_SAIDA) throw new ErroExpr('O texto ficou grande demais', 0)
  return r
}

/** Em endereço, o que vem de expressão é codificado: um valor com "/" ou "?" não muda o caminho. */
export const preencherUrl = (fonte: string, ctx: Contexto) =>
  analisarModelo(fonte).map((p) => (typeof p === 'string' ? p : encodeURIComponent(comoTexto(calcular(p, ctx))))).join('')

/** Aplica os modelos dentro de um JSON já lido: aspas no dado não quebram o documento. */
export function preencherJson(v: Json, ctx: Contexto, vars?: readonly string[]): Json {
  if (typeof v === 'string') return preencher(v, ctx, vars)
  if (Array.isArray(v)) return v.map((x) => preencherJson(x, ctx, vars))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, preencherJson(x, ctx, vars)]))
  return v
}
export function conferirJson(v: Json, vars?: readonly string[]): void {
  if (typeof v === 'string') analisarModelo(v, vars)
  else if (v && typeof v === 'object') for (const x of Object.values(v)) conferirJson(x, vars)
}
