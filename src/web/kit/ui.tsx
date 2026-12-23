import { createContext, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { CaboDaFolha, CaboSolto } from '../Arte.tsx'
import { ir } from './rota.ts'

export type Tom = 'neutro' | 'bom' | 'aviso' | 'ruim'

/** Para onde a folha volta ao fechar: a mesa que ficou embaixo. */
export const Fechar = createContext('/')
/** Folha larga aberta sobre a mesa. */
export function Folha(p: { titulo: string; /** Desenho acima do título. */ arte?: ReactNode; acoes?: ReactNode; className?: string; children: ReactNode }) {
  const volta = useContext(Fechar)
  const el = useRef<HTMLElement>(null)
  useEffect(() => {
    el.current!.focus({ preventScroll: true })
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) ir(volta) }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [volta])
  return (
    <><CaboDaFolha /><main ref={el} tabIndex={-1} className={`folha ${p.className ?? ''}`} aria-label={p.titulo}>
      <header className="folha-topo">{p.arte}<h1>{p.titulo}</h1>{p.acoes && <div className="acoes">{p.acoes}</div>}</header>
      {p.children}
      <a className="fechar sair" href={`#${volta}`} aria-label="Voltar para a mesa"><Xis /></a>
    </main></>
  )
}
export const Xis = () => <svg viewBox="0 0 20 20" className="i20" aria-hidden="true"><path className="icone" d="m5 5 10 10M15 5 5 15" /></svg>
export function Botao({ tipo = 'comum', pequeno, className = '', ...r }: ButtonHTMLAttributes<HTMLButtonElement> & { tipo?: 'comum' | 'primario' | 'perigo' | 'fantasma' | 'tinta'; pequeno?: boolean }) {
  return <button type="button" {...r} className={`btn btn-${tipo} ${pequeno ? 'btn-p' : ''} ${className}`} />
}
/** Lâmpada com o nome do estado. */
export const Selo = (p: { tom?: Tom; children: ReactNode }) => <span className={`selo tom-${p.tom ?? 'neutro'}`}><i aria-hidden="true" />{p.children}</span>
export interface Coluna<T> { titulo: string; ver: (l: T) => ReactNode; num?: boolean }
export function Tabela<T>(p: { linhas: T[]; colunas: Coluna<T>[]; chave: (l: T) => string | number; aberta?: string | number; aoAbrir: (l: T) => void; vazio: string }) {
  if (!p.linhas.length) return <Vazio>{p.vazio}</Vazio>
  return (
    <table>
      <thead><tr>{p.colunas.map((c, i) => <th key={i} className={c.num ? 'num' : ''}>{c.titulo}</th>)}</tr></thead>
      <tbody>{p.linhas.map((l) => (
        <tr key={p.chave(l)} tabIndex={0} aria-selected={p.chave(l) === p.aberta}
          onClick={(e) => { if (!(e.target as HTMLElement).closest('button,a')) p.aoAbrir(l) }}
          onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) p.aoAbrir(l) }}>
          {p.colunas.map((c, i) => <td key={i} className={c.num ? 'num' : ''}>{c.ver(l)}</td>)}
        </tr>))}</tbody>
    </table>
  )
}
export const Vazio = (p: { children: ReactNode }) => <div className="vazio"><CaboSolto /><p>{p.children}</p></div>
export function Estado(p: { carregando: boolean; erro?: string; children: ReactNode }) {
  if (p.erro) return <div className="erro" role="alert">{p.erro}</div>
  if (p.carregando) return <div className="carregando" role="status" aria-label="Carregando"><i /></div>
  return <>{p.children}</>
}
export function Campo(p: { rotulo: string; dica?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return <div className="campo"><label htmlFor={id}>{p.rotulo}</label>{p.children(id)}{p.dica && <small>{p.dica}</small>}</div>
}
export const Abas = <T extends string>(p: { itens: { id: T; rotulo: string; conta?: number }[]; atual: T; aoTrocar: (id: T) => void }) => (
  <div className="abas" role="tablist">{p.itens.map((i) => (
    <button type="button" role="tab" aria-selected={i.id === p.atual} key={i.id} onClick={() => p.aoTrocar(i.id)}><span data-rotulo={i.rotulo}>{i.rotulo}</span>{i.conta !== undefined && <b>{i.conta}</b>}</button>
  ))}</div>
)
export function Dialogo(p: { titulo: string; aoFechar: () => void; children: ReactNode; pe?: ReactNode; largo?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!ref.current!.open) ref.current!.showModal(); ref.current!.querySelector<HTMLElement>('.dialogo-corpo :is(input, select, textarea)')?.focus() }, [])
  return (
    <dialog ref={ref} className={p.largo ? 'largo' : ''} aria-label={p.titulo} onCancel={(e) => { e.preventDefault(); p.aoFechar() }} onMouseDown={(e) => { if (e.target === ref.current) p.aoFechar() }}>
      <div className="dialogo"><header><h2>{p.titulo}</h2><button type="button" className="fechar" aria-label="Fechar" onClick={p.aoFechar}><Xis /></button></header><div className="dialogo-corpo">{p.children}</div>{p.pe && <footer>{p.pe}</footer>}</div>
    </dialog>
  )
}

type Aviso = { id: number; texto: string; tom: Tom }
let publicar: ((a: Aviso) => void) | undefined
let seq = 0
export const avisar = (texto: string, tom: Tom = 'bom') => publicar?.({ id: ++seq, texto, tom })
/** Roda a ação e mostra o erro da API na tela. Devolve se deu certo. */
export async function tentar(fn: () => Promise<unknown>, ok?: string) {
  try { await fn(); if (ok) avisar(ok); return true } catch (e) { avisar((e as Error).message, 'ruim'); return false }
}
export function Avisos() {
  const [lista, setLista] = useState<Aviso[]>([])
  useEffect(() => {
    publicar = (a) => { setLista((l) => [...l.slice(-3), a]); setTimeout(() => setLista((l) => l.filter((x) => x.id !== a.id)), 4500) }
    return () => { publicar = undefined }
  }, [])
  const caixa = useRef<HTMLDivElement>(null)
  // Um diálogo modal cobre o resto da página: reabrir como popover põe o aviso por cima dele.
  useEffect(() => {
    const c = caixa.current!
    if (c.matches(':popover-open')) c.hidePopover()
    if (lista.length) c.showPopover()
  }, [lista])
  return <div ref={caixa} popover="manual" className="avisos" aria-live="polite">{lista.map((a) => <div key={a.id} className={`aviso aviso-${a.tom}`}>{a.texto}</div>)}</div>
}
