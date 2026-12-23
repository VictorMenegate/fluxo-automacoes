import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as PE, type ReactNode } from 'react'
import { chaveLigacao, ehGatilho, portasDe, type Problema } from '../core/grafo.ts'
import type { Quadro as Foto } from '../core/motor.ts'
import type { Grafo, Ligacao, No, Porta, TipoNo } from '../core/tipos.ts'
import { PORTAS, TIPOS } from './tipos.ts'

export const LARGO = 168
export const ALTO = 60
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
  return { x: n.x + LARGO, y: n.y + (portas.length === 1 ? ALTO / 2 : portas.indexOf(porta) === 0 ? 16 : ALTO - 16) }
}
type Ponto = { x: number; y: number }
/** O cabo cede um pouco com o próprio peso, mais quanto maior o vão. */
const pontas = (a: Ponto, b: Ponto) => {
  const d = Math.max(24, Math.abs(b.x - a.x) / 2)
  const peso = Math.min(46, 7 + Math.hypot(b.x - a.x, b.y - a.y) * 0.09)
  return [a, { x: a.x + d, y: a.y + peso }, { x: b.x - d, y: b.y + peso }, b] as const
}
const curva = (a: Ponto, b: Ponto) => { const [p, q, r, s] = pontas(a, b); return `M${p.x},${p.y}C${q.x},${q.y} ${r.x},${r.y} ${s.x},${s.y}` }
const meio = (a: Ponto, b: Ponto) => { const [p, q, r, s] = pontas(a, b); return `translate(${(p.x + 3 * q.x + 3 * r.x + s.x) / 8} ${(p.y + 3 * q.y + 3 * r.y + s.y) / 8})` }
export const Icone = (p: { tipo: TipoNo }) => <path className="icone" d={TIPOS[p.tipo].icone} />
export const IconeSolto = (p: { tipo: TipoNo }) => <svg className={`bloco g-${TIPOS[p.tipo].grupo}`} viewBox="0 0 20 20" aria-hidden="true"><Icone tipo={p.tipo} /></svg>

/** Placa do módulo. O gatilho tem a ponta esquerda redonda: é onde o fluxo começa. */
const placa = (w: number, gatilho: boolean, soEsquerda = false) => {
  const e = gatilho ? ALTO / 2 : 6
  const d = soEsquerda ? 0 : 6
  return `M${e} 0H${w - d}a${d} ${d} 0 0 1 ${d} ${d}V${ALTO - d}a${d} ${d} 0 0 1 ${-d} ${d}H${e}A${e} ${e} 0 0 1 0 ${ALTO - e}V${e}A${e} ${e} 0 0 1 ${e} 0Z`
}

export type Selecao = { no: string } | { ligacao: string } | null
interface Edicao {
  mover: (id: string, x: number, y: number) => void
  ligar: (l: Ligacao) => void
  remover: () => void
  soltar: (tipo: TipoNo, x: number, y: number) => void
}
/** Quanto as docas cobrem de cada lado: o desenho se acomoda no que sobra. */
export interface Folga { t: number; r: number; b: number; l: number }
interface Props { folga: Folga; grafo: Grafo; foto?: Foto | null; problemas?: Problema[]; selecao: Selecao; aoSelecionar: (s: Selecao) => void; edicao?: Edicao; ajuste: string | number; children?: ReactNode }

/** O grafo em SVG: arrastar o fundo, zoom na roda ou na pinça, mover nós e puxar ligações pelas portas. */
export function Quadro({ grafo, foto, problemas = [], selecao, aoSelecionar, edicao, ajuste, folga, children }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [tam, setTam] = useState({ w: 0, h: 0 })
  const [vista, setVista] = useState({ x: 0, y: 0, k: 1 })
  const [suave, setSuave] = useState(false)
  /** Quem já moveu a vista não quer que ela se reenquadre sozinha. */
  const tocada = useRef(false)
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
  const area = { x: folga.l, y: folga.t, w: Math.max(80, tam.w - folga.l - folga.r), h: Math.max(80, tam.h - folga.t - folga.b) }
  const enquadrar = () => {
    if (!tam.w || !grafo.nos.length) return
    const xs = grafo.nos.map((n) => n.x)
    const ys = grafo.nos.map((n) => n.y)
    const w = Math.max(...xs) - Math.min(...xs) + LARGO
    const h = Math.max(...ys) - Math.min(...ys) + ALTO
    const k = Math.min(1.3, Math.max(area.w < 500 ? 0.92 : 0.62, Math.min(area.w / w, area.h / h)))
    // Quando não cabe legível, começa pelo gatilho em vez de encolher até sumir.
    setVista({ k, x: area.x + Math.max(0, (area.w - w * k) / 2) - Math.min(...xs) * k, y: area.y + Math.max(0, (area.h - h * k) / 2) - Math.min(...ys) * k })
  }
  /** Traz o nó para a parte da mesa que nenhuma doca cobre. */
  const mostrarNo = (n: No) => setVista((v) => {
    const x = v.x + n.x * v.k
    const y = v.y + n.y * v.k
    if (x >= area.x - 8 && y >= area.y - 8 && x + LARGO * v.k <= area.x + area.w + 8 && y + ALTO * v.k <= area.y + area.h + 8) return v
    return { k: v.k, x: area.x + area.w / 2 - (n.x + LARGO / 2) * v.k, y: area.y + area.h / 2 - (n.y + ALTO / 2) * v.k }
  })
  const escolhido = selecao && 'no' in selecao ? selecao.no : undefined
  const acomodar = () => {
    setSuave(pronta.current)
    pronta.current = tam.w > 0
    if (!tocada.current) enquadrar()
    const n = grafo.nos.find((x) => x.id === escolhido)
    if (n) mostrarNo(n)
  }
  const pronta = useRef(false)
  const pendente = useRef(false)
  const acomodarAgora = useRef(acomodar)
  acomodarAgora.current = acomodar
  const ultimoAjuste = useRef(ajuste)
  useLayoutEffect(() => {
    if (ultimoAjuste.current !== ajuste) { ultimoAjuste.current = ajuste; tocada.current = false }
    // Mexer na vista com o dedo na mesa faria o nó pular: espera soltar.
    if (gesto.current) pendente.current = true
    else acomodarAgora.current()
  }, [ajuste, tam.w, tam.h, folga.t, folga.r, folga.b, folga.l, escolhido])

  const zoom = (fator: number, cx = tam.w / 2, cy = tam.h / 2) => { tocada.current = true; setSuave(false); setVista((v) => {
    const k = Math.min(2, Math.max(0.3, v.k * fator))
    return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k }
  }) }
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
      if (g.tipo !== 'fio') { tocada.current = true; setSuave(false) }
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
    if (pendente.current && !dedos.current.size) { pendente.current = false; acomodarAgora.current() }
  }

  const nos = new Map(grafo.nos.map((n) => [n.id, n]))
  const comErro = new Set(problemas.filter((p) => p.nivel === 'erro').map((p) => p.no))
  const comAviso = new Set(problemas.filter((p) => p.nivel === 'aviso').map((p) => p.no))
  return (
    <div className="quadro" style={{ '--folga-r': `${folga.r}px`, '--folga-b': `${folga.b}px` } as CSSProperties} onDragOver={(e) => { if (edicao) e.preventDefault() }}
      onDrop={(e) => { const tipo = e.dataTransfer.getData('text/no') as TipoNo; if (tipo in TIPOS) { e.preventDefault(); const p = noMundo(e); edicao?.soltar(tipo, Math.round(p.x - LARGO / 2), Math.round(p.y - ALTO / 2)) } }}>
      <svg ref={svg} className={fio ? 'ligando' : ''} role="group" aria-label="Fluxo" onPointerDown={(e) => { inicio.current = { x: e.clientX, y: e.clientY }; desceu(e) }} onPointerMove={moveu} onPointerUp={subiu}
        onPointerCancel={(e) => { dedos.current.delete(e.pointerId); gesto.current = null; setFio(null) }}>
        <defs><pattern id="malha" width="100" height="100" patternUnits="userSpaceOnUse" patternTransform={`translate(${vista.x} ${vista.y}) scale(${vista.k})`}><path className="malha" d="M20 0V100M40 0V100M60 0V100M80 0V100M0 20H100M0 40H100M0 60H100M0 80H100" /><path className="malha forte" d="M0 0V100M0 0H100" /></pattern></defs>
        <rect width="100%" height="100%" fill="url(#malha)" />
        <g className={suave ? 'mundo suave' : 'mundo'} style={{ transform: `translate(${vista.x}px, ${vista.y}px) scale(${vista.k})` }}>
          {grafo.ligacoes.map((l) => {
            const de = nos.get(l.de)
            const para = nos.get(l.para)
            if (!de || !para) return null
            const chave = chaveLigacao(l)
            const a = saidaEm(de, l.porta)
            const b = { x: para.x, y: para.y + ALTO / 2 }
            const conta = foto?.ligacoes[chave]
            const classe = ['fio', `g-${TIPOS[de.tipo].grupo}`, foto && (conta ? 'cheio' : 'vazio'), foto?.atual === l.de && conta && 'corre', selecao && 'ligacao' in selecao && selecao.ligacao === chave && 'escolhido', l.porta === 'erro' && 'de-erro'].filter(Boolean).join(' ')
            return (
              <g key={chave} className={classe} data-ligacao={chave}>
                <path className="alvo" d={curva(a, b)} /><path className="capa" d={curva(a, b)} /><path className="traco" d={curva(a, b)} />
                {conta ? <g className="conta" transform={meio(a, b)}><rect x={conta > 99 ? -14 : -10} y="-9" width={conta > 99 ? 28 : 20} height="18" rx="4" /><text textAnchor="middle" y="4">{conta}</text></g> : null}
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
                  if (d) { e.preventDefault(); tocada.current = true; edicao.mover(n.id, n.x + d[0]!, n.y + d[1]!) }
                  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); edicao.remover() }
                }}>
                <title>{n.nome}</title>
                <path className="corpo" d={placa(LARGO, ehGatilho(n))} />
                <path className="bloco" d={placa(38, ehGatilho(n), true)} />
                <g transform="translate(9 20)"><Icone tipo={n.tipo} /></g>
                <text className="nome" x="47" y="26">{cortar(n.nome, 17)}</text>
                <text className="resumo" x="47" y="42">{cortar(resumoNo(n), 17)}</text>
                {!ehGatilho(n) && <g className="porta entra" transform={`translate(0 ${ALTO / 2})`}><circle className="aro" r="6.5" /><circle className="furo" r="2.8" /></g>}
                {portas.map((p) => { const s = saidaEm(n, p); return (
                  <g key={p} className={`porta sai de-${p}`} data-porta={`${n.id}:${p}`} transform={`translate(${s.x - n.x} ${s.y - n.y})`}>
                    <circle className="alvo" r="14" /><circle className="aro" r="6.5" /><circle className="furo" r="2.8" />
                    {portas.length > 1 && <text x="-11" y={p === portas[0] ? -4 : 11} textAnchor="end">{PORTAS[p]}</text>}
                  </g>) })}
                {f && <g className="marca-estado" transform={`translate(38 0)`}><circle r="9" /><path d={f.tipo === 'falhou' ? 'M-3-3 3 3M3-3-3 3' : f.tipo === 'pulado' ? 'M-3.5 0h7' : f.tipo === 'dormiu' || f.tipo === 'tentar' ? 'M0-4V0L3 2' : 'M-4 0-1 3 4-3'} />{f.tentativas > 1 && <text x="13" y="-4">{f.tentativas}ª</text>}</g>}
                {!f && (comErro.has(n.id) || comAviso.has(n.id)) && <g className="marca-problema" transform={`translate(38 0)`}><circle r="9" /><path d="M0-4.5V1M0 3.8V4" /></g>}
              </g>
            )
          })}
        </g>
      </svg>
      <div className="zoom">
        <button type="button" aria-label="Aproximar" onClick={() => zoom(1.25)}>+</button>
        <button type="button" aria-label="Afastar" onClick={() => zoom(0.8)}>−</button>
        <button type="button" aria-label="Enquadrar" onClick={() => { tocada.current = false; acomodarAgora.current() }}><svg viewBox="0 0 20 20"><path className="icone" d="M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4" /></svg></button>
      </div>
      {fio && !gesto.current && <p className="dica-fio">Toque no nó de destino</p>}
      {children}
    </div>
  )
}

/** Miniatura sem texto, só a forma do fluxo, na mesma escala para todos. */
export function Miniatura({ grafo }: { grafo: Grafo }) {
  const nos = new Map(grafo.nos.map((n) => [n.id, n]))
  const xs = grafo.nos.map((n) => n.x)
  const ys = grafo.nos.map((n) => n.y)
  const w = Math.max(...xs) - Math.min(...xs) + LARGO
  const h = Math.max(...ys) - Math.min(...ys) + ALTO
  return (
    <svg className="miniatura" viewBox={`${Math.min(...xs) - 8} ${Math.min(...ys) - 8} ${w + 16} ${h + 16}`} style={{ width: (w + 16) * 0.43 }} aria-hidden="true">
      {grafo.ligacoes.map((l) => { const a = nos.get(l.de); const b = nos.get(l.para); if (!a || !b) return null; const d = curva(saidaEm(a, l.porta), { x: b.x, y: b.y + ALTO / 2 }); return <g key={chaveLigacao(l)} className={`g-${TIPOS[a.tipo].grupo} ${l.porta === 'erro' ? 'de-erro' : ''}`}><path className="capa" d={d} /><path className="cabo" d={d} /></g> })}
      {grafo.nos.map((n) => <g key={n.id} className={`g-${TIPOS[n.tipo].grupo}`} transform={`translate(${n.x} ${n.y})`}><path className="corpo" d={placa(LARGO, ehGatilho(n))} /><path className="bloco" d={placa(56, ehGatilho(n), true)} /></g>)}
    </svg>
  )
}
