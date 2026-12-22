import type { Problema } from '../core/grafo.ts'
import type { Estado, Passo } from '../core/motor.ts'
import type { Grafo, Item, StatusExecucao, TipoNo } from '../core/tipos.ts'
import type { Tom } from './kit/ui.tsx'

export interface ResumoFluxo { id: number; nome: string; ativo: boolean; versao: number; proxima_em: number | null; grafo: Grafo; erros: number; ultimas: { id: number; status: StatusExecucao; criada_em: number }[] }
export interface Fluxo { id: number; nome: string; ativo: boolean; versao: number; gancho: string; segredo: string; proxima_em: number | null; grafo: Grafo; problemas: Problema[] }
export interface LinhaExecucao {
  id: number; fluxo_id: number; fluxo: string; versao: number; origem: 'manual' | 'agenda' | 'webhook' | 'refeita'; status: StatusExecucao
  criada_em: number; terminada_em: number | null; acordar_em: number | null; refaz_de: number | null; erro: string | null; retentativas: number; resolvida: number
}
export interface Execucao extends Omit<LinhaExecucao, 'erro' | 'retentativas' | 'resolvida'> { grafo: Grafo; estado: Estado; passos: Passo[]; versaoAtual: number; refeitaEm: number | null }
export type Amostra = Record<string, Item>

export const TIPOS: Record<TipoNo, { rotulo: string; grupo: 'gatilho' | 'caminho' | 'dado' | 'tempo' | 'fora'; icone: string }> = {
  manual: { rotulo: 'Manual', grupo: 'gatilho', icone: 'M7 4.5v11l9-5.5z' },
  agenda: { rotulo: 'Agenda', grupo: 'gatilho', icone: 'M4 6h12v10H4zM4 9h12M7 4v3M13 4v3' },
  webhook: { rotulo: 'Webhook', grupo: 'gatilho', icone: 'M11 3 5 11h4l-1 6 6-8h-4z' },
  filtro: { rotulo: 'Filtro', grupo: 'caminho', icone: 'M3.5 5h13L12 10.5V16l-4-2v-3.5z' },
  condicao: { rotulo: 'Condição', grupo: 'caminho', icone: 'M3 10h5M8 10l4-5h5M8 10l4 5h5M15 3l2 2-2 2M15 13l2 2-2 2' },
  transformar: { rotulo: 'Transformar', grupo: 'dado', icone: 'M8 4H6.5A1.5 1.5 0 0 0 5 5.5V8l-1.5 2L5 12v2.5A1.5 1.5 0 0 0 6.5 16H8M12 4h1.5A1.5 1.5 0 0 1 15 5.5V8l1.5 2L15 12v2.5a1.5 1.5 0 0 1-1.5 1.5H12' },
  esperar: { rotulo: 'Esperar', grupo: 'tempo', icone: 'M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M10 6.5V10l2.5 1.5' },
  http: { rotulo: 'HTTP', grupo: 'fora', icone: 'M3 7h12M12 4l3 3-3 3M17 13H5M8 10l-3 3 3 3' },
  gravar: { rotulo: 'Gravar', grupo: 'dado', icone: 'M4 5h12M4 10h12M4 15h7M15 12.5v5M12.5 15h5' },
}
export const PORTAS = { saida: 'ok', sim: 'sim', nao: 'não', erro: 'erro' } as const
export const ORIGENS = { manual: 'Manual', agenda: 'Agenda', webhook: 'Webhook', refeita: 'Refeita' } as const
export const STATUS: Record<StatusExecucao, { rotulo: string; tom: Tom }> = {
  ok: { rotulo: 'Concluída', tom: 'bom' }, falhou: { rotulo: 'Falhou', tom: 'ruim' }, rodando: { rotulo: 'Esperando', tom: 'aviso' }, cancelada: { rotulo: 'Cancelada', tom: 'neutro' },
}
export const PASSOS: Record<Passo['tipo'], { rotulo: string; tom: Tom }> = {
  ok: { rotulo: 'Pronto', tom: 'bom' }, reuso: { rotulo: 'Aproveitado', tom: 'neutro' }, pulado: { rotulo: 'Pulado', tom: 'neutro' }, dormiu: { rotulo: 'Esperando', tom: 'aviso' }, tentar: { rotulo: 'Vai tentar de novo', tom: 'aviso' }, falhou: { rotulo: 'Falhou', tom: 'ruim' },
}

const hora = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
export const horaExata = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR')
export function quando(ms: number): string {
  const dia = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  const h = 86_400_000
  const nome = dia(ms) === dia(Date.now()) ? 'hoje' : dia(ms) === dia(Date.now() - h) ? 'ontem' : dia(ms) === dia(Date.now() + h) ? 'amanhã' : dia(ms)
  return `${nome}, ${hora(ms)}`
}
export function duracaoTexto(ms: number): string {
  if (ms < 1000) return 'menos de 1 s'
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s} s`
  if (s < 3600) return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`
  const m = Math.floor((s % 3600) / 60)
  return `${Math.floor(s / 3600)} h${m ? ` ${m} min` : ''}`
}
