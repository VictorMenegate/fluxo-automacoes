import { useEffect, useState } from 'react'
import type { StatusExecucao } from '../../core/tipos.ts'
import { api, useDados } from '../kit/api.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Estado, Folha, Selo, tentar, Vazio } from '../kit/ui.tsx'
import { Gravador } from '../Arte.tsx'
import { Icone } from '../Quadro.tsx'
import { duracaoTexto, ORIGENS, quando, STATUS, TIPOS, type LinhaExecucao, type ResumoFluxo } from '../tipos.ts'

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
  /** Os módulos do fluxo na ordem da mesa, da esquerda para a direita. */
  const trilhas = new Map(fluxos.dados?.map((f) => [f.id, [...f.grafo.nos].sort((a, b) => a.x - b.x || a.y - b.y)]))
  const dias = new Map<string, LinhaExecucao[]>()
  for (const l of linhas) { const dia = quando(l.criada_em).split(', ')[0]!; dias.set(dia, [...(dias.get(dia) ?? []), l]) }
  const mais = depois ? depois.mais : dados.dados?.mais
  return (
    <Folha titulo="Execuções" className="diario" arte={<Gravador />}>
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
                  <i className="jaque" aria-hidden="true" /><time>{quando(l.criada_em).split(', ')[1]}</time>
                  <span className="quem"><b>{l.fluxo}</b><small>{ORIGENS[l.origem]}{l.refaz_de ? ` de ${l.refaz_de}` : ''}, nº {l.id}</small></span>
                  <span className="modulos" aria-hidden="true">{trilhas.get(l.fluxo_id)?.map((n) => <i key={n.id} className={`g-${TIPOS[n.tipo].grupo}`}><svg viewBox="0 0 20 20"><Icone tipo={n.tipo} /></svg></i>)}</span>
                  <span className="desfecho"><b className="fim">{refeita ? 'Refeita' : STATUS[l.status].rotulo}</b>{l.erro && <small>{l.erro}</small>}</span>
                  <span className="durou">{l.terminada_em ? duracaoTexto(l.terminada_em - l.criada_em) : l.acordar_em ? `acorda ${quando(l.acordar_em)}` : 'na fila'}{l.retentativas > 0 && <small>{l.retentativas + 1} tentativas</small>}</span>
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
