import { useEffect, useMemo, useRef, useState } from 'react'
import { quadro, type Passo } from '../core/motor.ts'
import type { Grafo } from '../core/tipos.ts'
import { horaExata, PASSOS } from './tipos.ts'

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
    n, total, foto, tocando,
    /** Parado no fim não há passo em destaque: o que interessa é o resultado. */
    desenho: foto && n >= total && !tocando ? { ...foto, atual: null } : foto, passo: passos?.[n - 1],
    ir: (x: number) => { setTocando(false); setN(Math.max(1, Math.min(total, x))) },
    tocar: () => { if (tocando) setTocando(false); else { if (n >= total) setN(1); setTocando(true) } },
  }
}
export type Reproducao = ReturnType<typeof useReproducao>

export function Controle({ r, grafo }: { r: Reproducao; grafo: Grafo }) {
  return (
    <div className="controle">
      <button type="button" className="tocar" aria-label={r.tocando ? 'Pausar' : 'Reproduzir'} onClick={r.tocar}><svg viewBox="0 0 20 20"><path d={r.tocando ? 'M6 4h3v12H6zM11 4h3v12h-3z' : 'M6 3.5v13l10.5-6.5z'} /></svg></button>
      <input type="range" min={1} max={Math.max(1, r.total)} value={Math.max(1, r.n)} aria-label="Passo" onChange={(e) => r.ir(Number(e.target.value))} />
      <span className="passo-atual"><b>{r.n}/{r.total}</b>{r.passo && <>{grafo.nos.find((x) => x.id === r.passo!.no)?.nome}<em className={`tom-${PASSOS[r.passo.tipo].tom}`}>{PASSOS[r.passo.tipo].rotulo}</em><time>{horaExata(r.passo.em)}</time></>}</span>
    </div>
  )
}
