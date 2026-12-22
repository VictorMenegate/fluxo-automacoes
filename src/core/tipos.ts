export type Json = null | boolean | number | string | Json[] | { [k: string]: Json }
/** O que corre pelas ligações: sempre uma lista de objetos. */
export type Item = { [k: string]: Json }

export interface Params {
  manual: { exemplo: string }
  agenda: { cron: string; fuso: string }
  webhook: { exemplo: string }
  filtro: { condicao: string }
  condicao: { condicao: string }
  transformar: { campos: { nome: string; valor: string }[]; manter: boolean }
  esperar: { quantidade: number; unidade: Unidade }
  http: {
    metodo: Metodo; url: string; corpo: string
    /** juntar: a resposta entra no item, no campo `guardar`. itens: cada elemento da resposta vira um item. */
    modo: 'juntar' | 'itens'; guardar: string
    tentativas: number; espera: number; limite: number
  }
  gravar: { lista: string; chave: string }
}
export type Unidade = 's' | 'min' | 'h' | 'd'
export type Metodo = 'GET' | 'POST' | 'PUT' | 'DELETE'
export type TipoNo = keyof Params
export type NoDe<T extends TipoNo> = { id: string; tipo: T; nome: string; x: number; y: number; params: Params[T] }
export type No = { [T in TipoNo]: NoDe<T> }[TipoNo]
export type Porta = 'saida' | 'sim' | 'nao' | 'erro'
export interface Ligacao { de: string; porta: Porta; para: string }
export interface Grafo { nos: No[]; ligacoes: Ligacao[] }

export interface PedidoHttp { metodo: Metodo; url: string; corpo: Json; chave: string }
export interface RespostaHttp { status: number; corpo: Json; ms: number }
/** Porta de saída do motor. Aqui só existe o simulador local. */
export type Http = (p: PedidoHttp) => Promise<RespostaHttp>

export type StatusNo = 'pendente' | 'esperando' | 'ok' | 'pulado' | 'falhou'
export type StatusExecucao = 'rodando' | 'ok' | 'falhou' | 'cancelada'
