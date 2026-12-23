import type { ReactNode } from 'react'
import type { TipoNo } from '../core/tipos.ts'

/* Os objetos usam a cor do grupo (--g) e quatro tons fixos: papel, sombra do papel, tinta e destaque. */
const Dentes = (p: { x: number; y: number; r: number; n: number; largo: number }) => (
  <>{Array.from({ length: p.n }, (_, i) => <rect key={i} x={p.x - p.largo / 2} y={p.y - p.r - 6} width={p.largo} height="12" rx="2" transform={`rotate(${(360 / p.n) * i} ${p.x} ${p.y})`} />)}</>
)
const OBJETOS: Record<TipoNo, ReactNode> = {
  webhook: <>
    <path className="risco" d="M17 31 9 25M13 45H4M79 31l8-6M83 45h9M31 17l-5-8M65 17l5-8" />
    <path className="papel" d="M20 57a28 28 0 0 1 56 0Z" /><path className="sombra" d="M50 29a28 28 0 0 1 26 28H60C61 44 57 35 50 29Z" /><path className="brilho" d="M28 50c1-7 5-12 11-15" />
    <path className="tinta" d="M44 20h8v10h-8z" /><circle className="destaque" cx="48" cy="18" r="7" /><circle className="luz" cx="46" cy="16" r="2" />
    <rect className="fundo" x="14" y="55" width="68" height="6" rx="3" /><rect className="tinta" x="18" y="60" width="60" height="9" rx="4" />
  </>,
  agenda: <>
    <rect className="fundo" x="24" y="19" width="58" height="51" rx="6" /><path className="papel" d="M18 20a6 6 0 0 1 6-6h46a6 6 0 0 1 6 6v33L62 67H24a6 6 0 0 1-6-6Z" /><path className="sombra" d="M62 67V57a4 4 0 0 1 4-4h10Z" />
    <path className="destaque" d="M18 20a6 6 0 0 1 6-6h46a6 6 0 0 1 6 6v10H18Z" /><path className="tinta" d="M30 8h6v14h-6zM58 8h6v14h-6z" />
    <path className="sombra" d="M25 36h9v8h-9zM38 36h9v8h-9zM64 36h7v8h-7zM25 48h9v8h-9zM38 48h9v8h-9z" /><path className="tinta" d="M51 36h9v8h-9z" />
  </>,
  manual: <>
    <path className="tinta" d="M14 50h68l5 14a5 5 0 0 1-5 6H14a5 5 0 0 1-5-6Z" /><ellipse className="papel" cx="48" cy="49" rx="33" ry="11" /><ellipse className="sombra" cx="48" cy="48" rx="28" ry="8.5" />
    <path className="destaque-2" d="M24 28v17c0 5 11 9 24 9s24-4 24-9V28Z" /><ellipse className="destaque" cx="48" cy="28" rx="24" ry="10" /><path className="brilho" d="M31 26c4-3 9-4 14-4" />
  </>,
  filtro: <>
    <path className="papel" d="M14 22h68L57 47v15l-18 8V47Z" /><path className="sombra" d="M58 22h24L57 47v15l-9 4V47Z" />
    <ellipse className="tinta" cx="48" cy="22" rx="34" ry="9" /><ellipse className="fundo" cx="48" cy="23.500" rx="28" ry="6" />
    <circle className="destaque" cx="37" cy="17" r="8" /><circle className="luz" cx="34.500" cy="14.500" r="2" /><circle className="papel" cx="58" cy="15" r="7" /><circle className="tinta" cx="48" cy="6" r="4" />
  </>,
  condicao: <>
    <path className="tinta" d="M44 5h8v64h-8z" /><ellipse className="tinta" cx="48" cy="69" rx="16" ry="4" />
    <path className="sombra" d="M20 15h54l14 11-14 11H20Z" /><path className="papel" d="M20 11h54l14 11-14 11H20Z" /><path className="risco" d="M31 22h34M58 15l8 7-8 7" />
    <path className="destaque-2" d="M76 43H22L8 54l14 11h54Z" /><path className="destaque" d="M76 39H22L8 50l14 11h54Z" /><path className="risco claro" d="M65 50H31M38 43l-8 7 8 7" />
  </>,
  transformar: <>
    <g className="fundo" transform="translate(3 4)"><circle cx="36" cy="42" r="20" /><Dentes x={36} y={42} r={20} n={9} largo={9} /></g>
    <g className="papel"><circle cx="36" cy="42" r="20" /><Dentes x={36} y={42} r={20} n={9} largo={9} /></g><circle className="sombra" cx="36" cy="42" r="14" /><circle className="tinta" cx="36" cy="42" r="6.500" />
    <g className="destaque-2" transform="translate(2 3)"><circle cx="72" cy="24" r="12" /><Dentes x={72} y={24} r={12} n={7} largo={7} /></g>
    <g className="destaque"><circle cx="72" cy="24" r="12" /><Dentes x={72} y={24} r={12} n={7} largo={7} /></g><circle className="papel" cx="72" cy="24" r="5" />
  </>,
  esperar: <>
    <path className="papel" d="M29 13h38c0 18-14 20-14 26s14 8 14 26H29c0-18 14-20 14-26S29 31 29 13Z" /><path className="sombra" d="M58 13h9c0 18-14 20-14 26s14 8 14 26h-9c0-17-9-20-9-26s9-9 9-26Z" />
    <path className="destaque" d="M33 24h30c-3 8-13 9-15 16-2-7-12-8-15-16ZM32 64c1-9 9-12 16-15 7 3 15 6 16 15Z" /><path className="fio-areia" d="M48 38v14" />
    <rect className="tinta" x="22" y="6" width="52" height="9" rx="4" /><rect className="tinta" x="22" y="62" width="52" height="9" rx="4" /><path className="brilho" d="M34 19c0 5 2 9 5 12" />
  </>,
  http: <>
    <path className="tinta" d="M36 44h11l11 24H25Z" /><rect className="tinta" x="18" y="64" width="48" height="7" rx="3.500" />
    <g transform="rotate(38 42 34)"><path className="papel" d="M9 32a33 27 0 0 0 66 0Z" /><path className="sombra" d="M46 58.800A33 27 0 0 0 75 32H60c0 12-5 21-14 26.800Z" /><ellipse className="fundo" cx="42" cy="32" rx="33" ry="8" /><path className="risco" d="M42 34V11" /><circle className="destaque" cx="42" cy="10" r="6" /></g>
    <path className="risco" d="M70 7c8 2 13 7 15 15M72-3c12 2 20 11 22 23" />
  </>,
  gravar: <>
    <path className="fundo" d="M74 10h8v56l-8 4z" /><rect className="papel" x="20" y="6" width="56" height="64" rx="4" /><path className="sombra" d="M25 11h46v14H25z" /><path className="tinta" d="M41 16h14v4H41z" />
    <path className="tinta" d="M22 30h52v12H22z" /><path className="destaque" d="M29 23h14l3 4h14v14H29z" /><path className="luz" d="M33 29h34v12H33z" /><path className="sombra" d="M14 38h68v18a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3Z" /><path className="papel" d="M14 36h68v15a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3Z" /><path className="tinta" d="M39 42h18v5H39z" />
    <path className="tinta" d="M41 63h14v3H41z" />
  </>,
}
/** Objeto de cada tipo de módulo, num quadro de 96 por 76. */
export const Objeto = ({ tipo }: { tipo: TipoNo }) => <g className="objeto"><ellipse className="chao" cx="50" cy="71" rx="38" ry="4.500" />{OBJETOS[tipo]}</g>
export const ObjetoSolto = (p: { tipo: TipoNo; className?: string }) => <svg className={`arte ${p.className ?? ''}`} viewBox="0 -4 96 82" aria-hidden="true"><Objeto tipo={p.tipo} /></svg>

const Rolo = ({ x, r, cheio }: { x: number; r: number; cheio: number }) => (
  <g transform={`translate(${x} 88)`}>
    <circle className="fita-enrolada" r={cheio} /><circle className="sulco" r={cheio - 7} /><circle className="sulco" r={cheio - 14} />
    <g className="rolo-gira"><path className="aro" fillRule="evenodd" d={`M0-${r}a${r} ${r} 0 1 0 .01 0ZM${[0, 120, 240].map((a) => { const p = (g: number, d: number) => { const t = ((a + g - 90) * Math.PI) / 180; return `${(Math.cos(t) * d).toFixed(1)} ${(Math.sin(t) * d).toFixed(1)}` }; return `${p(-38, 24)}L${p(-42, r - 10)}A${r - 10} ${r - 10} 0 0 1 ${p(42, r - 10)}L${p(38, 24)}A24 24 0 0 0 ${p(-38, 24)}Z` }).join('M')}`} /><circle className="tinta" r="13" /><circle className="destaque" r="6" /><path className="papel" d="M-1.500-13h3v5h-3z" /></g>
  </g>
)
/** Gravador de rolo. A fita sai do rolo da direita e desce pela lista de execuções. */
export const Gravador = () => (
  <svg className="gravador" width="344" height="236" viewBox="0 0 344 236" aria-hidden="true">
    <rect className="caixa-sombra" y="12" width="344" height="224" rx="22" /><rect className="caixa" width="344" height="226" rx="22" /><rect className="frente" x="12" y="12" width="320" height="202" rx="14" />
    <path className="fita" d="M40 128 116 186H228L300 60" />
    <path className="fita saida" d="M252 29H372Q395 29 395 52V54" />
    <Rolo x={92} r={68} cheio={42} /><Rolo x={252} r={68} cheio={60} />
    <rect className="caixa" x="122" y="166" width="100" height="40" rx="8" /><rect className="papel" x="132" y="173" width="46" height="26" rx="4" /><path className="ponteiro" d="M155 197l12-18" /><circle className="destaque" cx="194" cy="186" r="6" /><circle className="verde" cx="210" cy="186" r="6" />
  </svg>
)

/** Plugue e tomada: encaixado, frouxo ou caído. */
export function Tomada({ modo }: { modo: 'ok' | 'instavel' | 'fora' }) {
  const plugue = (
    <><path className="pino-metal" d="M100 36h26v7h-26zM100 57h26v7h-26z" /><path className="plugue-2" d="M40 32h54a8 8 0 0 1 8 8v26a8 8 0 0 1-8 8H40L22 62V44Z" /><path className="plugue" d="M40 26h54a8 8 0 0 1 8 8v26a8 8 0 0 1-8 8H40L22 57V38Z" /><path className="ranhura" d="M50 36v22M60 36v22M70 36v22" /></>
  )
  const cabo = { ok: 'M-170 96C-60 100 40 54 176 54', instavel: 'M-170 100C-60 106 0 54 134 54', fora: 'M-170 6C-60 0-20 66 92 68' }[modo]
  const fim = { ok: 152, instavel: 108 }
  return (
    <svg className={`desenho-tomada t-${modo}`} viewBox="0 0 400 112" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path className="cabo-2" d={cabo} /><path className="cabo-1" d={cabo} /><path className="cabo-luz" d={cabo} />
      <rect className="espelho-2" x="256" y="14" width="96" height="92" rx="14" /><rect className="espelho" x="256" y="8" width="96" height="92" rx="14" /><rect className="poco" x="268" y="22" width="60" height="64" rx="12" /><path className="furo-tomada" d="M280 40h22v7h-22zM280 61h22v7h-22z" /><circle className="lampada" cx="340" cy="26" r="5.500" />
      {modo === 'fora' ? <g transform="translate(72 14) rotate(9)">{plugue}</g> : <g transform={`translate(${fim[modo]} 4)`}>{plugue}</g>}
      {modo === 'instavel' && <path className="faisca" d="M243 4 228 26h11l-7 17 19-24h-11l8-15ZM250 74l-9 13h8l-5 13 15-18h-8l6-8Z" />}
    </svg>
  )
}
/** Cabo que desce da barra e entra na lateral da folha. */
export const CaboDaFolha = () => <svg className="cabo-folha" width="64" height="132" viewBox="0 0 64 132" aria-hidden="true"><path className="cabo-2" d="M16 0C16 74 18 104 42 104" /><path className="cabo-1" d="M16 0C16 74 18 104 42 104" /><path className="cabo-luz" d="M14 0C14 74 16 102 42 102" /><rect className="plugue" x="36" y="95" width="20" height="18" rx="4" /><rect className="metal" x="56" y="93" width="8" height="22" rx="2" /></svg>
/** Cabo solto: não há nada ligado. */
export const CaboSolto = () => <svg className="cabo-solto" viewBox="0 0 260 90" aria-hidden="true"><path className="cabo-2" d="M-4 24C60 24 40 78 100 72S130 26 172 40" /><path className="cabo-1" d="M-4 24C60 24 40 78 100 72S130 26 172 40" /><path className="cabo-luz" d="M-4 22C60 22 40 76 100 70S130 24 172 38" /><g transform="rotate(16 190 46)"><rect className="plugue" x="170" y="34" width="44" height="22" rx="6" /><path className="ranhura" d="M180 39v12M188 39v12M196 39v12" /><path className="metal" d="M214 40h24l5 5-5 5h-24z" /></g></svg>
