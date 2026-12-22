import { useEffect, useState } from 'react'
import type { Item, Porta } from '../../core/tipos.ts'
import { api, useDados } from '../kit/api.ts'
import { ir } from '../kit/rota.ts'
import { Abas, Botao, Cartao, Estado, Selo, tentar, Topo } from '../kit/ui.tsx'
import { Quadro, type Selecao } from '../Quadro.tsx'
import { Controle, useReproducao } from '../Reproducao.tsx'
import { duracaoTexto, horaExata, ORIGENS, PASSOS, PORTAS, quando, STATUS, type Execucao as Exec } from '../tipos.ts'

export function Execucao({ id }: { id: number }) {
  const dados = useDados<Exec>(`/api/execucoes/${id}`)
  const e = dados.dados
  const viva = e?.status === 'rodando'
  useEffect(() => { if (!viva) return; const t = setInterval(dados.recarregar, 2000); return () => clearInterval(t) }, [viva, dados.recarregar])
  return <Estado {...dados}>{e && <Ver e={e} recarregar={dados.recarregar} />}</Estado>
}

function Ver({ e, recarregar }: { e: Exec; recarregar: () => void }) {
  const rep = useReproducao(e.id, e.grafo, e.passos)
  const [escolha, setEscolha] = useState<Selecao>(null)
  // Sem escolha, o detalhe acompanha a reprodução.
  const falhou = e.passos.find((p) => p.tipo === 'falhou')?.no
  const id = escolha && 'no' in escolha ? escolha.no : rep.n === rep.total && falhou ? falhou : rep.foto?.atual
  const no = e.grafo.nos.find((n) => n.id === id)
  const refazer = (modo: 'falha' | 'tudo') => tentar(async () => { const r = await api<Exec>(`/api/execucoes/${e.id}/refazer`, 'POST', { modo }); setEscolha(null); ir(`/execucoes/${r.id}`) })
  return (
    <>
      <Topo titulo={e.fluxo} sub={<>Execução {e.id} · {ORIGENS[e.origem]}{e.refaz_de && <> de <a href={`#/execucoes/${e.refaz_de}`}>{e.refaz_de}</a></>} · {quando(e.criada_em)}{e.terminada_em ? ` · ${duracaoTexto(e.terminada_em - e.criada_em)}` : e.acordar_em ? ` · acorda ${quando(e.acordar_em)}` : ''}{e.versao !== e.versaoAtual && ` · versão ${e.versao}, a atual é ${e.versaoAtual}`}</>}>
        <Selo tom={STATUS[e.status].tom}>{STATUS[e.status].rotulo}</Selo>
        <Botao onClick={() => ir(`/fluxos/${e.fluxo_id}${no ? `?no=${no.id}` : ''}`)}>Abrir no editor</Botao>
        {e.status === 'rodando' ? <Botao tipo="perigo" onClick={() => tentar(async () => { await api(`/api/execucoes/${e.id}/cancelar`, 'POST'); recarregar() }, 'Execução cancelada')}>Cancelar</Botao> : <>
          <Botao onClick={() => refazer('tudo')}>Refazer tudo</Botao>
          {e.status !== 'ok' && <Botao tipo="primario" onClick={() => refazer('falha')}>{e.status === 'falhou' ? 'Refazer da falha' : 'Continuar'}</Botao>}
        </>}
      </Topo>
      {e.refeitaEm && <p className="mudo">Refeita na <a href={`#/execucoes/${e.refeitaEm}`}>execução {e.refeitaEm}</a>.</p>}
      <section className="cartao palco"><Quadro grafo={e.grafo} foto={rep.desenho} selecao={no ? { no: no.id } : null} aoSelecionar={(s) => { if (!s || 'no' in s) setEscolha(s) }} ajuste={e.id} /><div className="fita"><Controle r={rep} grafo={e.grafo} /></div></section>
      <div className="passos-e-dados">
        <Cartao titulo="Passos"><ol className="passos">{e.passos.map((p, i) => (
          <li key={i}><button type="button" aria-current={i + 1 === rep.n ? 'step' : undefined} className={i + 1 > rep.n ? 'futuro' : ''} onClick={() => { rep.ir(i + 1); setEscolha({ no: p.no }) }}>
            <i className={`bola tom-${PASSOS[p.tipo].tom}`} /><time>{horaExata(p.em)}</time><span><b>{e.grafo.nos.find((n) => n.id === p.no)?.nome}</b> {PASSOS[p.tipo].rotulo}{p.erro && <small className="tom-ruim">{p.erro}</small>}{p.ate && <small>até {horaExata(p.ate)}</small>}</span>
          </button></li>))}</ol></Cartao>
        {no && <Dados key={no.id} e={e} no={no.id} nome={no.nome} />}
      </div>
    </>
  )
}

function Dados({ e, no, nome }: { e: Exec; no: string; nome: string }) {
  const s = e.estado[no]
  const portas = Object.entries(s?.saidas ?? {}) as [Porta, Item[]][]
  const abas = [{ id: 'entrada', rotulo: 'Entrada', itens: s?.entrada ?? [] }, ...portas.map(([p, itens]) => ({ id: p as string, rotulo: portas.length > 1 ? `Saída ${PORTAS[p]}` : 'Saída', itens }))]
  const [aba, setAba] = useState('entrada')
  const atual = abas.find((a) => a.id === aba) ?? abas[0]!
  return (
    <Cartao titulo={nome} acao={s?.reuso ? <Selo>Aproveitado</Selo> : s && s.tentativa > 1 ? <Selo tom="aviso">{s.tentativa} tentativas</Selo> : undefined}>
      {s?.erro && <div className="erro">{s.erro}</div>}
      <Abas atual={atual.id} aoTrocar={setAba} itens={abas.map((a) => ({ id: a.id, rotulo: a.rotulo, conta: a.itens.length }))} />
      {atual.itens.length ? <pre className="json">{JSON.stringify(atual.itens.length === 1 ? atual.itens[0] : atual.itens, null, 2)}</pre> : <p className="vazio">{s ? 'Nenhum item' : 'Não participa desta execução'}</p>}
    </Cartao>
  )
}
