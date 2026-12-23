import { useState } from 'react'
import type { Item, Json } from '../../core/tipos.ts'
import { api, useDados } from '../kit/api.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Dialogo, Estado, Folha, Tabela, tentar, Vazio, Xis, type Coluna } from '../kit/ui.tsx'
import { quando } from '../tipos.ts'

interface Registro { id: number; chave: string; dados: Item; execucao_id: number | null; em: number }
const curto = (v: Json | undefined) => (v === undefined || v === null ? '' : typeof v === 'boolean' ? (v ? 'sim' : 'não') : Array.isArray(v) ? `${v.length} ${v.length === 1 ? 'item' : 'itens'}` : typeof v === 'object' ? Object.values(v).filter((x) => typeof x !== 'object').join(', ') : String(v))

export function Listas({ id }: { id?: number }) {
  const listas = useDados<{ id: number; nome: string; total: number; em: number | null }[]>('/api/listas')
  const atual = id ?? listas.dados?.[0]?.id
  return (
    <Folha titulo="Listas" className="arquivo">
      <Estado {...listas}>{listas.dados?.length ? <>
        <nav className="armario" aria-label="Listas"><svg className="tampo" viewBox="0 0 320 26" preserveAspectRatio="none" aria-hidden="true"><path d="M22 0H298L320 26H0Z" /></svg>
          <div className="gavetas">{listas.dados.map((l) => <a key={l.id} href={`#/listas/${l.id}`} aria-current={l.id === atual ? 'page' : undefined}><span className="etiqueta"><span>{l.nome}</span><small>{l.em ? quando(l.em) : 'vazia'}</small></span><b>{l.total}</b><i className="puxador" aria-hidden="true" /></a>)}</div></nav>
        {atual !== undefined && <Lista key={atual} id={atual} aoMudar={listas.recarregar} />}
      </> : <Vazio>Os nós “Gravar” criam as listas</Vazio>}</Estado>
    </Folha>
  )
}

function Lista({ id, aoMudar }: { id: number; aoMudar: () => void }) {
  const lista = useDados<{ nome: string; registros: Registro[] }>(`/api/listas/${id}`)
  const [aberto, setAberto] = useState<number | null>(null)
  const [apagar, setApagar] = useState(false)
  const regs = lista.dados?.registros ?? []
  const ver = regs.find((r) => r.id === aberto)
  const campos = [...new Set(regs.flatMap((r) => Object.keys(r.dados)))].slice(0, 7)
  const colunas: Coluna<Registro>[] = [
    // Com a ficha aberta, a planilha mostra só o que identifica a linha.
    ...campos.slice(0, ver ? 3 : 7).map((c): Coluna<Registro> => ({ titulo: c, num: regs.every((r) => typeof (r.dados[c] ?? 0) === 'number'), ver: (r) => curto(r.dados[c]) })),
    { titulo: 'gravado', ver: (r) => quando(r.em) },
  ]
  return (
    <div className={`planilha ${ver ? 'com-ficha' : ''}`}>
      <Estado {...lista}>
        <header className="planilha-topo"><h2>{lista.dados?.nome}</h2><Botao pequeno tipo="fantasma" onClick={() => setApagar(true)}>Apagar lista</Botao></header>
        <div className="grade-dados"><Tabela linhas={regs} chave={(r) => r.id} colunas={colunas} aberta={ver?.id} aoAbrir={(r) => setAberto(r.id === aberto ? null : r.id)} vazio="Lista vazia" /></div>
        {ver && <aside className="ficha" aria-label={`Registro ${ver.chave}`}>
          <header><h2>{ver.chave}</h2><button type="button" className="fechar" aria-label="Fechar registro" onClick={() => setAberto(null)}><Xis /></button></header>
          <p className="mudo">Gravado {quando(ver.em)}{ver.execucao_id && <> pela <a href={`#/execucoes/${ver.execucao_id}`}>execução {ver.execucao_id}</a></>}</p>
          <dl className="campos-ficha" tabIndex={0}>{Object.entries(ver.dados).map(([k, v]) => <div key={k} className={v && typeof v === 'object' ? 'fundo-json' : ''}><dt>{k}</dt><dd>{v && typeof v === 'object' ? <pre>{JSON.stringify(v, null, 2)}</pre> : curto(v)}</dd></div>)}</dl>
          <div><Botao tipo="perigo" onClick={async () => { if (await tentar(() => api(`/api/registros/${ver.id}`, 'DELETE'), 'Registro apagado')) { setAberto(null); void lista.recarregar(); aoMudar() } }}>Apagar registro</Botao></div>
        </aside>}
        {apagar && <Dialogo titulo={`Apagar “${lista.dados?.nome}”?`} aoFechar={() => setApagar(false)} pe={<><Botao onClick={() => setApagar(false)}>Voltar</Botao><Botao tipo="perigo" onClick={async () => { if (await tentar(() => api(`/api/listas/${id}`, 'DELETE'), 'Lista apagada')) { setApagar(false); aoMudar(); ir('/listas') } }}>Apagar</Botao></>}><p>{regs.length === 1 ? 'O registro vai junto.' : 'Todos os registros vão junto.'} Um fluxo que grava nela cria outra na próxima vez.</p></Dialogo>}
      </Estado>
    </div>
  )
}
