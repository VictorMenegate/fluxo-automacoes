import { useState } from 'react'
import { gatilhoDe } from '../../core/grafo.ts'
import { api, useDados } from '../kit/api.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Campo, Dialogo, Estado, Folha, tentar, Vazio } from '../kit/ui.tsx'
import { Miniatura } from '../Quadro.tsx'
import { quando, STATUS, TIPOS, type Fluxo, type ResumoFluxo } from '../tipos.ts'

export function Fluxos() {
  const fluxos = useDados<ResumoFluxo[]>('/api/fluxos')
  const [novo, setNovo] = useState<string | null>(null)
  const criar = () => tentar(async () => { const f = await api<Fluxo>('/api/fluxos', 'POST', { nome: novo }); ir(`/fluxos/${f.id}`) })
  // O maior desenho ganha a bancada larga; os outros seguem na ordem em que nasceram.
  const lista = fluxos.dados ?? []
  const maior = lista.reduce<ResumoFluxo | undefined>((m, f) => (!m || f.grafo.nos.length > m.grafo.nos.length ? f : m), undefined)
  const ordem = maior ? [maior, ...lista.filter((f) => f !== maior)] : []
  return (
    <Folha titulo="Fluxos" className="estante" acoes={<Botao tipo="tinta" onClick={() => setNovo('')}>Novo fluxo</Botao>}>
      <div className="rolo"><Estado {...fluxos}>
        {!ordem.length && <Vazio>Nenhum fluxo ainda</Vazio>}
        <ul className="bancadas">{ordem.map((f) => {
          const g = gatilhoDe(f.grafo)
          const [estado, rotulo] = f.erros ? ['rascunho', 'Rascunho'] : f.ativo ? ['ligado', 'Ligado'] : ['desligado', g?.tipo === 'manual' ? 'Manual' : 'Desligado']
          const quandoRoda = f.proxima_em ? quando(f.proxima_em) : g && g.tipo !== 'manual' ? TIPOS[g.tipo].rotulo : ''
          return (
            <li key={f.id}><a className={`bancada e-${estado}`} href={`#/fluxos/${f.id}`}>
              <h2>{f.nome}</h2>
              <p className="bancada-estado"><b>{rotulo}</b>{quandoRoda && <span>{quandoRoda}</span>}</p>
              <Miniatura grafo={f.grafo} />
              <div className="batidas" role="img" aria-label={`${f.ultimas.length} últimas execuções, ${f.ultimas.filter((e) => e.status === 'falhou').length} com falha`}>
                {f.ultimas.length ? f.ultimas.map((e) => <i key={e.id} className={`tom-${STATUS[e.status].tom}`} title={`${STATUS[e.status].rotulo}, ${quando(e.criada_em)}`} />) : <small>Nunca rodou</small>}
              </div>
            </a></li>
          )
        })}</ul>
      </Estado></div>
      {novo !== null && <Dialogo titulo="Novo fluxo" aoFechar={() => setNovo(null)} pe={<Botao tipo="primario" disabled={!novo.trim()} onClick={criar}>Criar</Botao>}>
        <form onSubmit={(e) => { e.preventDefault(); if (novo.trim()) void criar() }}><Campo rotulo="Nome">{(id) => <input id={id} autoFocus maxLength={60} value={novo} onChange={(e) => setNovo(e.target.value)} />}</Campo></form>
      </Dialogo>}
    </Folha>
  )
}
