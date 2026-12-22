import { useState } from 'react'
import type { Item, Json } from '../../core/tipos.ts'
import { api, useDados } from '../kit/api.ts'
import { ir } from '../kit/rota.ts'
import { Abas, Botao, Cartao, Dialogo, Estado, Tabela, tentar, Topo, Vazio, type Coluna } from '../kit/ui.tsx'
import { quando } from '../tipos.ts'

interface Registro { id: number; chave: string; dados: Item; execucao_id: number | null; em: number }
const curto = (v: Json | undefined) => (v === undefined || v === null ? '' : typeof v === 'boolean' ? (v ? 'sim' : 'não') : Array.isArray(v) ? `${v.length} ${v.length === 1 ? 'item' : 'itens'}` : typeof v === 'object' ? Object.values(v).filter((x) => typeof x !== 'object').join(', ') : String(v))

export function Listas({ id }: { id?: number }) {
  const listas = useDados<{ id: number; nome: string; total: number }[]>('/api/listas')
  const atual = id ?? listas.dados?.[0]?.id
  return (
    <>
      <Topo titulo="Listas" />
      <Estado {...listas}>{listas.dados?.length ? <>
        <Abas atual={String(atual)} aoTrocar={(i) => ir(`/listas/${i}`)} itens={listas.dados.map((l) => ({ id: String(l.id), rotulo: l.nome, conta: l.total }))} />
        {atual !== undefined && <Lista key={atual} id={atual} aoMudar={listas.recarregar} />}
      </> : <Cartao><Vazio>Os nós “Gravar” criam as listas</Vazio></Cartao>}</Estado>
    </>
  )
}

function Lista({ id, aoMudar }: { id: number; aoMudar: () => void }) {
  const lista = useDados<{ nome: string; registros: Registro[] }>(`/api/listas/${id}`)
  const [ver, setVer] = useState<Registro | null>(null)
  const [apagar, setApagar] = useState(false)
  const regs = lista.dados?.registros ?? []
  const campos = [...new Set(regs.flatMap((r) => Object.keys(r.dados)))].slice(0, 7)
  const colunas: Coluna<Registro>[] = [
    ...campos.map((c): Coluna<Registro> => ({ titulo: c, num: regs.every((r) => typeof (r.dados[c] ?? 0) === 'number'), ver: (r) => curto(r.dados[c]) })),
    { titulo: 'Gravado', ver: (r) => <>{quando(r.em)}{r.execucao_id && <small><a href={`#/execucoes/${r.execucao_id}`}>execução {r.execucao_id}</a></small>}</> },
  ]
  return (
    <Estado {...lista}>
      <Cartao><Tabela linhas={regs} chave={(r) => r.id} colunas={colunas} aoAbrir={setVer} vazio="Lista vazia" /></Cartao>
      <div><Botao pequeno tipo="perigo" onClick={() => setApagar(true)}>Apagar lista</Botao></div>
      {ver && <Dialogo titulo={ver.chave} aoFechar={() => setVer(null)} pe={<Botao tipo="perigo" onClick={async () => { if (await tentar(() => api(`/api/registros/${ver.id}`, 'DELETE'), 'Registro apagado')) { setVer(null); void lista.recarregar(); aoMudar() } }}>Apagar registro</Botao>}><pre className="json">{JSON.stringify(ver.dados, null, 2)}</pre></Dialogo>}
      {apagar && <Dialogo titulo={`Apagar “${lista.dados?.nome}”?`} aoFechar={() => setApagar(false)} pe={<><Botao onClick={() => setApagar(false)}>Voltar</Botao><Botao tipo="perigo" onClick={async () => { if (await tentar(() => api(`/api/listas/${id}`, 'DELETE'), 'Lista apagada')) { aoMudar(); ir('/listas') } }}>Apagar</Botao></>}><p>{regs.length === 1 ? 'O registro vai junto.' : 'Todos os registros vão junto.'} Um fluxo que grava nela cria outra na próxima vez.</p></Dialogo>}
    </Estado>
  )
}
