import { describe, expect, test } from 'vitest'
import { assinar, recusa } from '../src/core/assinatura.ts'
import { aplicar, aproveitar, estadoVazio, executarNo, iniciar, proximo, quadro, recuo, type Estado, type Passo } from '../src/core/motor.ts'
import type { Grafo, Http, Item, PedidoHttp } from '../src/core/tipos.ts'
import { grafo, no } from './ajuda.ts'

const semRede: Http = async () => { throw new Error('não era para chamar') }
/** Roda até dormir ou acabar, devolvendo a ordem dos nós. */
async function rodar(g: Grafo, estado: Estado, agora = 0, http: Http = semRede) {
  const ordem: string[] = []
  const gravados: string[] = []
  for (;;) {
    const a = proximo(g, estado, agora)
    if (a.acao === 'fim' || a.acao === 'dormir') return { estado, ordem, gravados, fim: a }
    ordem.push(a.no)
    if (a.acao === 'pular') { estado = aplicar(estado, a.no, [], { tipo: 'pular' }); continue }
    const r = await executarNo(g, g.nos.find((n) => n.id === a.no)!, a.entrada, estado[a.no]!, { agora, execucao: 1, raiz: 1, http })
    if (r.tipo === 'ok') gravados.push(...(r.gravacoes ?? []).map((x) => `${x.lista}:${x.chave}`))
    estado = aplicar(estado, a.no, a.entrada, r)
  }
}
const itens = (...ids: number[]): Item[] => ids.map((id) => ({ id }))

describe('caminhos', () => {
  test('condição divide os itens e o encontro junta os dois lados', async () => {
    const g = grafo([no('a', 'manual'), no('c', 'condicao', { condicao: 'item.id > 1' }), no('s', 'transformar', { campos: [{ nome: 'lado', valor: 'sim' }] }), no('n', 'transformar', { campos: [{ nome: 'lado', valor: 'não' }] }), no('f', 'gravar', { chave: '{{ item.id }}' })],
      'a>c', 'c.sim>s', 'c.nao>n', 's>f', 'n>f')
    const r = await rodar(g, iniciar(g, itens(1, 2, 3)))
    expect(r.fim).toEqual({ acao: 'fim', status: 'ok' })
    expect(r.ordem.at(-1)).toBe('f')
    expect(r.estado.f!.entrada).toEqual([{ id: 2, lado: 'sim' }, { id: 3, lado: 'sim' }, { id: 1, lado: 'não' }])
    expect(r.gravados).toEqual(['Saída:2', 'Saída:3', 'Saída:1'])
  })
  test('ramo sem itens é pulado até o fim, e o encontro ainda roda', async () => {
    const g = grafo([no('a', 'manual'), no('c', 'condicao', { condicao: 'item.id == 1' }), no('n', 'filtro'), no('n2', 'filtro'), no('f', 'gravar')], 'a>c', 'c.nao>n', 'n>n2', 'n2>f', 'c.sim>f')
    const { estado, fim } = await rodar(g, iniciar(g, itens(1)))
    expect([estado.n!.status, estado.n2!.status, estado.f!.status]).toEqual(['pulado', 'pulado', 'ok'])
    expect(fim).toMatchObject({ status: 'ok' })
  })
  test('ligação de nó solto não trava o fluxo', async () => {
    const g = grafo([no('a', 'manual'), no('solto', 'filtro'), no('f', 'gravar')], 'a>f', 'solto>f')
    const r = await rodar(g, iniciar(g, itens(1)))
    expect(r.ordem).toEqual(['f'])
  })
  test('transformar pode descartar os campos antigos', async () => {
    const g = grafo([no('a', 'manual'), no('t', 'transformar', { manter: false, campos: [{ nome: 'dobro', valor: '{{ item.id * 2 }}' }] })], 'a>t')
    expect((await rodar(g, iniciar(g, itens(4)))).estado.t!.saidas.saida).toEqual([{ dobro: 8 }])
  })
  test('erro diz o item, para o ramo e deixa o outro ramo terminar', async () => {
    const g = grafo([no('a', 'manual'), no('t', 'filtro', { condicao: 'item.id + 1 > 0' }), no('depois', 'gravar'), no('outro', 'gravar')], 'a>t', 't>depois', 'a>outro')
    const { estado, fim } = await rodar(g, iniciar(g, [{ id: 1 }, { id: null }]))
    expect(fim).toEqual({ acao: 'fim', status: 'falhou' })
    expect(estado.t!.erro).toBe('Item 2: “+” não combina vazio com número')
    expect([estado.depois!.status, estado.outro!.status]).toEqual(['pendente', 'ok'])
  })
  test('chave vazia numa gravação é erro', async () => {
    const g = grafo([no('a', 'manual'), no('f', 'gravar', { chave: '{{ item.x }}' })], 'a>f')
    expect((await rodar(g, iniciar(g, itens(1)))).estado.f!.erro).toContain('chave ficou vazia')
  })
})

test('espera dorme sem segurar o outro ramo e acorda na hora', async () => {
  const g = grafo([no('a', 'manual'), no('e', 'esperar', { quantidade: 10 }), no('f', 'gravar'), no('ja', 'gravar')], 'a>e', 'e>f', 'a>ja')
  const r = await rodar(g, iniciar(g, itens(1)), 1000)
  expect(r.fim).toEqual({ acao: 'dormir', ate: 601_000 })
  expect(r.estado.ja!.status).toBe('ok')
  expect((await rodar(g, r.estado, 600_999)).ordem).toEqual([])
  expect((await rodar(g, r.estado, 601_000)).ordem).toEqual(['e', 'f'])
})

describe('HTTP', () => {
  const g = grafo([no('a', 'manual'), no('h', 'http'), no('f', 'gravar')], 'a>h', 'h>f')
  const comErro = grafo([...g.nos, no('p', 'gravar', { lista: 'Pendências' })], 'a>h', 'h>f', 'h.erro>p')
  test('espera dobra e para em uma hora', () => expect([1, 2, 3, 4, 20].map((n) => recuo(5, n))).toEqual([5000, 10_000, 20_000, 40_000, 3_600_000]))

  test('só o item que falhou é tentado de novo, com a mesma chave', async () => {
    const pedidos: PedidoHttp[] = []
    const http: Http = async (p) => { pedidos.push(p); const id = (p.corpo as Item).id; return { status: id === 2 && pedidos.length < 4 ? 503 : 200, corpo: { recibo: id! }, ms: 5 } }
    const r = await rodar(g, iniciar(g, itens(1, 2, 3)), 0, http)
    expect(r.fim).toEqual({ acao: 'dormir', ate: 2000 })
    expect(r.estado.h!.erro).toBe('Resposta 503 (1 de 3 itens)')
    const r2 = await rodar(g, r.estado, 2000, http)
    expect(r2.fim).toEqual({ acao: 'fim', status: 'ok' })
    expect(pedidos.map((p) => (p.corpo as Item).id)).toEqual([1, 2, 3, 2])
    expect(pedidos[3]!.chave).toBe(pedidos[1]!.chave)
    expect(new Set(pedidos.map((p) => p.chave)).size).toBe(3)
    expect(r2.estado.f!.entrada).toEqual([1, 2, 3].map((id) => ({ id, resposta: { recibo: id } })))
  })
  test('desiste no limite de tentativas', async () => {
    const http: Http = async () => ({ status: 500, corpo: null, ms: 1 })
    let r = await rodar(g, iniciar(g, itens(1)), 0, http)
    r = await rodar(g, r.estado, 2000, http)
    expect(r.fim).toEqual({ acao: 'dormir', ate: 6000 })
    r = await rodar(g, r.estado, 6000, http)
    expect(r.fim).toEqual({ acao: 'fim', status: 'falhou' })
    expect(r.estado.h).toMatchObject({ status: 'falhou', tentativa: 3, erro: 'Resposta 500' })
  })
  test('4xx não é tentado de novo; 429 é', async () => {
    const com = (status: number) => rodar(g, iniciar(g, itens(1)), 0, async () => ({ status, corpo: null, ms: 1 }))
    expect((await com(404)).fim).toEqual({ acao: 'fim', status: 'falhou' })
    expect((await com(429)).fim).toMatchObject({ acao: 'dormir' })
  })
  test('demora e queda de conexão contam como passageiras', async () => {
    expect((await rodar(g, iniciar(g, itens(1)), 0, async () => ({ status: 200, corpo: 1, ms: 1001 }))).estado.h!.erro).toBe('Sem resposta em 1000 ms')
    expect((await rodar(g, iniciar(g, itens(1)), 0, async () => { throw new Error('caiu') })).estado.h).toMatchObject({ status: 'esperando', erro: 'Sem conexão: caiu' })
  })
  test('porta de erro leva só os itens que falharam e o fluxo segue', async () => {
    const http: Http = async (p) => ({ status: (p.corpo as Item).id === 2 ? 422 : 200, corpo: 'ok', ms: 1 })
    const { estado, fim } = await rodar(comErro, iniciar(comErro, itens(1, 2)), 0, http)
    expect(fim).toEqual({ acao: 'fim', status: 'ok' })
    expect(estado.f!.entrada).toEqual([{ id: 1, resposta: 'ok' }])
    expect(estado.p!.entrada).toEqual([{ id: 2, erro: { status: 422, mensagem: 'Resposta 422' } }])
  })
  test('expressão ruim num item não chama a rede por ele', async () => {
    const g2 = grafo([no('a', 'manual'), no('h', 'http', { corpo: '{"v":"{{ item.id * 1 }}"}' }), no('p', 'gravar')], 'a>h', 'h.erro>p')
    let n = 0
    const { estado } = await rodar(g2, iniciar(g2, [{ id: 'x' }, { id: 2 }]), 0, async () => { n++; return { status: 200, corpo: null, ms: 1 } })
    expect(n).toBe(1)
    expect(estado.p!.entrada).toHaveLength(1)
  })
  test('modo itens abre a lista da resposta e recusa o que não é lista', async () => {
    const g2 = grafo([no('a', 'manual'), no('h', 'http', { modo: 'itens', metodo: 'GET' })], 'a>h')
    expect((await rodar(g2, iniciar(g2, itens(1)), 0, async () => ({ status: 200, corpo: [{ s: 1 }, { s: 2 }], ms: 1 }))).estado.h!.saidas.saida).toHaveLength(2)
    expect((await rodar(g2, iniciar(g2, itens(1)), 0, async () => ({ status: 200, corpo: { s: 1 }, ms: 1 }))).estado.h!.status).toBe('falhou')
    expect((await rodar(g2, iniciar(g2, itens(1)), 0, async () => ({ status: 200, corpo: Array.from({ length: 501 }, () => ({})), ms: 1 }))).estado.h!.erro).toContain('500')
  })
})

describe('refazer da falha', () => {
  const g = grafo([no('a', 'manual'), no('t', 'transformar'), no('h', 'http', { tentativas: 1 }), no('f', 'gravar'), no('lado', 'gravar')], 'a>t', 't>h', 'h>f', 't>lado')
  const so2: Http = async (p) => ({ status: (p.corpo as Item).id === 2 ? 503 : 200, corpo: 1, ms: 1 })
  const falha = async () => (await rodar(g, iniciar(g, itens(1, 2)), 0, so2)).estado

  test('aproveita o que terminou e reenvia só o item que faltou', async () => {
    const e = aproveitar(g, await falha(), g)
    expect(Object.entries(e).filter(([, s]) => s.reuso).map(([id]) => id).sort()).toEqual(['a', 'lado', 't'])
    const vistos: unknown[] = []
    const r = await rodar(g, e, 0, async (p) => { vistos.push((p.corpo as Item).id); return { status: 200, corpo: 1, ms: 1 } })
    expect(vistos).toEqual([2])
    expect(r.ordem).toEqual(['h', 'f'])
    expect(r.estado.f!.entrada).toHaveLength(2)
  })
  test('mexer num nó refaz dele em diante; mover ou renomear não conta', async () => {
    const estado = await falha()
    const mudado = structuredClone(g)
    mudado.nos[1] = no('t', 'transformar', { manter: false })
    expect(Object.values(aproveitar(g, estado, mudado)).filter((s) => s.reuso)).toHaveLength(1)
    expect(aproveitar(g, estado, mudado).h!.feitos).toEqual({})
    const movido = structuredClone(g)
    Object.assign(movido.nos[1]!, { x: 900, nome: 'Outro nome' })
    expect(aproveitar(g, estado, movido).t!.reuso).toBe(true)
  })
  test('trocar o gatilho conserva a entrada recebida', async () => {
    const outro = grafo([no('novo', 'webhook'), ...g.nos.slice(1)], 'novo>t', 't>h', 'h>f', 't>lado')
    const e = aproveitar(g, await falha(), outro)
    expect(e.novo!.saidas.saida).toEqual(itens(1, 2))
    expect(e.t!.reuso).toBe(true)
  })
  test('ligação nova na entrada invalida o nó', async () => {
    const outro = grafo(g.nos, 'a>t', 't>h', 'h>f', 't>lado', 'a>lado')
    expect(aproveitar(g, await falha(), outro).lado!.reuso).toBe(false)
  })
})

test('quadro mostra o grafo em cada passo', () => {
  const g = grafo([no('a', 'manual'), no('h', 'http'), no('f', 'gravar'), no('p', 'gravar')], 'a>h', 'h>f', 'h.erro>p')
  const p = (id: string, tipo: Passo['tipo'], contagem: Passo['contagem'] = {}): Passo => ({ no: id, tipo, em: 0, erro: null, ate: null, contagem })
  const passos = [p('a', 'ok', { saida: 2 }), p('h', 'tentar'), p('h', 'ok', { saida: 2, erro: 0 }), p('f', 'ok'), p('p', 'pulado')]
  expect(quadro(g, passos, 0)).toEqual({ nos: {}, ligacoes: {}, atual: null })
  expect(quadro(g, passos, 2)).toMatchObject({ atual: 'h', nos: { h: { tipo: 'tentar', tentativas: 1 } }, ligacoes: { 'a.saida.h': 2 } })
  expect(quadro(g, passos, 5)).toMatchObject({ nos: { h: { tipo: 'ok', tentativas: 2 }, p: { tipo: 'pulado' } }, ligacoes: { 'h.saida.f': 2, 'h.erro.p': 0 } })
})

test('estado vazio é independente entre nós', () => { const a = estadoVazio(); a.feitos[0] = { ok: true, corpo: 1 }; expect(estadoVazio().feitos).toEqual({}) })

describe('assinatura', () => {
  const agora = 1_790_000_000_000
  const momento = '1790000000'
  test('confere, e recusa corpo, segredo, hora e formato errados', async () => {
    const a = await assinar('s3', momento, '{"a":"ç"}')
    expect(a).toMatch(/^sha256=[0-9a-f]{64}$/)
    expect(await recusa('s3', momento, '{"a":"ç"}', a, agora)).toBeNull()
    expect(await recusa('s3', momento, '{"a":"c"}', a, agora)).toContain('não confere')
    expect(await recusa('s4', momento, '{"a":"ç"}', a, agora)).toContain('não confere')
    expect(await recusa('s3', '1790000001', '{"a":"ç"}', a, agora)).toContain('não confere')
    expect(await recusa('s3', momento, '{"a":"ç"}', a, agora + 300_001)).toContain('tolerância')
    expect(await recusa('s3', '', '', a, agora)).toContain('x-momento')
    expect(await recusa('s3', momento, '', 'abc', agora)).toContain('x-assinatura')
  })
  test('bate com um valor calculado fora daqui', async () => {
    // printf '1790000000.{}' | openssl dgst -sha256 -hmac segredo
    expect(await assinar('segredo', momento, '{}')).toBe('sha256=e2511cc68393ff3cac5e8b5aab4823df893cd6d524983d70ebdc4f333e82b1df')
  })
})
