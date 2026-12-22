import type { Grafo, Ligacao, No, Params, Porta, TipoNo } from '../src/core/tipos.ts'

const padrao: Params = {
  manual: { exemplo: '{}' }, webhook: { exemplo: '{}' }, agenda: { cron: '0 8 * * *', fuso: 'UTC' },
  filtro: { condicao: 'true' }, condicao: { condicao: 'true' }, transformar: { campos: [{ nome: 'x', valor: '1' }], manter: true },
  esperar: { quantidade: 10, unidade: 'min' }, gravar: { lista: 'Saída', chave: '' },
  http: { metodo: 'POST', url: 'https://api.example/x', corpo: '{"id":"{{ item.id }}"}', modo: 'juntar', guardar: 'resposta', tentativas: 3, espera: 2, limite: 1000 },
}
export const no = <T extends TipoNo>(id: string, tipo: T, params: Partial<Params[T]> = {}) =>
  ({ id, tipo, nome: id, x: 0, y: 0, params: { ...padrao[tipo], ...params } }) as unknown as No
/** "a>b" liga pela saída comum; "a.sim>b" escolhe a porta. */
export const grafo = (nos: No[], ...ligacoes: string[]): Grafo => ({
  nos,
  ligacoes: ligacoes.map((l): Ligacao => { const [de, para] = l.split('>') as [string, string]; const [id, porta = 'saida'] = de.split('.') as [string, Porta?]; return { de: id, porta, para } }),
})
