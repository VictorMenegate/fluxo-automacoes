import { describe, expect, test } from 'vitest'
import { lerCron, proximoDisparo, proximosDisparos } from '../src/core/cron.ts'

const SP = 'America/Sao_Paulo'
const prox = (c: string, de: string, fuso = 'UTC') => { const t = proximoDisparo(lerCron(c), Date.parse(de), fuso); return t === null ? null : new Date(t).toISOString().slice(0, 16) }

describe('leitura', () => {
  test('listas, faixas, passos e nomes', () => {
    expect(lerCron('0,30 8-10 * * *')).toMatchObject({ minutos: [0, 30], horas: [8, 9, 10] })
    expect(lerCron('*/20 * * * *').minutos).toEqual([0, 20, 40])
    expect(lerCron('5/25 * * * *').minutos).toEqual([5, 30, 55])
    expect(lerCron('10-30/10 * * * *').minutos).toEqual([10, 20, 30])
    expect([...lerCron('0 0 * dez seg-SEX').semana]).toEqual([1, 2, 3, 4, 5])
    expect([...lerCron('0 0 * * 7').semana]).toEqual([0])
  })
  test.each([
    ['* * * *', 'cinco campos'], ['60 * * * *', 'fora de 0 a 59'], ['* 24 * * *', 'fora de 0 a 23'], ['* * 0 * *', 'fora de 1 a 31'], ['* * * 13 *', 'fora de 1 a 12'],
    ['*/0 * * * *', 'passo'], ['* * * * 5-1', 'invertido'], ['1,,2 * * * *', 'não vale'], ['a * * * *', 'não vale'], ['1-2-3 * * * *', 'não vale'], ['*/5/2 * * * *', 'passo'], ['-1 * * * *', 'não vale'],
  ])('%s é recusado', (c, msg) => expect(() => lerCron(c)).toThrow(msg))
})

describe('próximo disparo', () => {
  test('é sempre depois, nunca no próprio instante', () => {
    expect(prox('0 8 * * *', '2026-03-10T07:59:59Z')).toBe('2026-03-10T08:00')
    expect(prox('0 8 * * *', '2026-03-10T08:00:00Z')).toBe('2026-03-11T08:00')
    expect(prox('* * * * *', '2026-12-31T23:59:30Z')).toBe('2027-01-01T00:00')
  })
  test('dias úteis pulam o fim de semana', () => expect(prox('0 8 * * 1-5', '2026-12-18T09:00:00Z')).toBe('2026-12-21T08:00'))
  test('dia e semana preenchidos: basta um', () => {
    expect(prox('0 0 13 * 5', '2026-12-01T00:00:00Z')).toBe('2026-12-04T00:00')
    expect(prox('0 0 13 * 5', '2026-12-11T00:00:00Z')).toBe('2026-12-13T00:00')
  })
  test('datas raras e impossíveis', () => {
    expect(prox('0 0 29 2 *', '2026-01-01T00:00:00Z')).toBe('2028-02-29T00:00')
    expect(prox('0 0 29 2 *', '2096-03-01T00:00:00Z')).toBe('2104-02-29T00:00')
    expect(prox('0 0 31 2 *', '2026-01-01T00:00:00Z')).toBeNull()
  })
  test('usa o relógio do fuso, inclusive na virada do dia', () => {
    expect(prox('0 8 * * *', '2026-12-22T10:00:00Z', SP)).toBe('2026-12-22T11:00')
    expect(prox('30 23 22 12 *', '2026-12-23T01:00:00Z', SP)).toBe('2026-12-23T02:30')
  })
  test('hora pulada no horário de verão não dispara; a repetida dispara uma vez', () => {
    const NY = 'America/New_York'
    expect(prox('30 2 * * *', '2026-03-08T05:00:00Z', NY)).toBe('2026-03-09T06:30')
    expect(prox('30 1 * * *', '2026-11-01T04:00:00Z', NY)).toBe('2026-11-01T05:30')
    expect(prox('30 1 * * *', '2026-11-01T05:30:00Z', NY)).toBe('2026-11-02T06:30')
  })
  test('sequência e fuso inválido', () => {
    expect(proximosDisparos(lerCron('0 */6 * * *'), Date.parse('2026-01-01T05:00:00Z'), 'UTC', 3).map((t) => new Date(t).getUTCHours())).toEqual([6, 12, 18])
    expect(() => prox('* * * * *', '2026-01-01T00:00:00Z', 'Marte/Base')).toThrow('não existe')
  })
})
