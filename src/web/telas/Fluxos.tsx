import { useState } from 'react'
import { gatilhoDe } from '../../core/grafo.ts'
import { api, useDados } from '../kit/api.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Campo, Dialogo, Estado, Selo, tentar, Topo } from '../kit/ui.tsx'
import { Miniatura } from '../Quadro.tsx'
import { quando, STATUS, TIPOS, type Fluxo, type ResumoFluxo } from '../tipos.ts'

export function Fluxos() {
  const fluxos = useDados<ResumoFluxo[]>('/api/fluxos')
  const [novo, setNovo] = useState<string | null>(null)
  const criar = () => tentar(async () => { const f = await api<Fluxo>('/api/fluxos', 'POST', { nome: novo }); ir(`/fluxos/${f.id}`) })
  return (
    <>
      <Topo titulo="Fluxos"><Botao tipo="primario" onClick={() => setNovo('')}>Novo fluxo</Botao></Topo>
      <Estado {...fluxos}><div className="fluxos">{fluxos.dados?.map((f) => {
        const g = gatilhoDe(f.grafo)
        return (
          <a key={f.id} className="cartao fluxo" href={`#/fluxos/${f.id}`}>
            <Miniatura grafo={f.grafo} />
            <h2>{f.nome}{f.erros ? <Selo tom="ruim">Rascunho</Selo> : f.ativo ? <Selo tom="bom">Ligado</Selo> : <Selo>{g?.tipo === 'manual' ? 'Manual' : 'Desligado'}</Selo>}</h2>
            <p className="mudo">{f.proxima_em ? `Próxima ${quando(f.proxima_em)}` : g ? TIPOS[g.tipo].rotulo : 'Sem gatilho'}</p>
            <div className="batidas" role="img" aria-label={`${f.ultimas.length} últimas execuções, ${f.ultimas.filter((e) => e.status === 'falhou').length} com falha`}>
              {f.ultimas.length ? f.ultimas.map((e) => <i key={e.id} className={`tom-${STATUS[e.status].tom}`} title={`${STATUS[e.status].rotulo}, ${quando(e.criada_em)}`} />) : <small className="mudo">Nunca rodou</small>}
            </div>
          </a>
        )
      })}</div></Estado>
      {novo !== null && <Dialogo titulo="Novo fluxo" aoFechar={() => setNovo(null)} pe={<Botao tipo="primario" disabled={!novo.trim()} onClick={criar}>Criar</Botao>}>
        <form onSubmit={(e) => { e.preventDefault(); if (novo.trim()) void criar() }}><Campo rotulo="Nome">{(id) => <input id={id} autoFocus maxLength={60} value={novo} onChange={(e) => setNovo(e.target.value)} />}</Campo></form>
      </Dialogo>}
    </>
  )
}
