import { useEffect, useState } from 'react'
import type { StatusExecucao } from '../../core/tipos.ts'
import { api, useDados } from '../kit/api.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Estado, Folha, Selo, tentar, Vazio } from '../kit/ui.tsx'
import { duracaoTexto, ORIGENS, quando, STATUS, type LinhaExecucao, type ResumoFluxo } from '../tipos.ts'

type Filtro = StatusExecucao | 'todas'
const SITUACOES: [Filtro, string][] = [['todas', 'Todas'], ['falhou', 'Com falha'], ['rodando', 'Esperando'], ['ok', 'Concluídas'], ['cancelada', 'Canceladas']]
export function Execucoes({ busca }: { busca: URLSearchParams }) {
  const status = (['ok', 'falhou', 'rodando', 'cancelada'].includes(busca.get('status') ?? '') ? busca.get('status') : 'todas') as Filtro
  const fluxo = busca.get('fluxo') ?? ''
  const q = new URLSearchParams({ ...(fluxo && { fluxo }), ...(status !== 'todas' && { status }) })
  const url = `/api/execucoes?${q}`
  const dados = useDados<{ linhas: LinhaExecucao[]; mais: boolean }>(url)
  const fluxos = useDados<ResumoFluxo[]>('/api/fluxos')
  const [resto, setResto] = useState<{ url: string; linhas: LinhaExecucao[]; mais: boolean } | null>(null)
  useEffect(() => { setResto(null) }, [url])
  const depois = resto?.url === url ? resto : null
  const linhas = [...(dados.dados?.linhas ?? []), ...(depois?.linhas ?? [])]
  const filtrar = (x: { status?: string; fluxo?: string }) => {
    const n = new URLSearchParams({ status, fluxo, ...x })
    for (const [k, v] of [...n]) if (!v || v === 'todas') n.delete(k)
    ir(`/execucoes${n.size ? `?${n}` : ''}`)
  }
  const dias = new Map<string, LinhaExecucao[]>()
  for (const l of linhas) { const dia = quando(l.criada_em).split(', ')[0]!; dias.set(dia, [...(dias.get(dia) ?? []), l]) }
  const mais = depois ? depois.mais : dados.dados?.mais
  return (
    <Folha titulo="Execuções" className="diario">
      <div className="filtros">
        <div className="opcoes" role="group" aria-label="Situação">{SITUACOES.map(([s, r]) => <button type="button" key={s} aria-pressed={s === status} onClick={() => filtrar({ status: s })}>{s === 'todas' ? <span data-rotulo={r}>{r}</span> : <Selo tom={STATUS[s].tom}><span data-rotulo={r}>{r}</span></Selo>}</button>)}</div>
        <div className="opcoes" role="group" aria-label="Fluxo">{[{ id: '', nome: 'Todos os fluxos' }, ...(fluxos.dados ?? [])].map((f) => <button type="button" key={f.id} aria-pressed={String(f.id) === fluxo} onClick={() => filtrar({ fluxo: String(f.id) })}><span data-rotulo={f.nome}>{f.nome}</span></button>)}</div>
      </div>
      <div className="rolo">
        <Estado {...dados}>
          {!linhas.length && <Vazio>Nenhuma execução</Vazio>}
          {[...dias].map(([dia, doDia]) => (
            <section key={dia} className="dia"><h2>{dia}</h2><ol>{doDia.map((l) => {
              const refeita = l.status === 'falhou' && !!l.resolvida
              return (
                <li key={l.id} className={`tom-${refeita ? 'neutro' : STATUS[l.status].tom} s-${refeita ? 'refeita' : l.status}`}><a className="registro" href={`#/execucoes/${l.id}`}>
                  <time>{quando(l.criada_em).split(', ')[1]}</time><i className="jaque" aria-hidden="true" />
                  <span className="quem"><b>{l.fluxo}</b><small>{ORIGENS[l.origem]}{l.refaz_de ? ` de ${l.refaz_de}` : ''}</small></span>
                  <span className="fim">{refeita ? 'Refeita' : STATUS[l.status].rotulo}</span>
                  <span className="ocorrencia">{l.erro}{l.erro && l.retentativas > 0 && <small>{l.retentativas === 1 ? 'tentou de novo uma vez' : `tentou de novo ${l.retentativas} vezes`}</small>}</span>
                  <span className="durou">{l.terminada_em ? duracaoTexto(l.terminada_em - l.criada_em) : l.acordar_em ? `acorda ${quando(l.acordar_em)}` : 'na fila'}</span>
                  <span className="id">{l.id}</span>
                </a></li>
              )
            })}</ol></section>
          ))}
          {mais && <Botao onClick={() => tentar(async () => { const r = await api<{ linhas: LinhaExecucao[]; mais: boolean }>(`${url}${q.size ? '&' : ''}antes=${linhas.at(-1)!.id}`); setResto({ url, linhas: [...(depois?.linhas ?? []), ...r.linhas], mais: r.mais }) })}>Mostrar mais</Botao>}
        </Estado>
      </div>
    </Folha>
  )
}
