import { useEffect, useState } from 'react'
import type { StatusExecucao } from '../../core/tipos.ts'
import { api, useDados } from '../kit/api.ts'
import { ir } from '../kit/rota.ts'
import { Abas, Botao, Cartao, Estado, Selo, Tabela, tentar, Topo } from '../kit/ui.tsx'
import { duracaoTexto, ORIGENS, quando, STATUS, type LinhaExecucao, type ResumoFluxo } from '../tipos.ts'

type Filtro = StatusExecucao | 'todas'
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
  return (
    <>
      <Topo titulo="Execuções"><select aria-label="Fluxo" value={fluxo} onChange={(e) => filtrar({ fluxo: e.target.value })}><option value="">Todos os fluxos</option>{fluxos.dados?.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></Topo>
      <Abas<Filtro> atual={status} aoTrocar={(s) => filtrar({ status: s })} itens={[{ id: 'todas', rotulo: 'Todas' }, { id: 'falhou', rotulo: 'Com falha' }, { id: 'rodando', rotulo: 'Esperando' }, { id: 'ok', rotulo: 'Concluídas' }, { id: 'cancelada', rotulo: 'Canceladas' }]} />
      <Cartao><Estado {...dados}>
        <Tabela linhas={linhas} chave={(l) => l.id} aoAbrir={(l) => ir(`/execucoes/${l.id}`)} vazio="Nenhuma execução" colunas={[
          { titulo: '', ver: (l) => <Selo tom={l.status === 'falhou' && l.resolvida ? 'neutro' : STATUS[l.status].tom}>{l.status === 'falhou' && l.resolvida ? 'Refeita' : STATUS[l.status].rotulo}</Selo> },
          { titulo: 'Fluxo', ver: (l) => <>{l.fluxo}<small>{ORIGENS[l.origem]}{l.refaz_de ? ` de ${l.refaz_de}` : ''}</small></> },
          { titulo: 'Começou', ver: (l) => quando(l.criada_em) },
          { titulo: 'Durou', ver: (l) => (l.terminada_em ? duracaoTexto(l.terminada_em - l.criada_em) : l.acordar_em ? `acorda ${quando(l.acordar_em)}` : 'na fila') },
          { titulo: 'Ocorrência', ver: (l) => l.erro && <div className={l.status === 'falhou' ? '' : 'mudo'}>{l.erro}{l.retentativas > 0 && <small>{l.retentativas === 1 ? 'tentou de novo uma vez' : `tentou de novo ${l.retentativas} vezes`}</small>}</div> },
          { titulo: 'Nº', num: true, ver: (l) => l.id },
        ]} />
      </Estado></Cartao>
      {(depois ? depois.mais : dados.dados?.mais) && <Botao onClick={() => tentar(async () => { const r = await api<{ linhas: LinhaExecucao[]; mais: boolean }>(`${url}${q.size ? '&' : ''}antes=${linhas.at(-1)!.id}`); setResto({ url, linhas: [...(depois?.linhas ?? []), ...r.linhas], mais: r.mais }) })}>Mostrar mais</Botao>}
    </>
  )
}
