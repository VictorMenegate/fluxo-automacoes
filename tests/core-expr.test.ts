import { describe, expect, test } from 'vitest'
import { analisarModelo, avaliar, avaliarCondicao, ErroExpr, preencher, preencherJson, preencherUrl } from '../src/core/expr.ts'

const ctx = { item: { total: 129.9, nome: 'Ana', tags: ['novo', 'vip'], frete: null, cliente: { uf: 'SP' }, linhas: [{ qtd: 2 }, { qtd: 3 }] }, indice: 0, execucao: { id: 7 } }
const v = (f: string) => avaliar(f, ctx)
const posDe = (fn: () => unknown) => { try { fn() } catch (e) { return (e as ErroExpr).pos } return 'não falhou' }

describe('cálculo', () => {
  test.each([
    ['1 + 2 * 3', 7], ['(1 + 2) * 3', 9], ['10 - 4 - 3', 3], ['7 % 4', 3], ['-2 * -3', 6], ['2 - -1', 3],
    ['1 < 2 && 2 < 3', true], ['true || false && false', true], ['!(1 == 2)', true], ['!!true', true],
    ['1 > 2 ? "a" : 2 > 1 ? "b" : "c"', 'b'], ['null ?? "x"', 'x'], ['0 ?? 5', 0], ['"b" > "a"', true],
    ['"total: " + 3', 'total: 3'], ["'it\\'s'", "it's"], ['[1, 2][1]', 2], ['[]', []],
  ])('%s', (f, r) => expect(v(f)).toEqual(r))

  test('lê campos, listas e o que não existe', () => {
    expect(v('item.cliente.uf')).toBe('SP')
    expect(v('item["nome"]')).toBe('Ana')
    expect(v('item.tags[1]')).toBe('vip')
    expect(v('item.tags[9]')).toBeNull()
    expect(v('item.nada.fundo')).toBeNull()
  })
  test('não converte tipos em silêncio', () => {
    expect(v('"1" == 1')).toBe(false)
    expect(() => v('"3" * 2')).toThrow('“*” não combina texto com número')
    expect(() => v('item.frete + 1')).toThrow('vazio com número')
    expect(() => v('item.cliente == item.cliente')).toThrow('valores simples')
    expect(() => v('1 && true')).toThrow('Esperava sim ou não')
    expect(() => v('1 / 0')).toThrow('Divisão por zero')
  })
  test('curto-circuito não calcula o outro lado', () => {
    expect(v('false && 1 / 0 > 1')).toBe(false)
    expect(v('true ? 1 : 1 / 0')).toBe(1)
  })
})

describe('funções', () => {
  test.each([
    ['maiusculas("ação")', 'AÇÃO'], ['contem(item.tags, "vip")', true], ['contem("abc", "z")', false], ['tamanho(item.tags)', 2],
    ['soma(item.linhas, "qtd")', 5], ['soma([1, 2])', 3], ['arredondar(1.005, 2)', 1.01], ['arredondar(-2.5)', -3], ['arredondar(0.0000001, 2)', 0],
    ['reais(123456789)', 'R$ 1.234.567,89'], ['reais(-5)', '-R$ 0,05'], ['numero(" 12.5 ")', 12.5], ['juntar(dividir("a-b", "-"), "+")', 'a+b'],
    ['substituir("a.b.c", ".", "")', 'abc'], ['minimo(3, 2)', 2],
  ])('%s', (f, r) => expect(v(f)).toEqual(r))
  test('recusa argumento errado', () => {
    expect(() => v('numero("1,5")')).toThrow('não é número')
    expect(() => v('soma(item.linhas, "nada")')).toThrow('soma: esperava número, veio vazio')
    expect(() => v('maiusculas()')).toThrow('Use maiusculas(texto)')
    expect(() => v('substituir("a", "", "b")')).toThrow('vazio')
  })
})

describe('segurança', () => {
  test.each(['constructor', 'process', 'globalThis', 'item.constructor("x")', 'eval("1")', 'constructor("x")', 'item = 1', 'item; 1', '`x`', 'toString()'])('%s não passa', (f) => {
    expect(() => v(f)).toThrow(ErroExpr)
  })
  test('a cadeia de protótipos é invisível', () => {
    expect(v('item.constructor')).toBeNull()
    expect(v('item.__proto__')).toBeNull()
    expect(v('item["toString"]')).toBeNull()
  })
  test('expressões patológicas param com erro, não com estouro de pilha', () => {
    expect(() => v(`${'('.repeat(1500)}1${')'.repeat(1500)}`)).toThrow('aninhada demais')
    expect(() => v(`${'!'.repeat(1500)}true`)).toThrow('aninhada demais')
    expect(() => v('1'.padEnd(5000, '+1'))).toThrow('4000')
    expect(v('1'.padEnd(3999, '+1'))).toBe(2000)
  })
})

describe('erros apontam a posição', () => {
  test.each([['1 +', 3], ['item.total = 2', 11], ['(1 + 2', 6], ['item.', 5], ['"abc', 0], ['foo.bar', 0], ['1 2', 2], ['1 ? 2', 5], ['nada(1)', 0]])('%s', (f, pos) => {
    expect(posDe(() => v(f))).toBe(pos)
  })
})

describe('modelos', () => {
  test('sozinha conserva o tipo; no meio de texto vira texto', () => {
    expect(preencher('{{ item.total }}', ctx)).toBe(129.9)
    expect(preencher('Olá, {{item.nome}}! {{ item.tags[0] }}', ctx)).toBe('Olá, Ana! novo')
    expect(preencher('[{{ item.frete }}]', ctx)).toBe('[]')
    expect(preencher('sem nada }}', ctx)).toBe('sem nada }}')
    expect(preencher('', ctx)).toBe('')
  })
  test('}} dentro de aspas não fecha', () => expect(preencher('{{ "}}" }}{{ 1 }}', ctx)).toBe('}}1'))
  test('aberta sem fechar é erro', () => {
    expect(() => analisarModelo('a {{ 1')).toThrow('Faltou fechar com }}')
    expect(() => analisarModelo('{{ }}')).toThrow('incompleta')
  })
  test('endereço codifica o valor', () => expect(preencherUrl('https://x.example/a/{{ item.p }}/b', { item: { p: '../z?q=1' } })).toBe('https://x.example/a/..%2Fz%3Fq%3D1/b'))
  test('JSON preenchido não quebra com aspas no dado', () => {
    expect(preencherJson({ a: '{{ item.x }}', b: ['{{ 1 + 1 }}'] }, { item: { x: '","admin":true' } })).toEqual({ a: '","admin":true', b: [2] })
  })
  test('condição exige sim ou não', () => {
    expect(avaliarCondicao('item.total > 100', ctx)).toBe(true)
    expect(() => avaliarCondicao('item.totl', ctx)).toThrow('deu vazio')
  })
})
