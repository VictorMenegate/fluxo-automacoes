import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as PE, type ReactNode } from 'react'
import { chaveLigacao, ehGatilho, portasDe, type Problema } from '../core/grafo.ts'
import type { Quadro as Foto } from '../core/motor.ts'
import type { Grafo, Ligacao, No, Porta, TipoNo } from '../core/tipos.ts'
import { PORTAS, TIPOS } from './tipos.ts'

export const LARGO = 176
export const ALTO = 62
const GRADE = 4
const cortar = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t)

export function resumoNo(n: No): string {
  switch (n.tipo) {
    case 'manual': return 'Ao clicar em Executar'
    case 'agenda': return n.params.cron
    case 'webhook': return 'Ao receber um POST'
    case 'filtro': case 'condicao': return n.params.condicao.replace(/\bitem\./g, '') || 'Sem condição'
    case 'transformar': return n.params.campos.map((c) => c.nome).join(', ') || 'Sem campos'
    case 'esperar': return `${n.params.quantidade} ${{ s: 's', min: 'min', h: 'h', d: n.params.quantidade === 1 ? 'dia' : 'dias' }[n.params.unidade]}`
    case 'http': return `${n.params.metodo} ${n.params.url.replace(/^https?:\/\/[^/]*/, '') || '/'}`
    case 'gravar': return n.params.lista ? `em ${n.params.lista}` : 'Sem lista'
  }
}
const saidaEm = (n: No, porta: Porta) => {
  const portas = portasDe(n.tipo)
  return { x: n.x + LARGO, y: n.y + (portas.length === 1 ? ALTO / 2 : portas.indexOf(porta) === 0 ? 18 : ALTO - 18) }
}
/** Ponto a 70% do caminho: perto de quem recebe, longe do nome da porta. */
const pontoDaConta = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const d = Math.max(26, Math.abs(b.x - a.x) / 2)
  const em = (p0: number, p1: number, p2: number, p3: number) => 0.027 * p0 + 0.189 * p1 + 0.441 * p2 + 0.343 * p3
  return `translate(${em(a.x, a.x + d, b.x - d, b.x)} ${em(a.y, a.y, b.y, b.y)})`
}
const curva = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const d = Math.max(26, Math.abs(b.x - a.x) / 2)
  return `M${a.x},${a.y}C${a.x + d},${a.y} ${b.x - d},${b.y} ${b.x},${b.y}`
}
export const Icone = (p: { tipo: TipoNo }) => <path className="icone" d={TIPOS[p.tipo].icone} />
export const IconeSolto = (p: { tipo: TipoNo }) => <svg className={`bloco g-${TIPOS[p.tipo].grupo}`} viewBox="0 0 20 20" aria-hidden="true"><Icone tipo={p.tipo} /></svg>

export type Selecao = { no: string } | { ligacao: string } | null
interface Edicao {
  mover: (id: string, x: number, y: number) => void
  ligar: (l: Ligacao) => void
  remover: () => void
  soltar: (tipo: TipoNo, x: number, y: number) => void
}
interface Props { grafo: Grafo; foto?: Foto | null; problemas?: Problema[]; selecao: Selecao; aoSelecionar: (s: Selecao) => void; edicao?: Edicao; ajuste: string | number; children?: ReactNode }

/** O grafo em SVG: arrastar o fundo, zoom na roda ou na pinça, mover nós e puxar ligações pelas portas. */
export function Quadro({ grafo, foto, problemas = [], selecao, aoSelecionar, edicao, ajuste, children }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [tam, setTam] = useState({ w: 0, h: 0 })
  const [vista, setVista] = useState({ x: 0, y: 0, k: 1 })
  const [fio, setFio] = useState<{ de: string; porta: Porta; x: number; y: number } | null>(null)
  const dedos = useRef(new Map<number, { x: number; y: number }>())
  const gesto = useRef<{ tipo: 'fundo' | 'no' | 'fio'; id?: string; dx: number; dy: number; andou: boolean } | null>(null)

  useLayoutEffect(() => {
    const medir = () => { const r = svg.current!.getBoundingClientRect(); setTam({ w: r.width, h: r.height }) }
    medir()
    const o = new ResizeObserver(medir)
    o.observe(svg.current!)
    return () => o.disconnect()
  }, [])
  const enquadrar = useCallback(() => {
    if (!tam.w || !grafo.nos.length) return
    const xs = grafo.nos.map((n) => n.x)
    const ys = grafo.nos.map((n) => n.y)
    const w = Math.max(...xs) - Math.min(...xs) + LARGO
    const h = Math.max(...ys) - Math.min(...ys) + ALTO
    const M = 28
    const k = Math.min(1.15, Math.max(0.62, Math.min((tam.w - M * 2) / w, (tam.h - M * 2) / h)))
    // Quando não cabe legível, começa pelo gatilho em vez de encolher até sumir.
    setVista({ k, x: Math.max(M, (tam.w - w * k) / 2) - Math.min(...xs) * k, y: Math.max(M, (tam.h - h * k) / 2) - Math.min(...ys) * k })
  }, [tam.w, tam.h, grafo])
  const enquadrarAgora = useRef(enquadrar)
  enquadrarAgora.current = enquadrar
  useLayoutEffect(() => { enquadrarAgora.current() }, [ajuste, tam.w, tam.h])

  const zoom = (fator: number, cx = tam.w / 2, cy = tam.h / 2) => setVista((v) => {
    const k = Math.min(2, Math.max(0.3, v.k * fator))
    return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k }
  })
  useEffect(() => {
    const el = svg.current!
    // O React registra a roda como passiva; sem isto a página rolaria junto.
    const roda = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', roda, { passive: false })
    return () => el.removeEventListener('wheel', roda)
  }, [])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFio(null) }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [])

  /** Quem anda pelo teclado não pode focar um nó fora da vista. */
  const mostrarNo = (n: No) => setVista((v) => {
    const x = v.x + n.x * v.k
    const y = v.y + n.y * v.k
    if (x >= 0 && y >= 0 && x + LARGO * v.k <= tam.w && y + ALTO * v.k <= tam.h) return v
    return { k: v.k, x: tam.w / 2 - (n.x + LARGO / 2) * v.k, y: tam.h / 2 - (n.y + ALTO / 2) * v.k }
  })
  const noMundo = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left - vista.x) / vista.k, y: (e.clientY - r.top - vista.y) / vista.k }
  }
  const noSob = (e: { clientX: number; clientY: number }) => document.elementFromPoint(e.clientX, e.clientY)?.closest<SVGElement>('[data-no]')?.dataset.no
  const ligar = (de: { de: string; porta: Porta }, para?: string) => { setFio(null); if (para && para !== de.de) edicao?.ligar({ de: de.de, porta: de.porta, para }) }

  function desceu(e: PE<SVGSVGElement>) {
    if (e.button > 0) return
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const alvo = e.target as SVGElement
    svg.current!.setPointerCapture(e.pointerId)
    if (dedos.current.size > 1) { gesto.current = null; return }
    const p = noMundo(e)
    const porta = alvo.closest<SVGElement>('[data-porta]')
    const id = alvo.closest<SVGElement>('[data-no]')?.dataset.no
    if (fio && id) { ligar(fio, id); return }
    if (porta && edicao) {
      const [de, qual] = porta.dataset.porta!.split(':') as [string, Porta]
      setFio({ de, porta: qual, ...p })
      gesto.current = { tipo: 'fio', dx: e.clientX, dy: e.clientY, andou: false }
      return
    }
    setFio(null)
    if (id) {
      const n = grafo.nos.find((x) => x.id === id)!
      aoSelecionar({ no: id })
      gesto.current = { tipo: 'no', id, dx: p.x - n.x, dy: p.y - n.y, andou: false }
      return
    }
    const lig = alvo.closest<SVGElement>('[data-ligacao]')?.dataset.ligacao
    aoSelecionar(lig ? { ligacao: lig } : null)
    gesto.current = { tipo: 'fundo', dx: e.clientX - vista.x, dy: e.clientY - vista.y, andou: false }
  }
  function moveu(e: PE<SVGSVGElement>) {
    if (fio) setFio({ ...fio, ...noMundo(e) })
    const antes = dedos.current.get(e.pointerId)
    if (!antes) return
    if (dedos.current.size === 2) {
      const outro = [...dedos.current].find(([id]) => id !== e.pointerId)![1]
      const r = svg.current!.getBoundingClientRect()
      const dist = (a: { x: number; y: number }) => Math.hypot(a.x - outro.x, a.y - outro.y) || 1
      zoom(dist({ x: e.clientX, y: e.clientY }) / dist(antes), (e.clientX + outro.x) / 2 - r.left, (e.clientY + outro.y) / 2 - r.top)
    }
    const g = gesto.current
    if (g) {
      // Um toque tremido não conta como arraste.
      if (!g.andou && Math.hypot(e.clientX - inicio.current.x, e.clientY - inicio.current.y) < 4) return
      g.andou = true
      if (g.tipo === 'fundo') setVista((v) => ({ ...v, x: e.clientX - g.dx, y: e.clientY - g.dy }))
      if (g.tipo === 'no' && edicao) { const p = noMundo(e); edicao.mover(g.id!, Math.round((p.x - g.dx) / GRADE) * GRADE, Math.round((p.y - g.dy) / GRADE) * GRADE) }
    }
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  const inicio = useRef({ x: 0, y: 0 })
  function subiu(e: PE<SVGSVGElement>) {
    dedos.current.delete(e.pointerId)
    const g = gesto.current
    gesto.current = null
    // Sem arrastar, a porta fica armada e o próximo toque num nó completa a ligação.
    if (g?.tipo === 'fio' && g.andou && fio) ligar(fio, noSob(e))
  }

  const nos = new Map(grafo.nos.map((n) => [n.id, n]))
  const comErro = new Set(problemas.filter((p) => p.nivel === 'erro').map((p) => p.no))
  const comAviso = new Set(problemas.filter((p) => p.nivel === 'aviso').map((p) => p.no))
  return (
    <div className="quadro" onDragOver={(e) => { if (edicao) e.preventDefault() }}
      onDrop={(e) => { const tipo = e.dataTransfer.getData('text/no') as TipoNo; if (tipo in TIPOS) { e.preventDefault(); const p = noMundo(e); edicao?.soltar(tipo, Math.round(p.x - LARGO / 2), Math.round(p.y - ALTO / 2)) } }}>
      <svg ref={svg} className={fio ? 'ligando' : ''} role="group" aria-label="Fluxo" onPointerDown={(e) => { inicio.current = { x: e.clientX, y: e.clientY }; desceu(e) }} onPointerMove={moveu} onPointerUp={subiu}
        onPointerCancel={(e) => { dedos.current.delete(e.pointerId); gesto.current = null; setFio(null) }}>
        <defs><pattern id="pontos" width="20" height="20" patternUnits="userSpaceOnUse" patternTransform={`translate(${vista.x} ${vista.y}) scale(${vista.k})`}><circle className="ponto" cx="10" cy="10" r="1" /></pattern></defs>
        <rect width="100%" height="100%" fill="url(#pontos)" />
        <g transform={`translate(${vista.x} ${vista.y}) scale(${vista.k})`}>
          {grafo.ligacoes.map((l) => {
            const de = nos.get(l.de)
            const para = nos.get(l.para)
            if (!de || !para) return null
            const chave = chaveLigacao(l)
            const a = saidaEm(de, l.porta)
            const b = { x: para.x, y: para.y + ALTO / 2 }
            const conta = foto?.ligacoes[chave]
            const classe = ['fio', foto && (conta ? 'cheio' : 'vazio'), foto?.atual === l.de && conta && 'corre', selecao && 'ligacao' in selecao && selecao.ligacao === chave && 'escolhido', l.porta === 'erro' && 'de-erro'].filter(Boolean).join(' ')
            return (
              <g key={chave} className={classe} data-ligacao={chave}>
                <path className="alvo" d={curva(a, b)} /><path className="traco" d={curva(a, b)} />
                {conta ? <g className="conta" transform={pontoDaConta(a, b)}><rect x="-11" y="-9" width="22" height="18" rx="9" /><text textAnchor="middle" y="4">{conta}</text></g> : null}
              </g>
            )
          })}
          {fio && nos.has(fio.de) && <path className="fio-novo" d={curva(saidaEm(nos.get(fio.de)!, fio.porta), fio)} />}
          {grafo.nos.map((n) => {
            const f = foto?.nos[n.id]
            const portas = portasDe(n.tipo)
            const classe = ['no', `g-${TIPOS[n.tipo].grupo}`, foto && (f ? `p-${f.tipo}` : 'p-nada'), foto?.atual === n.id && 'agora', selecao && 'no' in selecao && selecao.no === n.id && 'escolhido', comErro.has(n.id) ? 'com-erro' : comAviso.has(n.id) && 'com-aviso'].filter(Boolean).join(' ')
            return (
              <g key={n.id} className={classe} data-no={n.id} transform={`translate(${n.x} ${n.y})`} tabIndex={0} role="button" aria-label={`${TIPOS[n.tipo].rotulo}: ${n.nome}`}
                onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) { aoSelecionar({ no: n.id }); mostrarNo(n) } }}
                onKeyDown={(e) => {
                  const d = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key]
                  if (e.key === 'Enter') { aoSelecionar({ no: n.id }); mostrarNo(n) }
                  if (!edicao) return
                  if (d) { e.preventDefault(); edicao.mover(n.id, n.x + d[0]!, n.y + d[1]!) }
                  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); edicao.remover() }
                }}>
                <title>{n.nome}</title>
                <rect className="corpo" width={LARGO} height={ALTO} rx={ehGatilho(n) ? 20 : 11} />
                <rect className="bloco" x="10" y="15" width="32" height="32" rx={ehGatilho(n) ? 16 : 8} />
                <g transform="translate(16 21)"><Icone tipo={n.tipo} /></g>
                <text className="nome" x="51" y="28">{cortar(n.nome, 17)}</text>
                <text className="resumo" x="51" y="44">{cortar(resumoNo(n), portas.length > 1 ? 17 : 20)}</text>
                {!ehGatilho(n) && <circle className="porta entra" cx="0" cy={ALTO / 2} r="4" />}
                {portas.map((p) => { const s = saidaEm(n, p); return (
                  <g key={p} className={`porta sai de-${p}`} data-porta={`${n.id}:${p}`} transform={`translate(${s.x - n.x} ${s.y - n.y})`}>
                    <circle className="alvo" r="13" /><circle className="bolinha" r="5" />
                    {portas.length > 1 && <text x="8" y={p === portas[0] ? -5 : 13}>{PORTAS[p]}</text>}
                  </g>) })}
                {f && <g className="marca-estado" transform={`translate(${LARGO - 12} 2)`}><circle r="9" /><path d={f.tipo === 'falhou' ? 'M-3-3 3 3M3-3-3 3' : f.tipo === 'pulado' ? 'M-3.5 0h7' : f.tipo === 'dormiu' || f.tipo === 'tentar' ? 'M0-4V0L3 2' : 'M-4 0-1 3 4-3'} />{f.tentativas > 1 && <text x="-13" y="-5" textAnchor="end">{f.tentativas}ª</text>}</g>}
                {!f && (comErro.has(n.id) || comAviso.has(n.id)) && <g className="marca-problema" transform={`translate(${LARGO - 12} 2)`}><circle r="9" /><path d="M0-4.5V1M0 3.8V4" /></g>}
              </g>
            )
          })}
        </g>
      </svg>
      <div className="zoom">
        <button type="button" aria-label="Aproximar" onClick={() => zoom(1.25)}>+</button>
        <button type="button" aria-label="Afastar" onClick={() => zoom(0.8)}>−</button>
        <button type="button" aria-label="Enquadrar" onClick={enquadrar}><svg viewBox="0 0 20 20"><path className="icone" d="M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4" /></svg></button>
      </div>
      {fio && !gesto.current && <p className="dica-fio">Toque no nó de destino</p>}
      {children}
    </div>
  )
}

/** Miniatura sem texto, só a forma do fluxo. */
export function Miniatura({ grafo }: { grafo: Grafo }) {
  const nos = new Map(grafo.nos.map((n) => [n.id, n]))
  const xs = grafo.nos.map((n) => n.x)
  const ys = grafo.nos.map((n) => n.y)
  const w = Math.max(...xs) - Math.min(...xs) + LARGO
  const h = Math.max(...ys) - Math.min(...ys) + ALTO
  return (
    <svg className="miniatura" viewBox={`${Math.min(...xs) - 20} ${Math.min(...ys) - 20} ${w + 40} ${h + 40}`} aria-hidden="true">
      {grafo.ligacoes.map((l) => { const a = nos.get(l.de); const b = nos.get(l.para); return a && b && <path key={chaveLigacao(l)} d={curva(saidaEm(a, l.porta), { x: b.x, y: b.y + ALTO / 2 })} /> })}
      {grafo.nos.map((n) => <rect key={n.id} className={`g-${TIPOS[n.tipo].grupo}`} x={n.x} y={n.y} width={LARGO} height={ALTO} rx={ehGatilho(n) ? 30 : 12} />)}
    </svg>
  )
}
