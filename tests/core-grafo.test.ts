import { describe, expect, test } from 'vitest'
import { alcancaveis, impedimento, lerItens, ordenar, organizar, temErro, validar } from '../src/core/grafo.ts'
import { grafo, no } from './ajuda.ts'

const agora = Date.parse('2026-12-22T12:00:00Z')
const textos = (g: Parameters<typeof validar>[0]) => validar(g, agora).map((p) => `${p.no ?? '-'}: ${p.texto}`)

describe('ordem', () => {
  test('todo nó vem depois de quem o alimenta, mesmo declarado antes', () => {
    const g = grafo([no('d', 'gravar'), no('c', 'filtro'), no('b', 'filtro'), no('a', 'manual')], 'a>b', 'a>c', 'b>d', 'c>d')
    const { ordem, presos } = ordenar(g)
    expect(presos).toEqual([])
    for (const l of g.ligacoes) expect(ordem.indexOf(l.de)).toBeLessThan(ordem.indexOf(l.para))
  })
  test('aponta só quem está no círculo, não quem vem antes ou depois', () => {
    const g = grafo([no('a', 'manual'), no('b', 'filtro'), no('c', 'filtro'), no('d', 'gravar')], 'a>b', 'b>c', 'c>b', 'c>d')
    expect(ordenar(g).presos.sort()).toEqual(['b', 'c'])
  })
  test('nó solto não é alcançado', () => {
    const g = grafo([no('a', 'manual'), no('b', 'filtro'), no('s', 'filtro')], 'a>b', 's>b')
    expect([...alcancaveis(g)].sort()).toEqual(['a', 'b'])
  })
})

test('ligação nova: recusa com motivo', () => {
  const g = grafo([no('a', 'manual'), no('b', 'condicao'), no('c', 'filtro')], 'a>b', 'b.sim>c')
  const tentar = (de: string, porta: 'saida' | 'sim' | 'nao', para: string) => impedimento(g, { de, porta, para })
  expect(tentar('b', 'nao', 'c')).toBeNull()
  expect(tentar('b', 'saida', 'c')).toContain('não tem essa saída')
  expect(tentar('c', 'saida', 'a')).toContain('gatilho')
  expect(tentar('c', 'saida', 'b')).toContain('círculo')
  expect(tentar('c', 'saida', 'c')).toContain('círculo')
  expect(tentar('b', 'sim', 'c')).toContain('já existe')
  expect(tentar('x', 'saida', 'c')).toContain('sem nó')
})

describe('validação', () => {
  test('fluxo bom passa limpo', () => expect(validar(grafo([no('a', 'manual'), no('b', 'http'), no('c', 'gravar')], 'a>b', 'b>c'), agora)).toEqual([]))
  test('gatilho: nenhum ou mais de um', () => {
    expect(textos(grafo([no('b', 'gravar')]))).toEqual(['-: Falta um gatilho'])
    expect(textos(grafo([no('a', 'manual'), no('b', 'agenda')]))).toEqual(['b: Só pode haver um gatilho'])
  })
  test('nó solto é aviso e não impede', () => {
    const p = validar(grafo([no('a', 'manual'), no('b', 'gravar')]), agora)
    expect(p).toEqual([{ no: 'b', nivel: 'aviso', texto: 'Sem ligação com o gatilho, não roda' }])
    expect(temErro(p)).toBe(false)
  })
  test('círculo é erro em cada nó dele', () => {
    const g = grafo([no('a', 'manual'), no('b', 'transformar'), no('c', 'transformar')], 'a>b', 'b>c', 'c>b')
    expect(textos(g)).toEqual(['b: Está num círculo', 'c: Está num círculo'])
  })
  test.each([
    [no('n', 'filtro', { condicao: ' ' }), 'Falta a condição'],
    [no('n', 'condicao', { condicao: 'item.a >' }), 'Condição: A expressão está incompleta'],
    [no('n', 'transformar', { campos: [] }), 'Nenhum campo'],
    [no('n', 'transformar', { campos: [{ nome: '__proto__', valor: '1' }] }), 'use letras'],
    [no('n', 'transformar', { campos: [{ nome: 'a', valor: '1' }, { nome: 'a', valor: '2' }] }), 'repetido'],
    [no('n', 'transformar', { campos: [{ nome: 'a', valor: '{{ 1' }] }), 'Faltou fechar'],
    [no('n', 'esperar', { quantidade: 0 }), '30 dias'],
    [no('n', 'esperar', { quantidade: 31, unidade: 'd' }), '30 dias'],
    [no('n', 'http', { url: 'ftp://x' }), 'Endereço'],
    [no('n', 'http', { url: 'https://{{ item.host }}/x' }), 'domínio fixo'],
    [no('n', 'http', { url: 'https://api.example{{ item.x }}/x' }), 'domínio fixo'],
    [no('n', 'http', { corpo: '{a}' }), 'Corpo: JSON inválido'],
    [no('n', 'http', { corpo: '{"a":"{{ b }}"}' }), 'não existe'],
    [no('n', 'http', { guardar: 'a b' }), 'Guardar em'],
    [no('n', 'gravar', { lista: '' }), 'Falta a lista'],
  ])('%#: parâmetro ruim', (n, msg) => expect(textos(grafo([no('a', 'manual'), n], 'a>n')).join()).toContain(msg))
  test('agenda impossível e exemplo que não é objeto', () => {
    expect(textos(grafo([no('a', 'agenda', { cron: '0 0 30 2 *' })]))[0]).toContain('nunca acontece')
    expect(textos(grafo([no('a', 'webhook', { exemplo: '[1]' })]))[0]).toContain('objeto')
  })
})

test('entrada: objeto vira lista de um; vazia e enorme são recusadas', () => {
  expect(lerItens({ a: 1 })).toEqual([{ a: 1 }])
  expect(() => lerItens([])).toThrow('vazia')
  expect(() => lerItens(Array.from({ length: 501 }, () => ({})))).toThrow('500')
})

test('organizar põe cada nó à direita de quem o alimenta, sem sobrepor', () => {
  const g = organizar(grafo([no('a', 'manual'), no('b', 'condicao'), no('c', 'http'), no('d', 'esperar'), no('e', 'gravar')], 'a>b', 'b.sim>c', 'b.nao>d', 'c>e', 'd>e'))
  const em = (id: string) => g.nos.find((n) => n.id === id)!
  for (const l of g.ligacoes) expect(em(l.para).x).toBeGreaterThan(em(l.de).x)
  expect(new Set(g.nos.map((n) => `${n.x},${n.y}`)).size).toBe(5)
  expect(em('c').y).toBeLessThan(em('d').y)
  expect(Math.min(...g.nos.map((n) => n.y))).toBe(0)
})
