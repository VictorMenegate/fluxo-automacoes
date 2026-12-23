import { useMemo, useState, type ReactNode } from 'react'
import { lerCron, proximosDisparos } from '../core/cron.ts'
import { chaveLigacao, ehGatilho, GATILHOS, impedimento, portasDe, type Problema } from '../core/grafo.ts'
import type { Grafo, Item, Ligacao, No, NoDe, Params, Porta, TipoNo } from '../core/tipos.ts'
import { CampoExpr, CamposDoItem, Foco, type Inseridor } from './CampoExpr.tsx'
import { Gancho } from './Gancho.tsx'
import { Botao, Campo, Xis } from './kit/ui.tsx'
import { Icone } from './Quadro.tsx'
import { PORTAS, quando, TIPOS, type Amostra, type Fluxo } from './tipos.ts'

export const PADRAO: { [T in TipoNo]: () => Params[T] } = {
  manual: () => ({ exemplo: '{ "nome": "Ana" }' }),
  agenda: () => ({ cron: '0 8 * * 1-5', fuso: 'America/Sao_Paulo' }),
  webhook: () => ({ exemplo: '{ "nome": "Ana" }' }),
  filtro: () => ({ condicao: '' }),
  condicao: () => ({ condicao: '' }),
  transformar: () => ({ campos: [{ nome: 'campo', valor: '' }], manter: true }),
  esperar: () => ({ quantidade: 10, unidade: 'min' }),
  http: () => ({ metodo: 'GET', url: 'https://', corpo: '', modo: 'juntar', guardar: 'resposta', tentativas: 4, espera: 5, limite: 5000 }),
  gravar: () => ({ lista: '', chave: '' }),
}
const AGENDAS = [['*/15 * * * *', 'A cada 15 min'], ['0 * * * *', 'De hora em hora'], ['0 8 * * 1-5', 'Dias úteis, 8h'], ['0 8 * * 1', 'Segunda, 8h'], ['0 0 1 * *', 'Dia 1º']] as const
const FUSOS = [['America/Sao_Paulo', 'Brasília'], ['America/Manaus', 'Manaus'], ['America/Rio_Branco', 'Rio Branco'], ['America/Noronha', 'Noronha'], ['UTC', 'UTC']] as const

export interface PropsPainel {
  fluxo: Fluxo; grafo: Grafo; no: No; problemas: Problema[]; amostra: Amostra; listas: string[]; sujo: boolean
  aoMudar: (n: No, grupo?: string) => void; aoLigar: (l: Ligacao) => void; aoDesligar: (chave: string) => void; aoRemover: () => void; aoFechar: () => void; aoTrocarSegredo: () => void
}

export function Painel(p: PropsPainel) {
  const { no, grafo } = p
  const [foco] = useState<Inseridor>({ atual: null })
  // Nó novo ainda não recebeu nada: usa o que chegou em quem o alimenta.
  const item = p.amostra[no.id] ?? grafo.ligacoes.filter((l) => l.para === no.id).map((l) => p.amostra[l.de]).find(Boolean)
  const gatilho = ehGatilho(no)
  return (
    <Foco value={foco}>
      <header className={`gaveta-topo g-${TIPOS[no.tipo].grupo}`}>
        <svg viewBox="0 0 20 20" className="i20" role="img" aria-label={TIPOS[no.tipo].rotulo}><Icone tipo={no.tipo} /></svg>
        <input aria-label="Nome do nó" maxLength={60} value={no.nome} onChange={(e) => p.aoMudar({ ...no, nome: e.target.value }, `nome-${no.id}`)} />
        {!gatilho && <button type="button" className="fechar" aria-label="Remover nó" title="Remover" onClick={p.aoRemover}><svg viewBox="0 0 20 20" className="i20"><path className="icone" d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6M8.5 9v4M11.5 9v4" /></svg></button>}
        <button type="button" className="fechar" aria-label="Fechar" onClick={p.aoFechar}><Xis /></button>
      </header>
      <div className="gaveta-corpo">
      {p.problemas.length > 0 && <ul className="problemas">{p.problemas.map((x) => <li key={x.texto} className={`tom-${x.nivel === 'erro' ? 'ruim' : 'aviso'}`}>{x.texto}</li>)}</ul>}
      {gatilho && (
        <div className="segmentos" role="group" aria-label="Gatilho">
          {GATILHOS.map((t) => <button type="button" key={t} aria-pressed={t === no.tipo} onClick={() => { if (t !== no.tipo) p.aoMudar({ ...no, tipo: t, params: PADRAO[t]() } as No) }}>{TIPOS[t].rotulo}</button>)}
        </div>
      )}
      <Campos {...p} item={item} />
      <Saidas {...p} />
      {!gatilho && item && no.tipo !== 'esperar' && <CamposDoItem item={item} />}
      </div>
    </Foco>
  )
}

function Campos(p: PropsPainel & { item?: Item }): ReactNode {
  const { no, item } = p
  const mudar = (params: object, campo: string) => p.aoMudar({ ...no, params: { ...no.params, ...params } } as No, `${no.id}-${campo}`)
  switch (no.tipo) {
    case 'manual': return <CampoExemplo valor={no.params.exemplo} aoMudar={(exemplo) => mudar({ exemplo }, 'exemplo')} />
    case 'webhook': return <><Gancho {...p} exemplo={no.params.exemplo} /><CampoExemplo valor={no.params.exemplo} aoMudar={(exemplo) => mudar({ exemplo }, 'exemplo')} /></>
    case 'agenda': return <Agenda no={no} mudar={mudar} />
    case 'filtro': case 'condicao':
      return <CampoExpr rotulo={no.tipo === 'filtro' ? 'Passa quando' : 'É sim quando'} modo="condicao" linhas={2} valor={no.params.condicao} item={item} aoMudar={(condicao) => mudar({ condicao }, 'condicao')} />
    case 'transformar': {
      const { campos } = no.params
      const trocar = (i: number, x: Partial<(typeof campos)[number]>) => mudar({ campos: campos.map((c, j) => (j === i ? { ...c, ...x } : c)) }, `campo${i}`)
      return (
        <>
          <div className="campos-novos">{campos.map((c, i) => (
            <div key={i}>
              <div className="linha-flex"><input className="cresce" aria-label={`Nome do campo ${i + 1}`} placeholder="campo" value={c.nome} onChange={(e) => trocar(i, { nome: e.target.value })} /><Botao tipo="fantasma" pequeno aria-label={`Tirar ${c.nome || 'campo'}`} onClick={() => mudar({ campos: campos.filter((_, j) => j !== i) }, 'tirar')}>×</Botao></div>
              <CampoExpr rotulo={`Valor de ${c.nome || 'campo'}`} semRotulo modo="modelo" valor={c.valor} item={item} aoMudar={(valor) => trocar(i, { valor })} />
            </div>))}
          </div>
          <Botao pequeno onClick={() => mudar({ campos: [...campos, { nome: '', valor: '' }] }, `mais${campos.length}`)}>Mais um campo</Botao>
          <label className="linha-flex"><input type="checkbox" checked={no.params.manter} onChange={(e) => mudar({ manter: e.target.checked }, 'manter')} />Manter os outros campos</label>
        </>
      )
    }
    case 'esperar': return (
      <Campo rotulo="Tempo">{(id) => <div className="linha-flex"><Numero id={id} valor={no.params.quantidade} max={1e7} aoMudar={(quantidade) => mudar({ quantidade }, 'qtd')} />
        <select aria-label="Unidade" className="cresce" value={no.params.unidade} onChange={(e) => mudar({ unidade: e.target.value }, 'un')}><option value="s">segundos</option><option value="min">minutos</option><option value="h">horas</option><option value="d">dias</option></select></div>}</Campo>
    )
    case 'http': {
      const x = no.params
      const esperas = Array.from({ length: x.tentativas - 1 }, (_, i) => Math.min(x.espera * 2 ** i, 3600))
      return (
        <>
          <div className="metodo-url">
            <Campo rotulo="Método">{(id) => <select id={id} value={x.metodo} onChange={(e) => mudar({ metodo: e.target.value }, 'metodo')}>{['GET', 'POST', 'PUT', 'DELETE'].map((m) => <option key={m}>{m}</option>)}</select>}</Campo>
            <CampoExpr rotulo="Endereço" modo="url" valor={x.url} item={item} aoMudar={(url) => mudar({ url: url.replace(/\s*\n\s*/g, '') }, 'url')} />
          </div>
          {x.metodo !== 'GET' && <CampoExpr rotulo="Corpo" modo="json" linhas={3} valor={x.corpo} item={item} aoMudar={(corpo) => mudar({ corpo }, 'corpo')} />}
          <div className="duas">
            <Campo rotulo="Resposta">{(id) => <select id={id} value={x.modo} onChange={(e) => mudar({ modo: e.target.value }, 'modo')}><option value="juntar">Guardar no item</option><option value="itens">Virar itens</option></select>}</Campo>
            {x.modo === 'juntar' && <Campo rotulo="No campo">{(id) => <input id={id} value={x.guardar} onChange={(e) => mudar({ guardar: e.target.value }, 'guardar')} />}</Campo>}
          </div>
          <div className="tres">
            <Campo rotulo="Tentativas">{(id) => <Numero id={id} valor={x.tentativas} min={1} max={8} aoMudar={(tentativas) => mudar({ tentativas }, 'tentativas')} />}</Campo>
            <Campo rotulo="Espera (s)">{(id) => <Numero id={id} valor={x.espera} min={1} max={3600} aoMudar={(espera) => mudar({ espera }, 'espera')} />}</Campo>
            <Campo rotulo="Limite (ms)">{(id) => <Numero id={id} valor={x.limite} min={50} max={60000} aoMudar={(limite) => mudar({ limite }, 'limite')} />}</Campo>
          </div>
          {esperas.length > 0 && <div className="recuos" aria-label="Espera antes de cada nova tentativa">{esperas.map((s, i) => <span key={i} style={{ flexGrow: Math.log2(s + 1) }}>{s < 60 ? `${s} s` : `${Math.round(s / 6) / 10} min`.replace('.', ',')}</span>)}</div>}
        </>
      )
    }
    case 'gravar': return (
      <>
        <Campo rotulo="Lista">{(id) => <><input id={id} list="listas" maxLength={60} value={no.params.lista} onChange={(e) => mudar({ lista: e.target.value }, 'lista')} /><datalist id="listas">{p.listas.map((l) => <option key={l} value={l} />)}</datalist></>}</Campo>
        <CampoExpr rotulo="Chave" modo="modelo" valor={no.params.chave} item={item} aoMudar={(chave) => mudar({ chave }, 'chave')} />
        <p className="mudo nota">{no.params.chave.trim() ? 'Mesma chave atualiza o registro.' : 'Sem chave, cada item vira um registro novo.'}</p>
      </>
    )
  }
}

/** Número com rascunho: apagar para digitar outro não pode mandar zero para o fluxo. */
function Numero(p: { id: string; valor: number; min?: number; max: number; aoMudar: (n: number) => void }) {
  const [texto, setTexto] = useState<string | null>(null)
  const min = p.min ?? 1
  return <input id={p.id} type="number" min={min} max={p.max} value={texto ?? p.valor} onBlur={() => setTexto(null)}
    onChange={(e) => { setTexto(e.target.value); const n = Math.round(Number(e.target.value)); if (e.target.value && n >= min && n <= p.max) p.aoMudar(n) }} />
}

const CampoExemplo = (p: { valor: string; aoMudar: (v: string) => void }) => (
  <Campo rotulo="Entrada de teste">{(id) => <textarea id={id} className="codigo" spellCheck={false} rows={Math.min(18, Math.max(4, p.valor.split('\n').length))} value={p.valor} onChange={(e) => p.aoMudar(e.target.value)} />}</Campo>
)

function Agenda({ no, mudar }: { no: NoDe<'agenda'>; mudar: (p: object, campo: string) => void }) {
  const { cron, fuso } = no.params
  const proximos = useMemo(() => { try { return proximosDisparos(lerCron(cron), Date.now(), fuso, 5) } catch { return [] } }, [cron, fuso])
  return (
    <>
      <Campo rotulo="Agenda">{(id) => <input id={id} className="cron" spellCheck={false} value={cron} onChange={(e) => mudar({ cron: e.target.value }, 'cron')} />}</Campo>
      <div className="cron-legenda" aria-hidden="true"><span>min</span><span>hora</span><span>dia</span><span>mês</span><span>semana</span></div>
      <div className="chips">{AGENDAS.map(([c, r]) => <button type="button" key={c} aria-pressed={c === cron} onClick={() => mudar({ cron: c }, 'pronta')}>{r}</button>)}</div>
      <Campo rotulo="Fuso">{(id) => <select id={id} value={fuso} onChange={(e) => mudar({ fuso: e.target.value }, 'fuso')}>{FUSOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select>}</Campo>
      {proximos.length > 0 && <div><h3>Próximos</h3><ol className="proximos">{proximos.map((t) => <li key={t}>{quando(t)}</li>)}</ol></div>}
    </>
  )
}

/** As mesmas ligações do desenho, por teclado. */
function Saidas(p: PropsPainel) {
  const { no, grafo } = p
  const nome = (id: string) => grafo.nos.find((n) => n.id === id)?.nome ?? id
  return (
    <div className="saidas">
      <h3>Segue para</h3>
      {portasDe(no.tipo).map((porta: Porta) => {
        const ligadas = grafo.ligacoes.filter((l) => l.de === no.id && l.porta === porta)
        const podem = grafo.nos.filter((n) => !impedimento(grafo, { de: no.id, porta, para: n.id }))
        return (
          <div key={porta} className="linha-flex">
            {portasDe(no.tipo).length > 1 && <b className={`de-${porta}`}>{PORTAS[porta]}</b>}
            {ligadas.map((l) => <span key={l.para} className="ligada">{nome(l.para)}<button type="button" aria-label={`Desligar de ${nome(l.para)}`} onClick={() => p.aoDesligar(chaveLigacao(l))}>×</button></span>)}
            {podem.length > 0 && <select aria-label={`Ligar ${PORTAS[porta]} a`} value="" onChange={(e) => p.aoLigar({ de: no.id, porta, para: e.target.value })}><option value="" disabled>Ligar a…</option>{podem.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}</select>}
          </div>
        )
      })}
    </div>
  )
}
