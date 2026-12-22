import { beforeEach, describe, expect, test } from 'vitest'
import { assinar } from '../src/core/assinatura.ts'
import type { Grafo, Http, Item } from '../src/core/tipos.ts'
import { createApp } from '../src/server/app.ts'
import { abrirNode } from '../src/server/db-node.ts'
import { criarExecutor } from '../src/server/executor.ts'
import { criarTabelas } from '../src/server/schema.ts'
import { semear } from '../src/server/semente.ts'
import { casarUrl } from '../src/server/simulador.ts'
import { grafo, no } from './ajuda.ts'

let t: number
const montar = (http?: Http) => {
  const db = abrirNode()
  criarTabelas(db)
  const ex = criarExecutor(db, { relogio: () => t, http })
  const app = createApp(db, ex)
  const pedir = async (metodo: string, url: string, corpo?: unknown, headers: Record<string, string> = {}) => {
    const r = await app.request(url, { method: metodo, headers, body: corpo === undefined ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo) })
    return { status: r.status, corpo: (r.status === 204 ? null : await r.json()) as any }
  }
  const criar = async (g: Grafo, ativo = false) => {
    const { corpo: f } = await pedir('POST', '/api/fluxos', { nome: 'Teste' })
    const s = await pedir('PUT', `/api/fluxos/${f.id}`, { versao: 1, nome: 'Teste', grafo: g })
    expect(s.status).toBe(200)
    if (ativo) expect((await pedir('POST', `/api/fluxos/${f.id}/ativar`, { ativo: true })).status).toBe(200)
    return (await pedir('GET', `/api/fluxos/${f.id}`)).corpo
  }
  const enviar = async (f: { gancho: string; segredo: string }, corpo: string, chave = 'k1', em = t) => {
    const momento = String(Math.floor(em / 1000))
    return pedir('POST', `/api/ganchos/${f.gancho}`, corpo, { 'x-momento': momento, 'x-assinatura': await assinar(f.segredo, momento, corpo), 'idempotency-key': chave })
  }
  return { db, ex, pedir, criar, enviar }
}
type Banco = ReturnType<typeof montar>
let b: Banco
beforeEach(() => { t = Date.parse('2026-12-22T12:00:00Z'); b = montar() })
const servico = (x: object = {}) => ({ metodo: 'POST', url: 'https://api.example/x', modo: 'ok', status: 200, falhas: 0, ms: 10, resposta: '{"recibo":"{{ pedido.corpo.id }}"}', ...x })
const linear = (...p: Parameters<typeof no<'http'>>[2][]) => grafo([no('a', 'manual', { exemplo: '[{"id":1},{"id":2}]' }), no('h', 'http', p[0]), no('f', 'gravar', { chave: '{{ item.id }}' })], 'a>h', 'h>f')

describe('fluxos', () => {
  test('salvar cria versão; salvar igual não cria; versão velha dá conflito', async () => {
    const f = await b.criar(linear())
    expect(f.versao).toBe(2)
    expect((await b.pedir('PUT', `/api/fluxos/${f.id}`, { versao: 2, nome: 'Outro', grafo: f.grafo })).corpo).toMatchObject({ versao: 2, nome: 'Outro' })
    expect((await b.pedir('PUT', `/api/fluxos/${f.id}`, { versao: 1, nome: 'X', grafo: f.grafo })).status).toBe(409)
  })
  test('rascunho com erro salva, mas não roda nem liga; ligado não aceita erro', async () => {
    const ruim = grafo([no('a', 'agenda'), no('b', 'filtro', { condicao: '' })], 'a>b')
    const f = await b.criar(ruim)
    expect(f.problemas.map((p: { texto: string }) => p.texto)).toContain('Falta a condição')
    expect((await b.pedir('POST', `/api/fluxos/${f.id}/executar`, {})).status).toBe(422)
    expect((await b.pedir('POST', `/api/fluxos/${f.id}/ativar`, { ativo: true })).status).toBe(422)
    const bom = await b.criar(grafo([no('a', 'agenda')]), true)
    expect((await b.pedir('PUT', `/api/fluxos/${bom.id}`, { versao: 2, nome: 'x', grafo: ruim })).status).toBe(422)
    expect((await b.pedir('DELETE', `/api/fluxos/${bom.id}`)).status).toBe(409)
  })
  test('manual não liga; duplicar nasce desligado com outro segredo; apagar leva o histórico', async () => {
    const f = await b.criar(grafo([no('a', 'manual')]))
    expect((await b.pedir('POST', `/api/fluxos/${f.id}/ativar`, { ativo: true })).status).toBe(422)
    const copia = (await b.pedir('POST', `/api/fluxos/${f.id}/duplicar`)).corpo
    expect(copia).toMatchObject({ ativo: false, nome: 'Teste (cópia)' })
    expect(copia.segredo).not.toBe(f.segredo)
    const e = (await b.pedir('POST', `/api/fluxos/${f.id}/executar`, {})).corpo
    expect((await b.pedir('DELETE', `/api/fluxos/${f.id}`)).status).toBe(204)
    expect((await b.pedir('GET', `/api/execucoes/${e.id}`)).status).toBe(404)
  })
  test('entrada malformada', async () => {
    const f = await b.criar(linear())
    expect((await b.pedir('PUT', `/api/fluxos/${f.id}`, { versao: 2, nome: 'x', grafo: { nos: [{ id: 'a', tipo: 'eval', nome: 'x', x: 0, y: 0, params: {} }], ligacoes: [] } })).status).toBe(400)
    expect((await b.pedir('POST', '/api/fluxos', '{')).status).toBe(400)
    expect((await b.pedir('GET', '/api/fluxos/abc')).status).toBe(400)
    expect((await b.pedir('GET', '/api/fluxos/99')).status).toBe(404)
    expect((await b.pedir('GET', '/api/nada')).status).toBe(404)
  })
  test('a lista não expõe o segredo', async () => {
    await b.criar(linear())
    expect(JSON.stringify((await b.pedir('GET', '/api/fluxos')).corpo)).not.toContain('segredo')
  })
})

describe('execução', () => {
  test('instável: tenta de novo depois da espera e grava uma vez', async () => {
    await b.pedir('POST', '/api/destinos', servico({ modo: 'instavel', falhas: 2 }))
    const f = await b.criar(linear({ espera: 10, tentativas: 3 }))
    const e = (await b.pedir('POST', `/api/fluxos/${f.id}/executar`, {})).corpo
    expect(e).toMatchObject({ status: 'rodando', acordar_em: t + 10_000 })
    t += 9_999
    expect(await b.ex.tique()).toBe(0)
    t += 1
    expect(await b.ex.tique()).toBe(1)
    expect((await b.pedir('GET', `/api/execucoes/${e.id}`)).corpo.acordar_em).toBe(t + 20_000)
    t += 20_000
    await b.ex.tique()
    const fim = (await b.pedir('GET', `/api/execucoes/${e.id}`)).corpo
    expect(fim.status).toBe('ok')
    expect(fim.passos.map((p: { tipo: string }) => p.tipo)).toEqual(['ok', 'tentar', 'tentar', 'ok', 'ok'])
    const [l] = (await b.pedir('GET', '/api/listas')).corpo
    expect(l).toMatchObject({ nome: 'Saída', total: 2 })
    expect((await b.pedir('GET', `/api/listas/${l.id}`)).corpo.registros[0].dados).toEqual({ id: 2, resposta: { recibo: 2 } })
  })
  test('refazer da falha não repete o que passou e o destino reconhece a chave', async () => {
    const pedidos: string[] = []
    let caiu = true
    b = montar(async (p) => { pedidos.push(p.chave); return { status: caiu && (p.corpo as Item).id === 2 ? 503 : 200, corpo: 1, ms: 1 } })
    const f = await b.criar(linear({ tentativas: 1 }))
    const e = (await b.pedir('POST', `/api/fluxos/${f.id}/executar`, {})).corpo
    expect(e.status).toBe('falhou')
    caiu = false
    const r = (await b.pedir('POST', `/api/execucoes/${e.id}/refazer`, { modo: 'falha' })).corpo
    expect(r).toMatchObject({ status: 'ok', origem: 'refeita', refaz_de: e.id })
    expect(pedidos).toHaveLength(3)
    expect(pedidos[2]).toBe(pedidos[1])
    expect((await b.pedir('GET', '/api/execucoes?status=falhou')).corpo.linhas[0].resolvida).toBe(1)
    expect((await b.pedir('POST', `/api/execucoes/${r.id}/refazer`, { modo: 'falha' })).status).toBe(409)
    // Refazer tudo é outro pedido, com chaves novas.
    await b.pedir('POST', `/api/execucoes/${r.id}/refazer`, { modo: 'tudo' })
    expect(new Set(pedidos).size).toBe(4)
  })
  test('refazer usa o fluxo corrigido', async () => {
    const g = grafo([no('a', 'manual', { exemplo: '{"v":"2"}' }), no('t', 'transformar', { campos: [{ nome: 'd', valor: '{{ item.v * 2 }}' }] })], 'a>t')
    const f = await b.criar(g)
    const e = (await b.pedir('POST', `/api/fluxos/${f.id}/executar`, {})).corpo
    expect(e.status).toBe('falhou')
    g.nos[1] = no('t', 'transformar', { campos: [{ nome: 'd', valor: '{{ numero(item.v) * 2 }}' }] })
    await b.pedir('PUT', `/api/fluxos/${f.id}`, { versao: 2, nome: 'x', grafo: g })
    const r = (await b.pedir('POST', `/api/execucoes/${e.id}/refazer`, { modo: 'falha' })).corpo
    expect(r.estado.t.saidas.saida).toEqual([{ v: '2', d: 4 }])
    expect((await b.pedir('GET', `/api/execucoes/${e.id}`)).corpo.versao).toBe(2)
  })
  test('duas passadas não rodam a mesma execução', async () => {
    let soltar!: () => void
    let n = 0
    b = montar(() => new Promise((ok) => { n++; soltar = () => ok({ status: 200, corpo: 1, ms: 1 }) }))
    const f = await b.criar(linear())
    const id = b.ex.criar(b.ex.fluxo(f.id), 'manual', [{ id: 1 }])
    const uma = b.ex.rodar(id)
    expect(await b.ex.rodar(id)).toBe(false)
    expect(n).toBe(1)
    soltar()
    expect(await uma).toBe(true)
  })
  test('processo que caiu: a trava vence, outra passada retoma e o resultado atrasado é descartado', async () => {
    const soltar: (() => void)[] = []
    b = montar(() => new Promise((ok) => soltar.push(() => ok({ status: 200, corpo: 1, ms: 1 }))))
    const f = await b.criar(linear())
    const id = b.ex.criar(b.ex.fluxo(f.id), 'manual', [{ id: 1 }])
    const caida = b.ex.rodar(id)
    t += 60_000
    const outra = b.ex.rodar(id)
    soltar[1]!()
    expect(await outra).toBe(true)
    soltar[0]!()
    expect(await caida).toBe(false)
    const e = (await b.pedir('GET', `/api/execucoes/${id}`)).corpo
    expect(e.status).toBe('ok')
    expect(e.passos).toHaveLength(3)
  })
  test('cancelar no meio de um pedido descarta o resultado', async () => {
    let soltar!: () => void
    b = montar(() => new Promise((ok) => { soltar = () => ok({ status: 200, corpo: 1, ms: 1 }) }))
    const f = await b.criar(linear())
    const id = b.ex.criar(b.ex.fluxo(f.id), 'manual', [{ id: 1 }])
    const r = b.ex.rodar(id)
    expect((await b.pedir('POST', `/api/execucoes/${id}/cancelar`)).corpo.status).toBe('cancelada')
    soltar()
    expect(await r).toBe(false)
    expect((await b.pedir('GET', '/api/listas')).corpo).toEqual([])
    expect((await b.pedir('POST', `/api/execucoes/${id}/cancelar`)).status).toBe(409)
  })
  test('amostra traz o primeiro item de cada nó e a paginação anda', async () => {
    const f = await b.criar(grafo([no('a', 'manual', { exemplo: '[{"id":9},{"id":8}]' }), no('f', 'gravar')], 'a>f'))
    for (let i = 0; i < 45; i++) await b.pedir('POST', `/api/fluxos/${f.id}/executar`, {})
    expect((await b.pedir('GET', `/api/fluxos/${f.id}/amostra`)).corpo).toEqual({ a: { id: 9 }, f: { id: 9 } })
    const um = (await b.pedir('GET', `/api/execucoes?fluxo=${f.id}`)).corpo
    expect([um.linhas.length, um.mais]).toEqual([40, true])
    expect((await b.pedir('GET', `/api/execucoes?antes=${um.linhas[39].id}`)).corpo.linhas).toHaveLength(5)
  })
})

describe('agenda', () => {
  test('dispara na hora, uma vez por horário, e não acumula atraso', async () => {
    const f = await b.criar(grafo([no('a', 'agenda', { cron: '0 * * * *', fuso: 'UTC' })]), true)
    expect(f.proxima_em).toBe(Date.parse('2026-12-22T13:00:00Z'))
    t = f.proxima_em
    await b.ex.tique()
    await b.ex.tique()
    t += 5.5 * 3_600_000
    await b.ex.tique()
    const { linhas } = (await b.pedir('GET', '/api/execucoes')).corpo
    expect(linhas).toHaveLength(2)
    expect((await b.pedir('GET', `/api/fluxos/${f.id}`)).corpo.proxima_em).toBe(Date.parse('2026-12-22T19:00:00Z'))
    await b.pedir('POST', `/api/fluxos/${f.id}/ativar`, { ativo: false })
    t += 86_400_000
    expect(await b.ex.tique()).toBe(0)
  })
})

describe('webhook', () => {
  const g = grafo([no('a', 'webhook'), no('f', 'gravar')], 'a>f')
  test('aceita assinado, roda na passada seguinte e a repetição devolve a mesma execução', async () => {
    const f = await b.criar(g, true)
    const r = await b.enviar(f, '{"id":1}')
    expect(r).toMatchObject({ status: 202, corpo: { repetido: false } })
    expect((await b.pedir('GET', `/api/execucoes/${r.corpo.execucao}`)).corpo.status).toBe('rodando')
    await b.ex.tique()
    expect((await b.pedir('GET', `/api/execucoes/${r.corpo.execucao}`)).corpo.status).toBe('ok')
    expect(await b.enviar(f, '{"id":1}')).toEqual({ status: 200, corpo: { execucao: r.corpo.execucao, repetido: true } })
    expect((await b.enviar(f, '{"id":2}')).status).toBe(409)
    expect((await b.enviar(f, '{"id":2}', 'k2')).status).toBe(202)
    expect((await b.pedir('GET', '/api/execucoes')).corpo.linhas).toHaveLength(2)
  })
  test('recusa segredo errado, hora velha, sem chave, corpo ruim e fluxo desligado', async () => {
    const f = await b.criar(g, true)
    expect((await b.enviar({ ...f, segredo: 'x' }, '{}')).status).toBe(401)
    expect((await b.enviar(f, '{}', 'k', t - 301_000)).status).toBe(401)
    expect((await b.enviar(f, '{}', '')).status).toBe(400)
    expect((await b.enviar(f, '[1]')).status).toBe(400)
    expect((await b.enviar(f, '{')).status).toBe(400)
    expect((await b.enviar({ ...f, gancho: 'nada' }, '{}')).status).toBe(404)
    await b.pedir('POST', `/api/fluxos/${f.id}/ativar`, { ativo: false })
    expect((await b.enviar(f, '{}')).status).toBe(409)
    expect((await b.pedir('GET', '/api/execucoes')).corpo.linhas).toEqual([])
  })
  test('trocar o segredo invalida o antigo', async () => {
    const f = await b.criar(g, true)
    const novo = (await b.pedir('POST', `/api/fluxos/${f.id}/segredo`)).corpo
    expect((await b.enviar(f, '{}')).status).toBe(401)
    expect((await b.enviar(novo, '{}')).status).toBe(202)
  })
})

describe('simulador', () => {
  test('casa endereço com parâmetro', () => {
    expect(casarUrl('https://a.example/p/:id', 'https://a.example/p/1%2F2?x=1')).toEqual({ id: '1/2' })
    expect(casarUrl('https://a.example/p/:id', 'https://a.example/p')).toBeNull()
    expect(casarUrl('https://a.example/p', 'https://b.example/p')).toBeNull()
  })
  test('serviço repetido, resposta inválida e endereço desconhecido', async () => {
    const { id } = (await b.pedir('POST', '/api/destinos', servico())).corpo
    expect((await b.pedir('POST', '/api/destinos', servico())).status).toBe(409)
    expect((await b.pedir('PUT', `/api/destinos/${id}`, servico({ resposta: '{' }))).status).toBe(422)
    expect((await b.pedir('PUT', `/api/destinos/${id}`, servico({ resposta: '"{{ item.x }}"' }))).status).toBe(422)
    expect((await b.pedir('PUT', `/api/destinos/${id}`, servico({ status: 9 }))).status).toBe(400)
    const f = await b.criar(linear({ url: 'https://outro.example/x' }))
    expect((await b.pedir('POST', `/api/fluxos/${f.id}/executar`, {})).corpo.estado.h.erro).toContain('Resposta 404')
    expect((await b.pedir('GET', '/api/destinos')).corpo.chamadas).toHaveLength(2)
    expect((await b.pedir('DELETE', `/api/destinos/${id}`)).status).toBe(204)
    expect((await b.pedir('DELETE', `/api/destinos/${id}`)).status).toBe(404)
  })
  test('chave já atendida devolve a mesma resposta', async () => {
    await b.pedir('POST', '/api/destinos', servico())
    const p = { metodo: 'POST', url: 'https://api.example/x', corpo: { id: 1 }, chave: 'c' } as const
    const um = await b.ex.http(p)
    expect((await b.ex.http({ ...p, corpo: { id: 2 } })).corpo).toEqual(um.corpo)
  })
})

test('semente roda o motor de verdade e não se repete', async () => {
  await semear(b.db, t)
  const conta = () => b.db.get<{ n: number }>('SELECT count(*) n FROM execucao')!.n
  const antes = conta()
  expect(antes).toBeGreaterThan(40)
  await semear(b.db, t)
  expect(conta()).toBe(antes)
  const status = b.db.all<{ status: string }>('SELECT DISTINCT status FROM execucao').map((x) => x.status).sort()
  expect(status).toEqual(['falhou', 'ok', 'rodando'])
  const falhou = b.db.get<{ id: number }>("SELECT id FROM execucao WHERE status = 'falhou'")!
  await b.pedir('PUT', `/api/destinos/${b.db.get<{ id: number }>("SELECT id FROM destino WHERE modo = 'fora'")!.id}`, servico({ url: 'https://api.contabil.example/fechamentos' }))
  expect((await b.pedir('POST', `/api/execucoes/${falhou.id}/refazer`, { modo: 'falha' })).corpo.status).toBe('ok')
})
