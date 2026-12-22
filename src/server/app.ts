import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { aleatorio, recusa } from '../core/assinatura.ts'
import { conferirJson } from '../core/expr.ts'
import { gatilhoDe, lerItens, temErro, validar } from '../core/grafo.ts'
import type { Grafo, Json } from '../core/tipos.ts'
import type { Db } from './db.ts'
import { destinoEntrada, idParam, itensEntrada, salvarEntrada } from './entrada.ts'
import { ErroDeRegra, tratarErros } from './erros.ts'
import { criarExecutor, type Executor, type LinhaExecucao, type LinhaFluxo } from './executor.ts'
import { VARS_RESPOSTA, type Destino } from './simulador.ts'

const GRAFO_NOVO: Grafo = { nos: [{ id: 'inicio', tipo: 'manual', nome: 'Início', x: 0, y: 0, params: { exemplo: '{ "nome": "Ana" }' } }], ligacoes: [] }

export function createApp(db: Db, ex: Executor = criarExecutor(db)) {
  const app = new Hono()
  tratarErros(app)
  app.use('/api/*', bodyLimit({ maxSize: 512 * 1024, onError: (c) => c.json({ erro: 'Corpo grande demais' }, 413) }))
  const agora = ex.relogio

  /* Fluxos */
  const detalhe = (id: number) => {
    const f = ex.fluxo(id)
    const grafo = ex.grafoDe(id, f.versao)
    return { ...f, ativo: !!f.ativo, grafo, problemas: validar(grafo, agora()) }
  }
  function inserir(nome: string, grafo: Grafo) {
    return db.tx(() => {
      const { id } = db.run('INSERT INTO fluxo (nome, versao, gancho, segredo, mudou_em) VALUES (?, 1, ?, ?, ?)', nome, aleatorio(9), aleatorio(24), agora())
      db.run('INSERT INTO versao (fluxo_id, numero, grafo, criada_em) VALUES (?, 1, ?, ?)', id, JSON.stringify(grafo), agora())
      return id
    })
  }
  app.get('/api/fluxos', (c) => c.json(db.all<LinhaFluxo>('SELECT * FROM fluxo ORDER BY id').map(({ segredo: _, ...f }) => {
    const grafo = ex.grafoDe(f.id, f.versao)
    return {
      ...f, ativo: !!f.ativo, grafo, erros: validar(grafo, agora()).filter((p) => p.nivel === 'erro').length,
      ultimas: db.all('SELECT id, status, criada_em FROM execucao WHERE fluxo_id = ? ORDER BY id DESC LIMIT 20', f.id).reverse(),
    }
  })))
  app.post('/api/fluxos', async (c) => {
    const { nome } = z.object({ nome: z.string().trim().min(1).max(60) }).parse(await c.req.json())
    return c.json(detalhe(inserir(nome, GRAFO_NOVO)), 201)
  })
  app.get('/api/fluxos/:id', (c) => c.json(detalhe(idParam(c.req.param('id')))))
  app.put('/api/fluxos/:id', async (c) => {
    const id = idParam(c.req.param('id'))
    const { versao, nome, grafo } = salvarEntrada.parse(await c.req.json())
    db.tx(() => {
      const f = ex.fluxo(id)
      if (f.versao !== versao) throw new ErroDeRegra('Este fluxo mudou em outra janela. Recarregue para ver.', 409)
      if (f.ativo && temErro(validar(grafo, agora()))) throw new ErroDeRegra('O fluxo está ligado. Corrija os erros ou desligue antes de salvar.')
      const texto = JSON.stringify(grafo)
      const mudou = texto !== JSON.stringify(ex.grafoDe(id, versao))
      if (mudou) db.run('INSERT INTO versao (fluxo_id, numero, grafo, criada_em) VALUES (?,?,?,?)', id, versao + 1, texto, agora())
      db.run('UPDATE fluxo SET nome = ?, versao = ?, proxima_em = ?, mudou_em = ? WHERE id = ?', nome, versao + (mudou ? 1 : 0), f.ativo ? ex.proximaDe(grafo) : null, agora(), id)
    })
    return c.json(detalhe(id))
  })
  app.delete('/api/fluxos/:id', (c) => {
    const f = ex.fluxo(idParam(c.req.param('id')))
    if (f.ativo) throw new ErroDeRegra('Desligue o fluxo antes de apagar', 409)
    db.run('DELETE FROM fluxo WHERE id = ?', f.id)
    return c.body(null, 204)
  })
  app.post('/api/fluxos/:id/ativar', async (c) => {
    const id = idParam(c.req.param('id'))
    const { ativo } = z.object({ ativo: z.boolean() }).parse(await c.req.json())
    const grafo = ex.grafoDe(id, ex.fluxo(id).versao)
    if (ativo && temErro(validar(grafo, agora()))) throw new ErroDeRegra('Corrija os erros antes de ligar')
    if (ativo && gatilhoDe(grafo)!.tipo === 'manual') throw new ErroDeRegra('Gatilho manual não precisa ligar: use Executar')
    db.run('UPDATE fluxo SET ativo = ?, proxima_em = ? WHERE id = ?', ativo ? 1 : 0, ativo ? ex.proximaDe(grafo) : null, id)
    return c.json(detalhe(id))
  })
  app.post('/api/fluxos/:id/duplicar', (c) => {
    const f = ex.fluxo(idParam(c.req.param('id')))
    return c.json(detalhe(inserir(`${f.nome.slice(0, 52)} (cópia)`, ex.grafoDe(f.id, f.versao))), 201)
  })
  app.post('/api/fluxos/:id/segredo', (c) => {
    const { id } = ex.fluxo(idParam(c.req.param('id')))
    db.run('UPDATE fluxo SET segredo = ? WHERE id = ?', aleatorio(24), id)
    return c.json(detalhe(id))
  })
  /** Um item de entrada por nó, da execução mais recente que passou por ele: alimenta a prévia das expressões. */
  app.get('/api/fluxos/:id/amostra', (c) => {
    const { id } = ex.fluxo(idParam(c.req.param('id')))
    const linhas = db.all<{ no_id: string; item: string }>(`
      SELECT n.no_id, json_extract(n.entrada, '$[0]') item, max(n.execucao_id) FROM execucao_no n
      WHERE n.execucao_id IN (SELECT id FROM execucao WHERE fluxo_id = ? ORDER BY id DESC LIMIT 30) AND json_array_length(n.entrada) > 0 GROUP BY n.no_id`, id)
    return c.json(Object.fromEntries(linhas.map((l) => [l.no_id, JSON.parse(l.item)])))
  })
  app.post('/api/fluxos/:id/executar', async (c) => {
    const f = ex.fluxo(idParam(c.req.param('id')))
    const { itens } = z.object({ itens: itensEntrada.optional() }).parse(await c.req.json())
    const n = gatilhoDe(ex.grafoDe(f.id, f.versao))
    const id = ex.criar(f, 'manual', itens ?? (n?.tipo === 'agenda' ? [{ agendadaPara: new Date(agora()).toISOString() }] : n && 'exemplo' in n.params ? exemplo(n.params.exemplo) : []))
    await ex.rodar(id)
    return c.json(verExecucao(id), 201)
  })
  const exemplo = (texto: string) => { try { return lerItens(JSON.parse(texto) as Json) } catch { throw new ErroDeRegra('O exemplo do gatilho não é válido') } }

  /* Webhook */
  app.post('/api/ganchos/:gancho', async (c) => {
    const f = db.get<LinhaFluxo>('SELECT * FROM fluxo WHERE gancho = ?', c.req.param('gancho'))
    if (!f || gatilhoDe(ex.grafoDe(f.id, f.versao))?.tipo !== 'webhook') throw new ErroDeRegra('Webhook não encontrado', 404)
    const corpo = await c.req.text()
    const motivo = await recusa(f.segredo, c.req.header('x-momento') ?? '', corpo, c.req.header('x-assinatura') ?? '', agora())
    if (motivo) return c.json({ erro: motivo }, 401)
    const chave = z.string({ error: 'Falta idempotency-key' }).trim().min(1).max(200).parse(c.req.header('idempotency-key'))
    const antes = db.get<{ corpo: string; execucao_id: number }>('SELECT corpo, execucao_id FROM recebimento WHERE fluxo_id = ? AND chave = ?', f.id, chave)
    if (antes) {
      if (antes.corpo !== corpo) throw new ErroDeRegra('Essa chave já foi usada com outro conteúdo', 409)
      return c.json({ execucao: antes.execucao_id, repetido: true })
    }
    if (!f.ativo) throw new ErroDeRegra('O fluxo está desligado', 409)
    let itens
    try { itens = lerItens(JSON.parse(corpo) as Json) } catch (e) { throw new ErroDeRegra(e instanceof SyntaxError ? 'JSON inválido' : (e as Error).message, 400) }
    // Só grava e responde. Quem roda é a próxima passada do relógio, então quem envia não espera o fluxo inteiro.
    const execucao = db.tx(() => {
      const id = ex.criar(f, 'webhook', itens)
      db.run('INSERT INTO recebimento (fluxo_id, chave, corpo, execucao_id, em) VALUES (?,?,?,?,?)', f.id, chave, corpo, id, agora())
      return id
    })
    return c.json({ execucao, repetido: false }, 202)
  })

  /* Execuções */
  function verExecucao(id: number) {
    const e = ex.execucao(id)
    const f = ex.fluxo(e.fluxo_id)
    return {
      ...e, fluxo: f.nome, versaoAtual: f.versao, grafo: ex.grafoDe(e.fluxo_id, e.versao), estado: ex.estadoDe(id),
      refeitaEm: db.get<{ id: number }>('SELECT id FROM execucao WHERE refaz_de = ? ORDER BY id DESC LIMIT 1', id)?.id ?? null,
      passos: db.all<{ contagem: string }>('SELECT no_id "no", tipo, em, erro, ate, contagem FROM passo WHERE execucao_id = ? ORDER BY id', id).map((p) => ({ ...p, contagem: JSON.parse(p.contagem) })),
    }
  }
  app.get('/api/execucoes', (c) => {
    const q = z.object({ fluxo: z.coerce.number().int().optional(), status: z.enum(['rodando', 'ok', 'falhou', 'cancelada']).optional(), antes: z.coerce.number().int().optional() }).parse(c.req.query())
    const LIMITE = 40
    const linhas = db.all<LinhaExecucao>(`
      SELECT e.id, e.fluxo_id, f.nome fluxo, e.versao, e.origem, e.status, e.criada_em, e.terminada_em, e.acordar_em, e.refaz_de,
        (SELECT p.erro FROM passo p WHERE p.execucao_id = e.id AND p.tipo IN ('falhou','tentar') ORDER BY p.tipo, p.id LIMIT 1) erro,
        (SELECT count(*) FROM passo p WHERE p.execucao_id = e.id AND p.tipo = 'tentar') retentativas,
        EXISTS (SELECT 1 FROM execucao r WHERE r.refaz_de = e.id AND r.status = 'ok') resolvida
      FROM execucao e JOIN fluxo f ON f.id = e.fluxo_id
      WHERE (?1 IS NULL OR e.fluxo_id = ?1) AND (?2 IS NULL OR e.status = ?2) AND (?3 IS NULL OR e.id < ?3) ORDER BY e.id DESC LIMIT ?4`, q.fluxo ?? null, q.status ?? null, q.antes ?? null, LIMITE + 1)
    return c.json({ linhas: linhas.slice(0, LIMITE), mais: linhas.length > LIMITE })
  })
  app.get('/api/execucoes/:id', (c) => c.json(verExecucao(idParam(c.req.param('id')))))
  app.post('/api/execucoes/:id/refazer', async (c) => {
    const { modo } = z.object({ modo: z.enum(['falha', 'tudo']) }).parse(await c.req.json())
    const id = ex.refazer(idParam(c.req.param('id')), modo)
    await ex.rodar(id)
    return c.json(verExecucao(id), 201)
  })
  app.post('/api/execucoes/:id/cancelar', (c) => {
    const id = idParam(c.req.param('id'))
    ex.cancelar(id)
    return c.json(verExecucao(id))
  })

  /* Listas */
  app.get('/api/listas', (c) => c.json(db.all('SELECT l.id, l.nome, count(r.id) total, max(r.em) em FROM lista l LEFT JOIN registro r ON r.lista_id = l.id GROUP BY l.id ORDER BY l.nome')))
  const lista = (id: number) => {
    const l = db.get<{ id: number; nome: string }>('SELECT * FROM lista WHERE id = ?', id)
    if (!l) throw new ErroDeRegra('Lista não encontrada', 404)
    return l
  }
  app.get('/api/listas/:id', (c) => {
    const l = lista(idParam(c.req.param('id')))
    return c.json({ ...l, registros: db.all<{ dados: string }>('SELECT id, chave, dados, execucao_id, em FROM registro WHERE lista_id = ? ORDER BY em DESC, id DESC LIMIT 200', l.id).map((r) => ({ ...r, dados: JSON.parse(r.dados) })) })
  })
  app.delete('/api/listas/:id', (c) => { db.run('DELETE FROM lista WHERE id = ?', lista(idParam(c.req.param('id'))).id); return c.body(null, 204) })
  app.delete('/api/registros/:id', (c) => {
    if (!db.run('DELETE FROM registro WHERE id = ?', idParam(c.req.param('id'))).mudou) throw new ErroDeRegra('Registro não encontrado', 404)
    return c.body(null, 204)
  })

  /* Serviços do simulador */
  const lerDestino = async (json: Promise<unknown>) => {
    const d = destinoEntrada.parse(await json)
    try { conferirJson(JSON.parse(d.resposta) as Json, VARS_RESPOSTA) } catch (e) { throw new ErroDeRegra(`Resposta: ${e instanceof SyntaxError ? 'JSON inválido' : (e as Error).message}`) }
    return d
  }
  const semDuplicar = <T>(fn: () => T) => {
    try { return fn() } catch (e) { if (String(e).includes('UNIQUE')) throw new ErroDeRegra('Já existe um serviço nesse endereço', 409); throw e }
  }
  const destinos = () => db.all<Destino>('SELECT * FROM destino ORDER BY url, metodo')
  app.get('/api/destinos', (c) => c.json({ destinos: destinos(), chamadas: db.all('SELECT id, metodo, url, corpo, status, resposta, ms, em, repetida FROM chamada ORDER BY id DESC LIMIT 30') }))
  app.post('/api/destinos', async (c) => {
    const d = await lerDestino(c.req.json())
    return c.json({ id: semDuplicar(() => db.run('INSERT INTO destino (metodo, url, modo, status, falhas, ms, resposta) VALUES (?,?,?,?,?,?,?)', d.metodo, d.url, d.modo, d.status, d.falhas, d.ms, d.resposta).id) }, 201)
  })
  app.put('/api/destinos/:id', async (c) => {
    const id = idParam(c.req.param('id'))
    const d = await lerDestino(c.req.json())
    if (!semDuplicar(() => db.run('UPDATE destino SET metodo=?, url=?, modo=?, status=?, falhas=?, ms=?, resposta=? WHERE id=?', d.metodo, d.url, d.modo, d.status, d.falhas, d.ms, d.resposta, id).mudou)) throw new ErroDeRegra('Serviço não encontrado', 404)
    return c.json({ id })
  })
  app.delete('/api/destinos/:id', (c) => {
    if (!db.run('DELETE FROM destino WHERE id = ?', idParam(c.req.param('id'))).mudou) throw new ErroDeRegra('Serviço não encontrado', 404)
    return c.body(null, 204)
  })
  return app
}
