import { useEffect, useState } from 'react'
import type { Item, Porta } from '../../core/tipos.ts'
import { api, useDados } from '../kit/api.ts'
import { ir } from '../kit/rota.ts'
import { Abas, Botao, Estado, Selo, tentar, Xis } from '../kit/ui.tsx'
import { ObjetoSolto } from '../Arte.tsx'
import { Quadro, type Selecao } from '../Quadro.tsx'
import { LinhaDoTempo, useReproducao } from '../Reproducao.tsx'
import { duracaoTexto, ORIGENS, PORTAS, quando, STATUS, TIPOS, type Execucao as Exec } from '../tipos.ts'
import { useFolga } from '../useFolga.ts'

export function Execucao({ id, fundo }: { id: number; fundo: boolean }) {
  const dados = useDados<Exec>(`/api/execucoes/${id}`)
  const e = dados.dados
  const viva = e?.status === 'rodando'
  useEffect(() => { if (!viva) return; const t = setInterval(dados.recarregar, 2000); return () => clearInterval(t) }, [viva, dados.recarregar])
  if (!e) return <div className="mesa parada"><Estado {...dados}>{null}</Estado></div>
  return <Ver e={e} fundo={fundo} recarregar={dados.recarregar} />
}

/** A execução é a própria mesa, parada no desenho que rodou. */
function Ver({ e, fundo, recarregar }: { e: Exec; fundo: boolean; recarregar: () => void }) {
  const rep = useReproducao(e.id, e.grafo, e.passos)
  const [escolha, setEscolha] = useState<Selecao>(null)
  const [fechada, setFechada] = useState(false)
  // Sem escolha, o detalhe acompanha a reprodução.
  const falhou = e.passos.find((p) => p.tipo === 'falhou')?.no
  const id = escolha && 'no' in escolha ? escolha.no : rep.n === rep.total && falhou ? falhou : rep.foto?.atual
  const no = fechada ? undefined : e.grafo.nos.find((n) => n.id === id)
  const abrir = (s: Selecao) => { if (s && !('no' in s)) return; setEscolha(s); setFechada(!s) }
  const folga = useFolga('execucao', !!no, !!no && !!escolha)
  const refazer = (modo: 'falha' | 'tudo') => tentar(async () => { const r = await api<Exec>(`/api/execucoes/${e.id}/refazer`, 'POST', { modo }); ir(`/execucoes/${r.id}`) })
  return (
    <div className={`mesa execucao ${fundo ? 'fundo' : ''} ${no ? 'com-gaveta' : ''}`} inert={fundo}>
      <Quadro grafo={e.grafo} foto={rep.desenho} selecao={no ? { no: no.id } : null} aoSelecionar={abrir} ajuste={e.id} folga={folga} />
      <header className="placa">
        <h1>{e.fluxo}</h1>
        <div className="placa-linha">
          <b className={`carimbo tom-${STATUS[e.status].tom}`}>{STATUS[e.status].rotulo}</b>
          <span>{quando(e.criada_em)}{e.terminada_em ? `, ${duracaoTexto(e.terminada_em - e.criada_em)}` : e.acordar_em ? `, acorda ${quando(e.acordar_em)}` : ''}</span>
          <span>{ORIGENS[e.origem]}{e.refaz_de && <> de <a href={`#/execucoes/${e.refaz_de}`}>{e.refaz_de}</a></>}</span>
          <span>nº {e.id}</span>
          {e.versao !== e.versaoAtual && <span>versão {e.versao}, a atual é {e.versaoAtual}</span>}
          {e.refeitaEm && <span>refeita na <a href={`#/execucoes/${e.refeitaEm}`}>{e.refeitaEm}</a></span>}
        </div>
      </header>
      <div className="comandos">
        <Botao onClick={() => ir(`/fluxos/${e.fluxo_id}${no ? `?no=${no.id}` : ''}`)}>Editar fluxo</Botao>
        {e.status === 'rodando' ? <Botao tipo="perigo" onClick={() => tentar(async () => { await api(`/api/execucoes/${e.id}/cancelar`, 'POST'); recarregar() }, 'Execução cancelada')}>Cancelar</Botao> : <>
          <Botao tipo={e.status === 'ok' ? 'primario' : 'comum'} onClick={() => refazer('tudo')}>Refazer tudo</Botao>
          {e.status !== 'ok' && <Botao tipo="primario" onClick={() => refazer('falha')}>{e.status === 'falhou' ? 'Refazer da falha' : 'Continuar'}</Botao>}
        </>}
      </div>
      <section className="doca" aria-label="Linha do tempo"><LinhaDoTempo r={rep} grafo={e.grafo} rotulos aoEscolher={(x) => abrir({ no: x })} /></section>
      {no && <aside className={`gaveta ${escolha ? '' : 'sozinha'}`} aria-label={no.nome}>
        <header className={`gaveta-topo g-${TIPOS[no.tipo].grupo}`}><ObjetoSolto tipo={no.tipo} /><div className="gaveta-nome"><span>{TIPOS[no.tipo].rotulo}</span><h2>{no.nome}</h2></div><button type="button" className="fechar" aria-label="Fechar" onClick={() => abrir(null)}><Xis /></button></header>
        <Dados key={no.id} e={e} no={no.id} />
      </aside>}
    </div>
  )
}

function Dados({ e, no }: { e: Exec; no: string }) {
  const s = e.estado[no]
  const portas = Object.entries(s?.saidas ?? {}) as [Porta, Item[]][]
  const abas = [{ id: 'entrada', rotulo: 'Entrada', itens: s?.entrada ?? [] }, ...portas.map(([p, itens]) => ({ id: p as string, rotulo: portas.length > 1 ? `Saída ${PORTAS[p]}` : 'Saída', itens }))]
  const [aba, setAba] = useState('entrada')
  const atual = abas.find((a) => a.id === aba) ?? abas[0]!
  return (
    <div className="gaveta-corpo dados">
      {s?.reuso ? <Selo>Aproveitado</Selo> : s && s.tentativa > 1 && <Selo tom="aviso">{s.tentativa} tentativas</Selo>}
      {s?.erro && <div className="erro">{s.erro}</div>}
      <Abas atual={atual.id} aoTrocar={setAba} itens={abas.map((a) => ({ id: a.id, rotulo: a.rotulo, conta: a.itens.length }))} />
      {atual.itens.length ? <pre className="json" tabIndex={0}>{JSON.stringify(atual.itens.length === 1 ? atual.itens[0] : atual.itens, null, 2)}</pre> : <p className="mudo">{s ? 'Nenhum item' : 'Não participa desta execução'}</p>}
    </div>
  )
}
