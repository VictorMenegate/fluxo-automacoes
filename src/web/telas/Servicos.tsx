import { useState } from 'react'
import { api, useDados } from '../kit/api.ts'
import { Botao, Campo, Dialogo, Estado, Folha, tentar, Vazio } from '../kit/ui.tsx'
import { horaExata, quando } from '../tipos.ts'

interface Destino { id: number; metodo: string; url: string; modo: 'ok' | 'instavel' | 'fora'; status: number; falhas: number; ms: number; resposta: string }
interface Chamada { id: number; metodo: string; url: string; corpo: string; status: number; resposta: string; ms: number; em: number; repetida: number }
const NOVO: Omit<Destino, 'id'> = { metodo: 'POST', url: 'https://', modo: 'ok', status: 200, falhas: 1, ms: 100, resposta: '{\n  "ok": true\n}' }
const MODOS = [['ok', 'Funcionando'], ['instavel', 'Instável'], ['fora', 'Fora do ar']] as const
const semProtocolo = (u: string) => u.replace(/^https?:\/\//, '')
/** Casa e caminho: “loja.example” e “/carrinhos/:id”. */
const partir = (u: string): [string, string] => { const t = semProtocolo(u); const i = t.indexOf('/'); return i < 0 ? [t, '/'] : [t.slice(0, i), t.slice(i)] }

export function Servicos() {
  const dados = useDados<{ destinos: Destino[]; chamadas: Chamada[] }>('/api/destinos')
  const [editar, setEditar] = useState<(Omit<Destino, 'id'> & { id?: number }) | null>(null)
  const [ver, setVer] = useState<Chamada | null>(null)
  const salvar = ({ id, ...d }: Omit<Destino, 'id'> & { id?: number }) => tentar(async () => { await api(id ? `/api/destinos/${id}` : '/api/destinos', id ? 'PUT' : 'POST', d); await dados.recarregar() })
  const mudar = (x: Partial<Destino>) => setEditar((d) => d && { ...d, ...x })
  const casas = new Map<string, Destino[]>()
  for (const d of dados.dados?.destinos ?? []) { const [casa] = partir(d.url); casas.set(casa, [...(casas.get(casa) ?? []), d]) }
  return (
    <Folha titulo="Serviços" className="tomadas" acoes={<Botao tipo="primario" onClick={() => setEditar(NOVO)}>Novo serviço</Botao>}>
      <Estado {...dados}>
        <div className="quadro-tomadas">
          <p className="mudo">Simulados: respondem aos nós HTTP sem sair daqui.</p>
          {!casas.size && <Vazio>Nenhum serviço</Vazio>}
          {[...casas].map(([casa, ds]) => (
            <section key={casa}><h2>{casa}</h2><ul>{ds.map((d) => (
              <li key={d.id}>
                <button type="button" className="tomada" aria-label={`Editar ${d.metodo} ${semProtocolo(d.url)}`} onClick={() => setEditar(d)}><code><b>{d.metodo}</b> {partir(d.url)[1]}</code><small>{d.status} em {d.ms} ms{d.modo === 'instavel' && `, depois de ${d.falhas === 1 ? 'uma falha' : `${d.falhas} falhas`}`}</small></button>
                <div className="posicoes" role="group" aria-label={`Situação de ${semProtocolo(d.url)}`}>{MODOS.map(([m, r]) => <button type="button" key={m} className={`m-${m}`} aria-pressed={d.modo === m} onClick={() => { if (d.modo !== m) void salvar({ ...d, modo: m }) }}><i aria-hidden="true" /><span data-rotulo={r}>{r}</span></button>)}</div>
              </li>))}</ul></section>
          ))}
        </div>
        <section className="trafego"><h2>Últimos pedidos</h2>
          {!dados.dados?.chamadas.length && <Vazio>Nenhum pedido ainda</Vazio>}
          <ol>{dados.dados?.chamadas.map((c) => <li key={c.id}><button type="button" onClick={() => setVer(c)}>
            <b className={c.status < 300 ? 'tom-bom' : 'tom-ruim'}>{c.status}</b><span className="rota"><code>{c.metodo} {partir(c.url)[1]}</code><small>{partir(c.url)[0]}{c.repetida ? ', resposta repetida' : ''}</small></span><time>{horaExata(c.em)}<small>{quando(c.em).split(',')[0]}, {c.ms} ms</small></time>
          </button></li>)}</ol>
        </section>
      </Estado>
      {ver && <Dialogo titulo={`${ver.metodo} ${semProtocolo(ver.url)}`} aoFechar={() => setVer(null)}><h3>Enviado</h3><pre className="json">{JSON.stringify(JSON.parse(ver.corpo), null, 2)}</pre><h3>Resposta {ver.status}</h3><pre className="json">{JSON.stringify(JSON.parse(ver.resposta), null, 2)}</pre></Dialogo>}
      {editar && (
        <Dialogo titulo={editar.id ? 'Editar serviço' : 'Novo serviço'} aoFechar={() => setEditar(null)} pe={<>
          {editar.id && <Botao tipo="perigo" onClick={async () => { if (await tentar(async () => { await api(`/api/destinos/${editar.id}`, 'DELETE'); await dados.recarregar() }, 'Serviço apagado')) setEditar(null) }}>Apagar</Botao>}
          <Botao tipo="primario" onClick={async () => { if (await salvar(editar)) setEditar(null) }}>Salvar</Botao></>}>
          <div className="metodo-url"><Campo rotulo="Método">{(id) => <select id={id} value={editar.metodo} onChange={(e) => mudar({ metodo: e.target.value })}>{['GET', 'POST', 'PUT', 'DELETE'].map((m) => <option key={m}>{m}</option>)}</select>}</Campo>
            <Campo rotulo="Endereço" dica="Um trecho :id aceita qualquer valor.">{(id) => <input id={id} className="codigo" value={editar.url} onChange={(e) => mudar({ url: e.target.value })} />}</Campo></div>
          <div className="tres">
            <Campo rotulo="Status">{(id) => <input id={id} type="number" min={100} max={599} value={editar.status} onChange={(e) => mudar({ status: Number(e.target.value) })} />}</Campo>
            <Campo rotulo="Tempo (ms)">{(id) => <input id={id} type="number" min={0} value={editar.ms} onChange={(e) => mudar({ ms: Number(e.target.value) })} />}</Campo>
            <Campo rotulo="Falhas antes">{(id) => <input id={id} type="number" min={0} max={10} value={editar.falhas} onChange={(e) => mudar({ falhas: Number(e.target.value) })} />}</Campo>
          </div>
          <Campo rotulo="Resposta" dica="Aceita {{ pedido.corpo.campo }} e {{ pedido.params.id }}.">{(id) => <textarea id={id} className="codigo" rows={9} spellCheck={false} value={editar.resposta} onChange={(e) => mudar({ resposta: e.target.value })} />}</Campo>
        </Dialogo>
      )}
    </Folha>
  )
}
