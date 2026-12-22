import { aleatorio } from '../core/assinatura.ts'
import { lerCron, proximoDisparo } from '../core/cron.ts'
import { gatilhoDe, temErro, validar } from '../core/grafo.ts'
import { aplicar, aproveitar, executarNo, iniciar, proximo, type Estado, type EstadoNo, type Gravacao, type Passo, type Resultado } from '../core/motor.ts'
import type { Grafo, Http, Item, Porta, StatusExecucao } from '../core/tipos.ts'
import type { Db } from './db.ts'
import { ErroDeRegra } from './erros.ts'
import { criarSimulador } from './simulador.ts'

export interface LinhaFluxo { id: number; nome: string; ativo: number; versao: number; gancho: string; segredo: string; proxima_em: number | null; mudou_em: number }
export interface LinhaExecucao {
  id: number; fluxo_id: number; versao: number; origem: 'manual' | 'agenda' | 'webhook' | 'refeita'; status: StatusExecucao; raiz: number; refaz_de: number | null
  criada_em: number; terminada_em: number | null; acordar_em: number | null; agendada_para: number | null
}
interface LinhaNo { no_id: string; status: EstadoNo['status']; entrada: string; saidas: string; feitos: string; tentativa: number; retoma_em: number | null; erro: string | null; reuso: number }

/** Quanto tempo uma execução fica presa a quem a pegou. Se o processo cair, outra passada retoma depois disso. */
const TRAVA_MS = 60_000

export type Executor = ReturnType<typeof criarExecutor>
export function criarExecutor(db: Db, op: { relogio?: () => number; http?: Http } = {}) {
  const relogio = op.relogio ?? Date.now
  const http = op.http ?? criarSimulador(db, relogio)

  const grafoDe = (fluxo: number, versao: number) => {
    const v = db.get<{ grafo: string }>('SELECT grafo FROM versao WHERE fluxo_id = ? AND numero = ?', fluxo, versao)
    if (!v) throw new ErroDeRegra('Versão não encontrada', 404)
    return JSON.parse(v.grafo) as Grafo
  }
  const fluxo = (id: number) => {
    const f = db.get<LinhaFluxo>('SELECT * FROM fluxo WHERE id = ?', id)
    if (!f) throw new ErroDeRegra('Fluxo não encontrado', 404)
    return f
  }
  const execucao = (id: number) => {
    const e = db.get<LinhaExecucao>('SELECT * FROM execucao WHERE id = ?', id)
    if (!e) throw new ErroDeRegra('Execução não encontrada', 404)
    return e
  }
  const estadoDe = (id: number): Estado => Object.fromEntries(db.all<LinhaNo>('SELECT * FROM execucao_no WHERE execucao_id = ?', id).map((n) => [n.no_id, {
    status: n.status, entrada: JSON.parse(n.entrada), saidas: JSON.parse(n.saidas), feitos: JSON.parse(n.feitos), tentativa: n.tentativa, retomaEm: n.retoma_em, erro: n.erro, reuso: !!n.reuso,
  } satisfies EstadoNo]))

  function gravarNo(execucaoId: number, id: string, s: EstadoNo) {
    db.run('INSERT OR REPLACE INTO execucao_no (execucao_id, no_id, status, entrada, saidas, feitos, tentativa, retoma_em, erro, reuso) VALUES (?,?,?,?,?,?,?,?,?,?)',
      execucaoId, id, s.status, JSON.stringify(s.entrada), JSON.stringify(s.saidas), JSON.stringify(s.feitos), s.tentativa, s.retomaEm, s.erro, s.reuso ? 1 : 0)
  }
  function gravarPasso(execucaoId: number, id: string, tipo: Passo['tipo'], em: number, s: EstadoNo) {
    const contagem: Partial<Record<Porta, number>> = {}
    for (const [p, itens] of Object.entries(s.saidas)) contagem[p as Porta] = itens.length
    db.run('INSERT INTO passo (execucao_id, no_id, tipo, em, erro, ate, contagem) VALUES (?,?,?,?,?,?,?)', execucaoId, id, tipo, em, s.erro, s.retomaEm, JSON.stringify(contagem))
  }
  function gravarNaLista(execucaoId: number, g: Gravacao, em: number) {
    db.run('INSERT OR IGNORE INTO lista (nome) VALUES (?)', g.lista)
    const { id } = db.get<{ id: number }>('SELECT id FROM lista WHERE nome = ?', g.lista)!
    db.run('INSERT INTO registro (lista_id, chave, dados, execucao_id, em) VALUES (?,?,?,?,?) ON CONFLICT (lista_id, chave) DO UPDATE SET dados = excluded.dados, execucao_id = excluded.execucao_id, em = excluded.em',
      id, g.chave, JSON.stringify(g.dados), execucaoId, em)
  }

  function criar(f: LinhaFluxo, origem: LinhaExecucao['origem'], itens: Item[], extra: { agendadaPara?: number } = {}): number {
    const g = grafoDe(f.id, f.versao)
    if (temErro(validar(g, relogio()))) throw new ErroDeRegra('Corrija os erros do fluxo antes de executar')
    const estado = iniciar(g, itens)
    return db.tx(() => {
      const id = db.run('INSERT INTO execucao (fluxo_id, versao, origem, raiz, criada_em, agendada_para) VALUES (?,?,?,0,?,?)', f.id, f.versao, origem, relogio(), extra.agendadaPara ?? null).id
      db.run('UPDATE execucao SET raiz = id WHERE id = ?', id)
      for (const [no, s] of Object.entries(estado)) gravarNo(id, no, s)
      const gatilho = gatilhoDe(g)!.id
      gravarPasso(id, gatilho, 'ok', relogio(), estado[gatilho]!)
      return id
    })
  }

  function refazer(id: number, modo: 'falha' | 'tudo'): number {
    const e = execucao(id)
    if (e.status === 'rodando') throw new ErroDeRegra('A execução ainda não terminou', 409)
    if (modo === 'falha' && e.status === 'ok') throw new ErroDeRegra('Essa execução não falhou', 409)
    const f = fluxo(e.fluxo_id)
    const antes = grafoDe(f.id, e.versao)
    const depois = grafoDe(f.id, f.versao)
    if (temErro(validar(depois, relogio()))) throw new ErroDeRegra('Corrija os erros do fluxo antes de executar')
    const velho = estadoDe(id)
    const estado = modo === 'falha' ? aproveitar(antes, velho, depois) : iniciar(depois, velho[gatilhoDe(antes)!.id]!.saidas.saida!)
    return db.tx(() => {
      const novo = db.run("INSERT INTO execucao (fluxo_id, versao, origem, raiz, refaz_de, criada_em) VALUES (?,?,'refeita',0,?,?)", f.id, f.versao, id, relogio()).id
      // A raiz herdada mantém as chaves de idempotência: o destino reconhece um pedido que já tinha atendido.
      db.run('UPDATE execucao SET raiz = ? WHERE id = ?', modo === 'falha' ? e.raiz : novo, novo)
      const gatilho = gatilhoDe(depois)!.id
      for (const [no, s] of Object.entries(estado)) {
        gravarNo(novo, no, s)
        if (no === gatilho) gravarPasso(novo, no, 'ok', relogio(), s)
        else if (s.reuso) gravarPasso(novo, no, s.status === 'pulado' ? 'pulado' : 'reuso', relogio(), s)
      }
      return novo
    })
  }

  /** Avança até acabar ou dormir. Cada passo é gravado antes do seguinte. Devolve false se outra passada já estava com ela. */
  async function rodar(id: number): Promise<boolean> {
    const trava = aleatorio(8)
    const pegou = db.run("UPDATE execucao SET trava = ?, trava_ate = ? WHERE id = ? AND status = 'rodando' AND (trava_ate IS NULL OR trava_ate <= ?)", trava, relogio() + TRAVA_MS, id, relogio())
    if (!pegou.mudou) return false
    const e = execucao(id)
    const g = grafoDe(e.fluxo_id, e.versao)
    let estado = estadoDe(id)
    // Cancelada ou retomada por outro enquanto o nó rodava: o resultado é descartado.
    const minha = () => db.run("UPDATE execucao SET trava_ate = ? WHERE id = ? AND trava = ? AND status = 'rodando'", relogio() + TRAVA_MS, id, trava).mudou > 0
    for (;;) {
      const a = proximo(g, estado, relogio())
      if (a.acao === 'fim') {
        db.run('UPDATE execucao SET status = ?, terminada_em = ?, acordar_em = NULL, trava = NULL, trava_ate = NULL WHERE id = ? AND trava = ?', a.status, relogio(), id, trava)
        return true
      }
      if (a.acao === 'dormir') {
        db.run('UPDATE execucao SET acordar_em = ?, trava = NULL, trava_ate = NULL WHERE id = ? AND trava = ?', a.ate, id, trava)
        return true
      }
      let r: Resultado | { tipo: 'pular' } = { tipo: 'pular' }
      if (a.acao === 'rodar') {
        try {
          r = await executarNo(g, g.nos.find((n) => n.id === a.no)!, a.entrada, estado[a.no]!, { agora: relogio(), execucao: id, raiz: e.raiz, http })
        } catch (x) {
          console.error(x)
          r = { tipo: 'falhou', erro: 'Erro interno' }
        }
      }
      const continua = db.tx(() => {
        if (!minha()) return false
        estado = aplicar(estado, a.no, a.entrada, r)
        gravarNo(id, a.no, estado[a.no]!)
        // Gravação e passo na mesma transação: não existe nó pronto sem registro, nem registro repetido.
        if (r.tipo === 'ok') for (const x of r.gravacoes ?? []) gravarNaLista(id, x, relogio())
        gravarPasso(id, a.no, r.tipo === 'pular' ? 'pulado' : r.tipo === 'dormir' ? 'dormiu' : r.tipo, relogio(), estado[a.no]!)
        return true
      })
      if (!continua) return false
    }
  }

  function cancelar(id: number) {
    execucao(id)
    if (!db.run("UPDATE execucao SET status = 'cancelada', terminada_em = ?, acordar_em = NULL, trava = NULL, trava_ate = NULL WHERE id = ? AND status = 'rodando'", relogio(), id).mudou) throw new ErroDeRegra('A execução já terminou', 409)
  }

  function proximaDe(g: Grafo): number | null {
    const n = gatilhoDe(g)
    return n?.tipo === 'agenda' ? proximoDisparo(lerCron(n.params.cron), relogio(), n.params.fuso) : null
  }

  /** Uma passada do relógio: dispara agendas vencidas e acorda o que esperava. */
  async function tique(): Promise<number> {
    const agora = relogio()
    for (const f of db.all<LinhaFluxo>('SELECT * FROM fluxo WHERE ativo = 1 AND proxima_em <= ?', agora)) {
      db.tx(() => {
        const g = grafoDe(f.id, f.versao)
        // Depois de uma parada longa roda uma vez só e segue da hora atual, em vez de soltar todas as perdidas.
        db.run('UPDATE fluxo SET proxima_em = ? WHERE id = ?', proximaDe(g), f.id)
        if (!db.get('SELECT 1 FROM execucao WHERE fluxo_id = ? AND agendada_para = ?', f.id, f.proxima_em)) criar(f, 'agenda', [{ agendadaPara: new Date(f.proxima_em!).toISOString() }], { agendadaPara: f.proxima_em! })
      })
    }
    const fila = db.all<{ id: number }>("SELECT id FROM execucao WHERE status = 'rodando' AND (acordar_em IS NULL OR acordar_em <= ?) AND (trava_ate IS NULL OR trava_ate <= ?) ORDER BY id LIMIT 50", agora, agora)
    let n = 0
    for (const { id } of fila) if (await rodar(id)) n++
    return n
  }

  return { relogio, http, grafoDe, fluxo, execucao, estadoDe, criar, refazer, rodar, cancelar, proximaDe, tique }
}

/** Repete a passada sem deixar duas se cruzarem no mesmo processo. */
export function ligarRelogio(ex: Executor, cada = 1000) {
  let ocupado = false
  return setInterval(async () => {
    if (ocupado) return
    ocupado = true
    try { await ex.tique() } catch (e) { console.error(e) } finally { ocupado = false }
  }, cada)
}
