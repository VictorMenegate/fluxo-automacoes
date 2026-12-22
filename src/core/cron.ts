/** Agenda de cinco campos (minuto hora dia mês dia-da-semana), calculada no relógio de um fuso. */
export class ErroCron extends Error {}

export interface Cron { minutos: number[]; horas: number[]; dias: Set<number>; meses: Set<number>; semana: Set<number>; diaLivre: boolean; semanaLivre: boolean }

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab']

function campo(texto: string, rotulo: string, min: number, max: number, nomes?: string[]): number[] {
  const valor = (t: string) => {
    const nome = nomes?.indexOf(t.toLowerCase()) ?? -1
    if (nome >= 0) return nome + min
    if (!/^\d{1,2}$/.test(t)) throw new ErroCron(`${rotulo}: “${t}” não vale`)
    const n = Number(t)
    if (n < min || n > max) throw new ErroCron(`${rotulo}: ${n} está fora de ${min} a ${max}`)
    return n
  }
  const r = new Set<number>()
  for (const parte of texto.split(',')) {
    const [faixa = '', passo, sobra] = parte.split('/')
    if (sobra !== undefined || (passo !== undefined && !/^[1-9]\d?$/.test(passo))) throw new ErroCron(`${rotulo}: passo inválido em “${parte}”`)
    let de = min
    let ate = max
    if (faixa !== '*') {
      const pontas = faixa.split('-')
      if (pontas.length > 2) throw new ErroCron(`${rotulo}: “${faixa}” não vale`)
      de = valor(pontas[0]!)
      // "5/15" quer dizer de 5 até o fim, de 15 em 15.
      ate = pontas[1] !== undefined ? valor(pontas[1]) : passo !== undefined ? max : de
      if (de > ate) throw new ErroCron(`${rotulo}: “${faixa}” está invertido`)
    }
    for (let n = de; n <= ate; n += Number(passo ?? 1)) r.add(n)
  }
  return [...r].sort((a, b) => a - b)
}

export function lerCron(texto: string): Cron {
  const p = texto.trim().split(/\s+/)
  if (p.length !== 5) throw new ErroCron('Use cinco campos: minuto hora dia mês semana')
  const [mi, h, d, me, s] = p as [string, string, string, string, string]
  return {
    minutos: campo(mi, 'Minuto', 0, 59),
    horas: campo(h, 'Hora', 0, 23),
    dias: new Set(campo(d, 'Dia', 1, 31)),
    meses: new Set(campo(me, 'Mês', 1, 12, MESES)),
    semana: new Set(campo(s, 'Semana', 0, 7, SEMANA).map((n) => n % 7)),
    diaLivre: d.startsWith('*'),
    semanaLivre: s.startsWith('*'),
  }
}

const DIA = 86_400_000
const formatos = new Map<string, Intl.DateTimeFormat>()
/** Hora de parede do fuso, guardada como se fosse UTC. */
export function parede(instante: number, fuso: string): number {
  let f = formatos.get(fuso)
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-US', { timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    } catch { throw new ErroCron(`Fuso “${fuso}” não existe`) }
    formatos.set(fuso, f)
  }
  const p: Record<string, number> = {}
  for (const x of f.formatToParts(instante)) p[x.type] = Number(x.value)
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!)
}

/** Instante da hora de parede. Na hora repetida vale a primeira; na hora pulada não há instante. */
function instanteDe(p: number, fuso: string): number | null {
  const possiveis = [p - DIA, p + DIA].map((t) => p - (parede(t, fuso) - t)).filter((t) => parede(t, fuso) === p)
  return possiveis.length ? Math.min(...possiveis) : null
}

/** Próximo disparo estritamente depois de `depois`, ou null se a data nunca existe (31 de fevereiro). */
export function proximoDisparo(c: Cron, depois: number, fuso: string): number | null {
  const agora = parede(depois, fuso)
  const primeiro = Math.floor(agora / DIA) * DIA
  // 29 de fevereiro pode levar oito anos para voltar (2096 a 2104).
  for (let n = 0; n <= 366 * 8 + 1; n++) {
    const dia = primeiro + n * DIA
    const d = new Date(dia)
    if (!c.meses.has(d.getUTCMonth() + 1)) continue
    const noDia = c.dias.has(d.getUTCDate())
    const naSemana = c.semana.has(d.getUTCDay())
    // Regra clássica do cron: com os dois campos preenchidos, basta um bater.
    if (!(c.diaLivre || c.semanaLivre ? noDia && naSemana : noDia || naSemana)) continue
    for (const h of c.horas) {
      if (n === 0 && dia + (h + 1) * 3_600_000 <= agora - 3_600_000) continue
      for (const m of c.minutos) {
        const t = instanteDe(dia + h * 3_600_000 + m * 60_000, fuso)
        if (t !== null && t > depois) return t
      }
    }
  }
  return null
}

export function proximosDisparos(c: Cron, depois: number, fuso: string, quantos: number): number[] {
  const r: number[] = []
  for (let t: number | null = depois; r.length < quantos;) {
    t = proximoDisparo(c, t, fuso)
    if (t === null) break
    r.push(t)
  }
  return r
}
