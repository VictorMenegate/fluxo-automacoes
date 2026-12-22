import { z } from 'zod'
import type { Grafo, Item } from '../core/tipos.ts'

const curto = z.string().max(200)
const longo = z.string().max(20_000)
const comum = { id: z.string().regex(/^[\w-]{1,40}$/), nome: z.string().trim().min(1).max(60), x: z.number().min(-1e5).max(1e5), y: z.number().min(-1e5).max(1e5) }
/** Só a forma. O que faz sentido no fluxo quem diz é `validar`, para dar para salvar um rascunho incompleto. */
const no = z.discriminatedUnion('tipo', [
  z.object({ ...comum, tipo: z.literal('manual'), params: z.object({ exemplo: longo }) }),
  z.object({ ...comum, tipo: z.literal('agenda'), params: z.object({ cron: curto, fuso: curto }) }),
  z.object({ ...comum, tipo: z.literal('webhook'), params: z.object({ exemplo: longo }) }),
  z.object({ ...comum, tipo: z.literal('filtro'), params: z.object({ condicao: longo }) }),
  z.object({ ...comum, tipo: z.literal('condicao'), params: z.object({ condicao: longo }) }),
  z.object({ ...comum, tipo: z.literal('transformar'), params: z.object({ campos: z.array(z.object({ nome: curto, valor: longo })).max(40), manter: z.boolean() }) }),
  z.object({ ...comum, tipo: z.literal('esperar'), params: z.object({ quantidade: z.number().min(0).max(1e7), unidade: z.enum(['s', 'min', 'h', 'd']) }) }),
  z.object({
    ...comum, tipo: z.literal('http'), params: z.object({
      metodo: z.enum(['GET', 'POST', 'PUT', 'DELETE']), url: z.string().max(2000), corpo: longo, modo: z.enum(['juntar', 'itens']), guardar: curto,
      tentativas: z.number().int().min(1).max(8), espera: z.number().min(1).max(3600), limite: z.number().int().min(50).max(60_000),
    }),
  }),
  z.object({ ...comum, tipo: z.literal('gravar'), params: z.object({ lista: z.string().max(60), chave: longo }) }),
])
export const grafoEntrada: z.ZodType<Grafo> = z.object({
  nos: z.array(no).max(80),
  ligacoes: z.array(z.object({ de: comum.id, porta: z.enum(['saida', 'sim', 'nao', 'erro']), para: comum.id })).max(300),
})
export const itensEntrada = z.array(z.record(z.string(), z.json())).min(1).max(500) as unknown as z.ZodType<Item[]>
export const salvarEntrada = z.object({ versao: z.number().int(), nome: z.string().trim().min(1).max(60), grafo: grafoEntrada })
export const destinoEntrada = z.object({
  metodo: z.enum(['GET', 'POST', 'PUT', 'DELETE']),
  url: z.string().trim().max(500).regex(/^https?:\/\/[^\s/]+\/?\S*$/, 'endereço inválido'),
  modo: z.enum(['ok', 'instavel', 'fora']),
  status: z.number().int().min(100).max(599),
  falhas: z.number().int().min(0).max(10),
  ms: z.number().int().min(0).max(120_000),
  resposta: longo,
})
export const idParam = (v: string) => z.coerce.number().int().positive().parse(v)
