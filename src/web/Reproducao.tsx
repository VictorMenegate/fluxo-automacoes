import { useEffect, useMemo, useRef, useState } from 'react'
import { quadro, type Passo } from '../core/motor.ts'
import type { Grafo } from '../core/tipos.ts'
import { Icone } from './Quadro.tsx'
import { duracaoTexto, horaExata, PASSOS, TIPOS } from './tipos.ts'

/** Posição na reprodução. Começa no fim; `tocar` volta ao começo e avança sozinho. */
export function useReproducao(id: number | undefined, grafo: Grafo | undefined, passos: Passo[] | undefined) {
  const total = passos?.length ?? 0
  const [n, setN] = useState(total)
  const [tocando, setTocando] = useState(false)
  // Uma execução ainda viva ganha passos: quem estava no fim continua no fim.
  const antes = useRef({ id, total })
  useEffect(() => {
    const a = antes.current
    setN((x) => (a.id !== id || x >= a.total ? total : x))
    if (a.id !== id) setTocando(false)
    antes.current = { id, total }
  }, [id, total])
  useEffect(() => {
    if (!tocando) return
    if (n >= total) { setTocando(false); return }
    const t = setTimeout(() => setN(n + 1), 620)
    return () => clearTimeout(t)
  }, [tocando, n, total])
  const foto = useMemo(() => (grafo && passos ? quadro(grafo, passos, n) : null), [grafo, passos, n])
  return {
    n, total, foto, tocando, passos: passos ?? [],
    /** Parado no fim não há passo em destaque: o que interessa é o resultado. */
    desenho: foto && n >= total && !tocando ? { ...foto, atual: null } : foto, passo: passos?.[n - 1],
    ir: (x: number) => { setTocando(false); setN(Math.max(1, Math.min(total, x))) },
    tocar: () => { if (tocando) setTocando(false); else { if (n >= total) setN(1); setTocando(true) } },
  }
}
export type Reproducao = ReturnType<typeof useReproducao>

export function LinhaDoTempo({ r, grafo, rotulos, aoEscolher }: { r: Reproducao; grafo: Grafo; rotulos?: boolean; aoEscolher?: (no: string) => void }) {
  const trilha = useRef<HTMLOListElement>(null)
  const nome = (id: string) => grafo.nos.find((n) => n.id === id)?.nome
  useEffect(() => {
    const t = trilha.current!
    const mostrar = () => {
      const li = t.children[r.n - 1]
      if (!li) return
      const a = li.getBoundingClientRect()
      const b = t.getBoundingClientRect()
      if (a.left < b.left || a.right > b.right) t.scrollLeft += a.left - b.left - b.width / 2
    }
    // A doca encolhe quando a gaveta abre.
    const o = new ResizeObserver(mostrar)
    o.observe(t)
    return () => o.disconnect()
  }, [r.n, r.total])
  const ir = (n: number) => { r.ir(n); const p = r.passos[n - 1]; if (p) aoEscolher?.(p.no) }
  return (
    <div className={`tempo ${rotulos ? 'com-rotulos' : ''}`}>
      <button type="button" className="tocar" aria-label={r.tocando ? 'Pausar' : 'Reproduzir'} onClick={r.tocar}><svg viewBox="0 0 20 20"><path d={r.tocando ? 'M6 4h3v12H6zM11 4h3v12h-3z' : 'M6 3.5v13l10.5-6.5z'} /></svg></button>
      <ol className="trilha" ref={trilha} aria-label="Passos" onKeyDown={(e) => {
        const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
        if (!d) return
        e.preventDefault()
        const n = Math.max(1, Math.min(r.total, r.n + d))
        ir(n)
        trilha.current!.children[n - 1]?.querySelector('button')?.focus()
      }}>
        {r.passos.map((p, i) => {
          const no = grafo.nos.find((n) => n.id === p.no)
          const seguinte = r.passos[i + 1]
          const vao = seguinte ? seguinte.em - p.em : 0
          return (
            <li key={i} className={[`passo t-${p.tipo}`, no && `g-${TIPOS[no.tipo].grupo}`, i + 1 > r.n && 'futuro'].filter(Boolean).join(' ')}>
              <button type="button" tabIndex={i + 1 === r.n ? 0 : -1} aria-current={i + 1 === r.n ? 'step' : undefined} title={rotulos ? undefined : `${no?.nome}: ${PASSOS[p.tipo].rotulo}`} aria-label={`${no?.nome}, ${PASSOS[p.tipo].rotulo}`} onClick={() => ir(i + 1)}>
                <span className="pino">{no && <svg viewBox="0 0 20 20" aria-hidden="true"><Icone tipo={no.tipo} /></svg>}</span>
                {rotulos && <span className="legenda"><b>{no?.nome}</b><time>{horaExata(p.em)}</time>{p.erro ? <em className="tom-ruim">{p.erro}</em> : p.tipo !== 'ok' && <em className={`tom-${PASSOS[p.tipo].tom}`}>{PASSOS[p.tipo].rotulo}</em>}</span>}
              </button>
              {seguinte && <span className={`vao ${vao >= 1000 ? 'espera' : ''}`}>{vao >= 1000 && duracaoTexto(vao)}</span>}
            </li>
          )
        })}
      </ol>
      {!rotulos && r.passo && <p className="passo-atual"><b>{nome(r.passo.no)}</b><em className={`tom-${PASSOS[r.passo.tipo].tom}`}>{PASSOS[r.passo.tipo].rotulo}</em><time>{horaExata(r.passo.em)}</time></p>}
    </div>
  )
}
