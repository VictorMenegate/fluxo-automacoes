import { createContext, useContext, useId, useRef } from 'react'
import { flushSync } from 'react-dom'
import { avaliarCondicao, conferirJson, ErroExpr, FUNCOES, preencher, preencherJson, preencherUrl, tipoDe } from '../core/expr.ts'
import type { Item, Json } from '../core/tipos.ts'

/** Último campo em foco: é nele que os atalhos de campo escrevem. */
export type Inseridor = { atual: ((texto: string) => void) | null }
export const Foco = createContext<Inseridor>({ atual: null })

type Modo = 'condicao' | 'modelo' | 'url' | 'json'
function previa(modo: Modo, valor: string, item: Item | undefined): { texto: string; tipo?: string } | { erro: string; pos?: number } | null {
  if (!valor.trim()) return null
  try {
    // Sem amostra ainda dá para conferir a escrita.
    if (!item) {
      if (modo === 'json') conferirJson(JSON.parse(valor) as Json)
      return null
    }
    const ctx = { item, indice: 0, execucao: { id: 1, agora: new Date().toISOString() } }
    if (modo === 'condicao') return { texto: avaliarCondicao(valor, ctx) ? 'sim' : 'não' }
    if (modo === 'url') return valor.includes('{{') ? { texto: preencherUrl(valor, ctx) } : null
    if (modo === 'json') return { texto: JSON.stringify(preencherJson(JSON.parse(valor) as Json, ctx)) }
    if (!valor.includes('{{')) return null
    const v = preencher(valor, ctx)
    return { texto: typeof v === 'string' ? v : JSON.stringify(v), tipo: tipoDe(v) }
  } catch (e) {
    return { erro: e instanceof SyntaxError ? 'JSON inválido' : (e as Error).message, pos: e instanceof ErroExpr ? e.pos : undefined }
  }
}

export function CampoExpr(p: { rotulo: string; semRotulo?: boolean; valor: string; aoMudar: (v: string) => void; modo: Modo; item?: Item; linhas?: number }) {
  const id = useId()
  const el = useRef<HTMLTextAreaElement>(null)
  const foco = useContext(Foco)
  const r = previa(p.modo, p.valor, p.item)
  const inserir = (texto: string) => {
    const t = el.current
    if (!t) return
    const ate = t.value.slice(0, t.selectionStart)
    const dentro = p.modo === 'condicao' || ate.lastIndexOf('{{') > ate.lastIndexOf('}}')
    const novo = dentro ? texto : `{{ ${texto} }}`
    const cursor = t.selectionStart + novo.length
    // O cursor só pode ser posto depois que o texto novo estiver no campo.
    flushSync(() => p.aoMudar(ate + novo + t.value.slice(t.selectionEnd)))
    t.focus()
    t.setSelectionRange(cursor, cursor)
  }
  const linhas = Math.max(p.linhas ?? 1, p.valor.split('\n').length)
  return (
    <div className="campo expr">
      <label htmlFor={id} className={p.semRotulo ? 'so-leitor' : ''}>{p.rotulo}</label>
      <textarea id={id} ref={el} rows={linhas} spellCheck={false} autoCapitalize="off" value={p.valor} aria-invalid={!!r && 'erro' in r}
        onChange={(e) => p.aoMudar(e.target.value)} onFocus={() => { foco.atual = inserir }} />
      {r && ('erro' in r
        ? <output className="tom-ruim">{r.erro}{r.pos !== undefined && p.modo !== 'json' && r.pos < p.valor.length && <button type="button" onClick={() => { el.current!.focus(); el.current!.setSelectionRange(r.pos!, r.pos! + 1) }}>ver onde</button>}</output>
        : <output title={r.texto}><b>{r.texto || '(vazio)'}</b>{r.tipo && r.tipo !== 'texto' && <i>{r.tipo}</i>}</output>)}
    </div>
  )
}

const mostrar = (v: Json) => (Array.isArray(v) ? `lista de ${v.length}` : v && typeof v === 'object' ? '{…}' : v === null ? 'vazio' : String(v))
/** O item que chegou por último neste nó. Tocar num campo escreve o caminho dele na expressão. */
export function CamposDoItem({ item }: { item: Item }) {
  const foco = useContext(Foco)
  const linhas: [string, Json][] = Object.entries(item).flatMap(([k, v]): [string, Json][] =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).slice(0, 6).map(([k2, v2]) => [`${k}.${k2}`, v2]) : [[k, v]])
  return (
    <div className="campos-item">
      <h3>Último item recebido</h3>
      <ul>{linhas.slice(0, 14).map(([k, v]) => <li key={k}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => foco.atual?.(`item.${k}`)}><code>{k}</code><span>{mostrar(v)}</span></button></li>)}</ul>
      <details><summary>Funções</summary><div className="funcoes">{[...FUNCOES.values()].map((f) => <button type="button" key={f.uso} onMouseDown={(e) => e.preventDefault()} onClick={() => foco.atual?.(f.uso.slice(0, f.uso.indexOf('(') + 1) + ')')}><code>{f.uso}</code></button>)}</div></details>
    </div>
  )
}
