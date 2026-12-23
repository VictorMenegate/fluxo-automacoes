import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { chaveLigacao, ehGatilho, gatilhoDe, impedimento, organizar, PASSO_X, PASSO_Y, portasDe, temErro, validar } from '../../core/grafo.ts'
import type { Grafo, Ligacao, No, TipoNo } from '../../core/tipos.ts'
import { api, useDados } from '../kit/api.ts'
import { ir } from '../kit/rota.ts'
import { avisar, Botao, Campo, Dialogo, Estado, Selo, tentar, Xis } from '../kit/ui.tsx'
import { PADRAO, Painel } from '../Painel.tsx'
import { CaboSolto, ObjetoSolto } from '../Arte.tsx'
import { ALTO, LARGO, Quadro, type Selecao } from '../Quadro.tsx'
import { LinhaDoTempo, useReproducao } from '../Reproducao.tsx'
import { PORTAS, quando, STATUS, TIPOS, type Amostra, type Execucao, type Fluxo, type LinhaExecucao, type ResumoFluxo } from '../tipos.ts'
import { useFolga } from '../useFolga.ts'

const ACOES: TipoNo[] = ['filtro', 'condicao', 'transformar', 'esperar', 'http', 'gravar']
interface Rascunho { base: string; versao: number; nome: string; grafo: Grafo }
/** Alterações não salvas sobrevivem a uma ida a outra tela. */
const rascunhos = new Map<number, Rascunho>()

interface PropsEditor { id?: number; noInicial?: string; /** Uma folha está aberta por cima. */ fundo: boolean; aoApagar: () => void }

export function Editor({ id, ...p }: PropsEditor) {
  const fluxos = useDados<ResumoFluxo[]>('/api/fluxos')
  const rever = fluxos.recarregar
  // A mesa continua montada debaixo das folhas, onde se cria e se apaga fluxo.
  const antes = useRef({ id, fundo: p.fundo })
  useEffect(() => {
    if (antes.current.id !== id || (antes.current.fundo && !p.fundo)) void rever()
    antes.current = { id, fundo: p.fundo }
  }, [id, p.fundo, rever])
  const escolhido = id ?? fluxos.dados?.[0]?.id
  if (!fluxos.dados) return <div className="mesa parada"><Estado {...fluxos}>{null}</Estado></div>
  if (escolhido === undefined) return <div className="mesa parada" inert={p.fundo}><CaboSolto /><h1>Nenhum fluxo na mesa</h1><a className="btn btn-primario" href="#/fluxos">Criar o primeiro</a></div>
  return <Carregar key={escolhido} id={escolhido} fluxos={fluxos.dados} {...p} />
}

function Carregar({ id, ...p }: PropsEditor & { id: number; fluxos: ResumoFluxo[] }) {
  const fluxo = useDados<Fluxo>(`/api/fluxos/${id}`)
  if (!fluxo.dados) return <div className="mesa parada"><Estado {...fluxo}>{null}</Estado></div>
  return <Mesa inicial={fluxo.dados} {...p} />
}

/** Desfazer e refazer. Mudanças seguidas com o mesmo `grupo` (digitar, arrastar) viram uma só. */
function useHistorico(inicio: Grafo) {
  const [h, setH] = useState({ antes: [] as Grafo[], agora: inicio, depois: [] as Grafo[] })
  const ultimo = useRef({ grupo: '', em: 0 })
  const mudar = useCallback((fn: (g: Grafo) => Grafo, grupo = '') => {
    const t = Date.now()
    const junta = grupo !== '' && ultimo.current.grupo === grupo && t - ultimo.current.em < 1200
    ultimo.current = { grupo, em: t }
    setH((x) => { const agora = fn(x.agora); return agora === x.agora ? x : { antes: junta ? x.antes : [...x.antes.slice(-59), x.agora], agora, depois: [] } })
  }, [])
  const desfazer = useCallback(() => { ultimo.current.grupo = ''; setH((x) => (x.antes.length ? { antes: x.antes.slice(0, -1), agora: x.antes.at(-1)!, depois: [x.agora, ...x.depois] } : x)) }, [])
  const refazer = useCallback(() => { ultimo.current.grupo = ''; setH((x) => (x.depois.length ? { antes: [...x.antes, x.agora], agora: x.depois[0]!, depois: x.depois.slice(1) } : x)) }, [])
  return { grafo: h.agora, mudar, desfazer, refazer, podeDesfazer: h.antes.length > 0, podeRefazer: h.depois.length > 0 }
}

const retrato = (nome: string, g: Grafo) => JSON.stringify([nome, g])

function Mesa({ inicial, fluxos, noInicial, fundo, aoApagar }: Omit<PropsEditor, 'id'> & { inicial: Fluxo; fluxos: ResumoFluxo[] }) {
  const guardado = rascunhos.get(inicial.id)
  const [fluxo, setFluxo] = useState(inicial)
  const [nome, setNome] = useState(guardado?.nome ?? inicial.nome)
  const [base, setBase] = useState(guardado?.base ?? retrato(inicial.nome, inicial.grafo))
  // O rascunho lembra a versão de onde saiu: se outra janela salvou nesse meio tempo, o servidor acusa o conflito.
  const [versao, setVersao] = useState(guardado?.versao ?? inicial.versao)
  const { grafo, mudar, ...hist } = useHistorico(guardado?.grafo ?? inicial.grafo)
  const [selecao, setSelecao] = useState<Selecao>(noInicial ? { no: noInicial } : null)
  const [detalhes, setDetalhes] = useState(false)
  const [paleta, setPaleta] = useState(false)
  const [ajuste, setAjuste] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [apagar, setApagar] = useState(false)
  const sujo = retrato(nome, grafo) !== base
  const problemas = useMemo(() => validar(grafo, Date.now()), [grafo])

  const amostra = useDados<Amostra>(`/api/fluxos/${fluxo.id}/amostra`)
  const listas = useDados<{ nome: string }[]>('/api/listas')
  const ultimas = useDados<{ linhas: LinhaExecucao[] }>(`/api/execucoes?fluxo=${fluxo.id}`)
  const reverListas = listas.recarregar
  useEffect(() => { if (!fundo) void reverListas() }, [fundo, reverListas])
  const recente = ultimas.dados?.linhas[0]
  const [execucao, setExecucao] = useState<Execucao | null>(null)
  const alvo = execucao && (!recente || execucao.id >= recente.id) ? execucao.id : recente?.id
  const viva = execucao?.status === 'rodando' || (recente && recente.id !== execucao?.id)
  useEffect(() => {
    if (!alvo) return
    let vale = true
    const buscar = () => { void api<Execucao>(`/api/execucoes/${alvo}`).then((e) => { if (vale) setExecucao(e) }).catch(() => {}) }
    buscar()
    const t = viva ? setInterval(buscar, 2000) : undefined
    return () => { vale = false; clearInterval(t) }
  }, [alvo, viva])
  // Webhook e agenda criam execuções sem passar por esta tela.
  const reverUltimas = ultimas.recarregar
  const reverAmostra = amostra.recarregar
  useEffect(() => { if (!fluxo.ativo) return; const t = setInterval(reverUltimas, 5000); return () => clearInterval(t) }, [fluxo.ativo, reverUltimas])
  useEffect(() => { if (execucao?.id) void reverAmostra() }, [execucao?.id, execucao?.status, reverAmostra])
  // A execução só é desenhada sobre o grafo que ela rodou.
  const visivel = execucao && !sujo && execucao.versao === fluxo.versao ? execucao : null
  const rep = useReproducao(visivel?.id, visivel?.grafo, visivel?.passos)

  useEffect(() => {
    if (sujo) rascunhos.set(fluxo.id, { base, versao, nome, grafo })
    else rascunhos.delete(fluxo.id)
    const sair = (e: BeforeUnloadEvent) => { if (sujo) e.preventDefault() }
    addEventListener('beforeunload', sair)
    return () => removeEventListener('beforeunload', sair)
  }, [sujo, base, versao, nome, grafo, fluxo.id])

  const no = selecao && 'no' in selecao ? grafo.nos.find((n) => n.id === selecao.no) : undefined
  const ligacao = selecao && 'ligacao' in selecao ? grafo.ligacoes.find((l) => chaveLigacao(l) === selecao.ligacao) : undefined

  function ligar(l: Ligacao) {
    const motivo = impedimento(grafo, l)
    if (motivo) return avisar(motivo, 'ruim')
    mudar((g) => ({ ...g, ligacoes: [...g.ligacoes, l] }))
  }
  const desligar = (chave: string) => mudar((g) => ({ ...g, ligacoes: g.ligacoes.filter((l) => chaveLigacao(l) !== chave) }))
  function remover() {
    if (ligacao) { desligar(chaveLigacao(ligacao)); setSelecao(null) }
    if (!no) return
    if (ehGatilho(no) && grafo.nos.filter(ehGatilho).length === 1) return avisar('O fluxo precisa do gatilho. Troque o tipo dele no painel.', 'aviso')
    mudar((g) => ({ nos: g.nos.filter((n) => n.id !== no.id), ligacoes: g.ligacoes.filter((l) => l.de !== no.id && l.para !== no.id) }))
    setSelecao(null)
  }
  function adicionar(tipo: TipoNo, em?: { x: number; y: number }) {
    const novoId = `n${Math.max(0, ...grafo.nos.map((n) => Number(/^n(\d+)$/.exec(n.id)?.[1] ?? 0))) + 1}`
    const de = em ? undefined : (no ?? grafo.nos.at(-1))
    const porta = de && portasDe(de.tipo).find((x) => !grafo.ligacoes.some((l) => l.de === de.id && l.porta === x))
    let { x, y } = em ?? (de ? { x: de.x + PASSO_X, y: de.y } : { x: 0, y: 0 })
    while (!em && grafo.nos.some((n) => Math.abs(n.x - x) < LARGO && Math.abs(n.y - y) < ALTO + 12)) y += PASSO_Y
    const novo = { id: novoId, tipo, nome: TIPOS[tipo].rotulo, x, y, params: PADRAO[tipo]() } as No
    mudar((g) => ({ nos: [...g.nos, novo], ligacoes: de && porta ? [...g.ligacoes, { de: de.id, porta, para: novoId }] : g.ligacoes }))
    setSelecao({ no: novoId })
    setPaleta(false)
    if (!em) setAjuste((n) => n + 1)
  }

  const receber = (f: Fluxo) => { setFluxo(f); setVersao(f.versao); setNome(f.nome); setBase(retrato(f.nome, grafo)) }
  const salvar = () => tentar(async () => receber(await api<Fluxo>(`/api/fluxos/${fluxo.id}`, 'PUT', { versao, nome, grafo })))
  async function comSalvo(fn: () => Promise<unknown>) {
    setOcupado(true)
    if (!sujo || (await salvar())) await tentar(fn)
    setOcupado(false)
  }
  const executar = () => comSalvo(async () => {
    const e = await api<Execucao>(`/api/fluxos/${fluxo.id}/executar`, 'POST', {})
    setExecucao(e)
    tocarAo.current = e.id
    void ultimas.recarregar()
  })
  // Depois de Executar, a reprodução começa sozinha assim que os passos chegam.
  const tocarAo = useRef<number | null>(null)
  useEffect(() => { if (tocarAo.current !== null && visivel?.id === tocarAo.current && rep.n === rep.total && rep.total > 1) { tocarAo.current = null; rep.tocar() } }, [visivel?.id, rep.n, rep.total])
  const alternar = () => comSalvo(async () => { const f = await api<Fluxo>(`/api/fluxos/${fluxo.id}/ativar`, 'POST', { ativo: !fluxo.ativo }); setFluxo(f); avisar(f.ativo ? 'Fluxo ligado' : 'Fluxo desligado') })

  const teclas = useRef<(e: KeyboardEvent) => void>(() => {})
  teclas.current = (e) => {
    if (fundo) return
    const campo = (e.target as HTMLElement).closest?.('input, textarea, select, dialog')
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (sujo) void salvar() }
    if (campo) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) hist.refazer(); else hist.desfazer() }
    if ((e.key === 'Delete' || e.key === 'Backspace') && ligacao) remover()
  }
  useEffect(() => { const f = (e: KeyboardEvent) => teclas.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])

  const erros = problemas.filter((p) => p.nivel === 'erro').length
  const manual = gatilhoDe(grafo)?.tipo === 'manual'
  const aberta = !!no || !!ligacao || detalhes
  const folga = useFolga('editor', aberta)
  const fechar = () => { setSelecao(null); setDetalhes(false) }
  const nomeDo = (id: string) => grafo.nos.find((n) => n.id === id)?.nome
  return (
    <div className={`mesa editor ${fundo ? 'fundo' : ''} ${aberta ? 'com-gaveta' : ''}`} inert={fundo}>
      <Quadro grafo={grafo} foto={rep.desenho} problemas={problemas} selecao={selecao} aoSelecionar={(s) => { setSelecao(s); if (!s) setDetalhes(false) }} ajuste={ajuste} folga={folga}
        edicao={{ mover: (id, x, y) => mudar((g) => ({ ...g, nos: g.nos.map((n) => (n.id === id ? { ...n, x, y } : n)) }), `mover-${id}`), ligar, remover, soltar: (t, x, y) => adicionar(t, { x, y }) }} />
      <header className="placa">
        <h1 className="troca"><span>{nome || 'Sem nome'}</span><svg viewBox="0 0 20 20" aria-hidden="true"><path className="icone" d="m5 8 5 5 5-5" /></svg><select aria-label="Fluxo" value={fluxo.id} onChange={(e) => ir(`/fluxos/${e.target.value}`)}>{fluxos.map((f) => <option key={f.id} value={f.id}>{f.id === fluxo.id ? nome : f.nome}</option>)}</select></h1>
        <div className="placa-linha">
          {manual || erros > 0 ? null : (
            <label className="chave"><input type="checkbox" role="switch" checked={fluxo.ativo} disabled={ocupado} onChange={alternar} /><i aria-hidden="true" />{fluxo.ativo ? 'Ligado' : 'Desligado'}</label>)}
          <button type="button" className="solto" aria-expanded={detalhes && !selecao} onClick={() => { setDetalhes(selecao ? true : !detalhes); setSelecao(null) }}>{erros > 0 ? <Selo tom="ruim">{erros === 1 ? '1 erro' : `${erros} erros`}</Selo> : 'Detalhes'}</button>
          {fluxo.ativo && fluxo.proxima_em && <span className="proxima">Próxima {quando(fluxo.proxima_em)}</span>}
        </div>
      </header>
      <div className="comandos">
        <button type="button" className="ferramenta so-celular" aria-label="Adicionar nó" aria-expanded={paleta} onClick={() => setPaleta(!paleta)}><svg viewBox="0 0 20 20" className="i20"><path className="icone" d="M10 4v12M4 10h12" /></svg></button>
        <button type="button" className="ferramenta" aria-label="Desfazer" title="Desfazer" disabled={!hist.podeDesfazer} onClick={hist.desfazer}><svg viewBox="0 0 20 20" className="i20"><path className="icone" d="M7 4 3.5 7.5 7 11M4 7.5h8a4 4 0 0 1 0 8H8" /></svg></button>
        <button type="button" className="ferramenta" aria-label="Refazer" title="Refazer" disabled={!hist.podeRefazer} onClick={hist.refazer}><svg viewBox="0 0 20 20" className="i20"><path className="icone" d="M13 4l3.5 3.5L13 11M16 7.5H8a4 4 0 0 0 0 8h4" /></svg></button>
        <button type="button" className="ferramenta" aria-label="Organizar" title="Organizar" onClick={() => { mudar(organizar); setAjuste((n) => n + 1) }}><svg viewBox="0 0 20 20" className="i20"><path className="icone" d="M3 8h5v4H3zM12 3h5v4h-5zM12 13h5v4h-5zM8 10h2V5h2M10 10v5h2" /></svg></button>
        <Botao disabled={!sujo || ocupado} onClick={salvar}>{sujo ? 'Salvar' : 'Salvo'}</Botao>
        <Botao tipo="primario" disabled={ocupado || temErro(problemas)} onClick={executar}>Executar</Botao>
      </div>
      <div className={`paleta ${paleta ? 'aberta' : ''}`} role="toolbar" aria-label="Adicionar nó" aria-orientation="vertical">
        {ACOES.map((t) => <button type="button" key={t} className={`g-${TIPOS[t].grupo}`} draggable onDragStart={(e) => e.dataTransfer.setData('text/no', t)} onClick={() => adicionar(t)}><ObjetoSolto tipo={t} /><span>{TIPOS[t].rotulo}</span></button>)}
      </div>
      <section className={`doca ${visivel ? `tom-${STATUS[visivel.status].tom}` : ''}`} aria-label="Última execução">
        {visivel ? (
          <><a className="qual" href={`#/execucoes/${visivel.id}`}><b>{STATUS[visivel.status].rotulo}</b><time>{quando(visivel.criada_em)}</time></a><LinhaDoTempo r={rep} grafo={visivel.grafo} /></>
        ) : <p className="sem-rodar">{sujo ? 'Alterações não salvas' : 'Este desenho ainda não rodou'}</p>}
      </section>
      {aberta && <aside className="gaveta" key={no ? 'no' : ligacao ? 'ligacao' : 'fluxo'} aria-label="Detalhes">
        {no ? (
          <Painel key={no.id} fluxo={fluxo} grafo={grafo} no={no} sujo={sujo} problemas={problemas.filter((p) => p.no === no.id)} amostra={amostra.dados ?? {}} listas={listas.dados?.map((l) => l.nome) ?? []}
            aoMudar={(n, grupo) => mudar((g) => ({ ...g, nos: g.nos.map((x) => (x.id === n.id ? n : x)) }), grupo)} aoLigar={ligar} aoDesligar={desligar} aoRemover={remover} aoFechar={fechar}
            aoTrocarSegredo={() => tentar(async () => setFluxo(await api<Fluxo>(`/api/fluxos/${fluxo.id}/segredo`, 'POST')), 'Segredo trocado')} />
        ) : ligacao ? (
          <><header className={`gaveta-topo g-${TIPOS[grafo.nos.find((n) => n.id === ligacao.de)?.tipo ?? 'manual'].grupo}`}><h2>Ligação</h2><button type="button" className="fechar" aria-label="Fechar" onClick={fechar}><Xis /></button></header>
            <div className="gaveta-corpo"><dl className="ponta-a-ponta"><dt>Sai de</dt><dd>{nomeDo(ligacao.de)} <b className={`de-${ligacao.porta}`}>{PORTAS[ligacao.porta]}</b></dd><dt>Entra em</dt><dd>{nomeDo(ligacao.para)}</dd></dl><div><Botao tipo="perigo" onClick={remover}>Remover ligação</Botao></div></div></>
        ) : (
          <><header className="gaveta-topo"><h2>Detalhes do fluxo</h2><button type="button" className="fechar" aria-label="Fechar" onClick={fechar}><Xis /></button></header>
          <div className="gaveta-corpo">
            <Campo rotulo="Nome">{(cid) => <input id={cid} maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
            {problemas.length > 0 && <div><h3>A corrigir</h3><ul className="problemas">{problemas.map((p, i) => <li key={i} className={`tom-${p.nivel === 'erro' ? 'ruim' : 'aviso'}`}>{p.no ? <button type="button" onClick={() => setSelecao({ no: p.no! })}><b>{nomeDo(p.no)}</b> {p.texto}</button> : p.texto}</li>)}</ul></div>}
            {!!ultimas.dados?.linhas.length && <div><h3>Execuções</h3><ul className="ultimas">{ultimas.dados.linhas.slice(0, 8).map((e) => <li key={e.id}><a href={`#/execucoes/${e.id}`}><time>{quando(e.criada_em)}</time><Selo tom={STATUS[e.status].tom}>{STATUS[e.status].rotulo}</Selo></a></li>)}</ul></div>}
            <div className="linha-flex">
              <Botao onClick={() => tentar(async () => { const f = await api<Fluxo>(`/api/fluxos/${fluxo.id}/duplicar`, 'POST'); ir(`/fluxos/${f.id}`) }, 'Cópia criada')}>Duplicar</Botao>
              <Botao tipo="perigo" disabled={fluxo.ativo} title={fluxo.ativo ? 'Desligue antes de apagar' : undefined} onClick={() => setApagar(true)}>Apagar</Botao>
            </div>
          </div></>
        )}
      </aside>}
      {apagar && <Dialogo titulo={`Apagar “${fluxo.nome}”?`} aoFechar={() => setApagar(false)} pe={<><Botao onClick={() => setApagar(false)}>Voltar</Botao><Botao tipo="perigo" onClick={() => tentar(async () => { await api(`/api/fluxos/${fluxo.id}`, 'DELETE'); rascunhos.delete(fluxo.id); aoApagar() }, 'Fluxo apagado')}>Apagar</Botao></>}><p>O histórico de execuções vai junto. As listas ficam.</p></Dialogo>}
    </div>
  )
}
