import { organizar } from '../core/grafo.ts'
import type { Grafo, Item, Ligacao, NoDe, Params, Porta, TipoNo } from '../core/tipos.ts'
import type { Db } from './db.ts'
import { criarExecutor } from './executor.ts'

const HORA = 3_600_000
const MIN = 60_000
const FUSO = 'America/Sao_Paulo'

const no = <T extends TipoNo>(id: string, tipo: T, nome: string, params: Params[T]) => ({ id, tipo, nome, x: 0, y: 0, params }) as NoDe<T>
/** "a>b" sai pela porta comum; "a.sim>b" escolhe a porta. */
function montar(nos: NoDe<TipoNo>[], ...ligacoes: string[]): Grafo {
  return organizar({
    nos: nos as Grafo['nos'],
    ligacoes: ligacoes.map((l): Ligacao => { const [de, para] = l.split('>') as [string, string]; const [id, porta = 'saida'] = de.split('.') as [string, Porta?]; return { de: id, porta, para } }),
  })
}
const http = (p: Partial<Params['http']> & { url: string }): Params['http'] => ({ metodo: 'POST', corpo: '', modo: 'juntar', guardar: 'resposta', tentativas: 4, espera: 5, limite: 5000, ...p })

const CLIENTES = ['Lívia Prado', 'Caio Bastos', 'Noemi Farias', 'Téo Andrade', 'Rute Camargo', 'Ivo Sales', 'Marina Couto', 'Davi Peixoto', 'Olga Ramires', 'Breno Leal']
const CAFES = [['Bourbon amarelo 250 g', 4290], ['Catuaí 500 g', 6490], ['Moka peneira 1 kg', 11900], ['Descafeinado 250 g', 4690], ['Filtro de papel, 100 un.', 1890]] as const

const pedidos = montar([
  no('entrada', 'webhook', 'Pedidos da loja', { exemplo: JSON.stringify([
    { pedido: 4901, cliente: 'Lívia Prado', situacao: 'pago', entrega: 'expressa', uf: 'SP', linhas: [{ produto: 'Catuaí 500 g', qtd: 2, centavos: 12980 }] },
    { pedido: 4902, cliente: 'Caio Bastos', situacao: 'pago', entrega: 'normal', uf: 'MG', linhas: [{ produto: 'Moka peneira 1 kg', qtd: 1, centavos: 11900 }] },
    { pedido: 4903, cliente: 'Rute Camargo', situacao: 'aberto', entrega: 'normal', uf: 'PR', linhas: [{ produto: 'Descafeinado 250 g', qtd: 1, centavos: 4690 }] },
  ], null, 2) }),
  no('pagos', 'filtro', 'Só os pagos', { condicao: "item.situacao == 'pago'" }),
  no('resumo', 'transformar', 'Montar resumo', { manter: true, campos: [
    { nome: 'total', valor: '{{ soma(item.linhas, "centavos") }}' },
    { nome: 'etiqueta', valor: '{{ maiusculas(item.cliente) }} / {{ item.uf }}' },
    { nome: 'brinde', valor: '{{ soma(item.linhas, "centavos") >= 15000 }}' },
  ] }),
  no('expressa', 'condicao', 'Entrega expressa?', { condicao: "item.entrega == 'expressa'" }),
  no('coleta', 'http', 'Pedir coleta', http({ url: 'https://api.rotasul.example/coletas', corpo: '{\n  "pedido": "{{ item.pedido }}",\n  "destino": "{{ item.uf }}",\n  "valor": "{{ item.total }}"\n}', guardar: 'coleta' })),
  no('expedir', 'gravar', 'Fila expressa', { lista: 'Expedição expressa', chave: '{{ item.pedido }}' }),
  no('pendencia', 'gravar', 'Coleta recusada', { lista: 'Pendências', chave: '{{ item.pedido }}' }),
  no('ganha', 'filtro', 'Ganha brinde', { condicao: 'item.brinde' }),
  no('brinde', 'gravar', 'Separar brinde', { lista: 'Brindes', chave: '{{ item.pedido }}' }),
  no('separar', 'gravar', 'Fila normal', { lista: 'Separação', chave: '{{ item.pedido }}' }),
], 'entrada>pagos', 'pagos>resumo', 'resumo>expressa', 'expressa.sim>coleta', 'coleta>expedir', 'coleta.erro>pendencia', 'expressa.nao>separar', 'resumo>ganha', 'ganha>brinde')

const estoque = montar([
  no('hora', 'agenda', 'Toda manhã', { cron: '0 8 * * 1-6', fuso: FUSO }),
  no('saldos', 'http', 'Buscar saldos', http({ metodo: 'GET', url: 'https://estoque.serraalta.example/saldos', modo: 'itens' })),
  no('baixo', 'filtro', 'Abaixo do mínimo', { condicao: 'item.saldo < item.minimo' }),
  no('calcular', 'transformar', 'Quanto torrar', { manter: false, campos: [
    { nome: 'produto', valor: '{{ item.produto }}' }, { nome: 'saldo', valor: '{{ item.saldo }}' }, { nome: 'torrar', valor: '{{ item.minimo * 2 - item.saldo }}' },
  ] }),
  no('repor', 'gravar', 'Plano de torra', { lista: 'Torra do dia', chave: '{{ item.produto }}' }),
], 'hora>saldos', 'saldos>baixo', 'baixo>calcular', 'calcular>repor')

const carrinho = montar([
  no('entrada', 'webhook', 'Carrinho parado', { exemplo: '{\n  "carrinho": 731,\n  "nome": "Noemi Farias",\n  "email": "noemi@example.com",\n  "centavos": 8780\n}' }),
  no('meiahora', 'esperar', 'Dar um tempo', { quantidade: 30, unidade: 'min' }),
  no('consulta', 'http', 'Já comprou?', http({ metodo: 'GET', url: 'https://loja.serraalta.example/carrinhos/{{ item.carrinho }}', guardar: 'agora' })),
  no('aberto', 'condicao', 'Continua aberto?', { condicao: "item.agora.situacao == 'aberto'" }),
  no('avisar', 'http', 'Mandar lembrete', http({ url: 'https://recados.example/envios', corpo: '{\n  "para": "{{ item.email }}",\n  "texto": "Oi, {{ item.nome }}! Seu carrinho de {{ reais(item.centavos) }} continua guardado."\n}', guardar: 'envio' })),
  no('registrar', 'gravar', 'Lembretes', { lista: 'Lembretes enviados', chave: '{{ item.carrinho }}' }),
], 'entrada>meiahora', 'meiahora>consulta', 'consulta>aberto', 'aberto.sim>avisar', 'avisar>registrar')

const fechamento = montar([
  no('hora', 'agenda', 'Fim do dia', { cron: '0 19 * * *', fuso: FUSO }),
  no('vendas', 'http', 'Buscar vendas', http({ metodo: 'GET', url: 'https://loja.serraalta.example/vendas-do-dia', guardar: 'vendas' })),
  no('total', 'transformar', 'Somar o dia', { manter: false, campos: [
    { nome: 'dia', valor: '{{ dividir(execucao.agora, "T")[0] }}' }, { nome: 'pedidos', valor: '{{ tamanho(item.vendas) }}' }, { nome: 'total', valor: '{{ soma(item.vendas, "centavos") }}' },
  ] }),
  no('historico', 'gravar', 'Guardar total', { lista: 'Fechamentos', chave: '{{ item.dia }}' }),
  no('contabil', 'http', 'Avisar o contábil', http({ url: 'https://api.contabil.example/fechamentos', corpo: '{\n  "dia": "{{ item.dia }}",\n  "total": "{{ item.total }}"\n}', guardar: 'recibo', tentativas: 3, espera: 30 })),
], 'hora>vendas', 'vendas>total', 'total>historico', 'total>contabil')

const avaliacoes = montar([
  no('inicio', 'manual', 'Colar avaliações', { exemplo: '[\n  { "nota": 5, "texto": "Chegou fresquinho" },\n  { "nota": 2, "texto": "Moagem errada" }\n]' }),
  no('ruins', 'filtro', 'Nota baixa', { condicao: 'item.nota <= 3' }),
  no('tratar', 'transformar', 'Preparar resposta', { manter: true, campos: [{ nome: 'assunto', valor: 'Sobre a sua nota {{ item.nota' }] }),
  no('fila', 'gravar', 'Responder', { lista: '', chave: '' }),
], 'inicio>ruins', 'ruins>tratar', 'tratar>fila')

const DESTINOS: [string, string, 'ok' | 'instavel' | 'fora', number, number, unknown][] = [
  ['POST', 'https://api.rotasul.example/coletas', 'instavel', 1, 240, { protocolo: 'RS-{{ pedido.corpo.pedido }}', previsao: 'amanhã, 9h' }],
  ['GET', 'https://estoque.serraalta.example/saldos', 'ok', 0, 90, CAFES.map(([produto], i) => ({ produto, saldo: [14, 62, 8, 35, 120][i], minimo: [30, 40, 25, 20, 80][i] }))],
  ['GET', 'https://loja.serraalta.example/carrinhos/:id', 'ok', 0, 60, { id: '{{ pedido.params.id }}', situacao: '{{ numero(pedido.params.id) % 3 == 0 ? "comprado" : "aberto" }}' }],
  ['GET', 'https://loja.serraalta.example/vendas-do-dia', 'ok', 0, 110, [4290, 12980, 11900, 6490, 9380].map((centavos, i) => ({ pedido: 4880 + i, centavos }))],
  ['POST', 'https://recados.example/envios', 'ok', 0, 180, { id: 'msg-{{ tamanho(pedido.chave) }}', situacao: 'enviado' }],
  ['POST', 'https://api.contabil.example/fechamentos', 'ok', 0, 320, { recibo: 'F-{{ pedido.corpo.dia }}' }],
]

/**
 * Dados fictícios, só com o banco vazio. O histórico não é inventado linha a linha: o motor de verdade roda cinco dias
 * num relógio acelerado, com esperas, novas tentativas e um serviço que cai.
 */
export async function semear(db: Db, fim = Date.now()) {
  if (db.get("SELECT 1 FROM meta WHERE chave = 'semeado'")) return
  for (const t of ['fluxo', 'lista', 'destino', 'chamada']) db.run(`DELETE FROM ${t}`)
  db.exec('PRAGMA synchronous = OFF')
  let t = fim - 5 * 24 * HORA
  const ex = criarExecutor(db, { relogio: () => t })

  const fluxos = ([['Pedidos para expedição', pedidos, true], ['Plano de torra', estoque, true], ['Carrinho parado', carrinho, true], ['Fechamento do dia', fechamento, true], ['Responder avaliações', avaliacoes, false]] as const)
    .map(([nome, grafo, ativo], i) => {
      const { id } = db.run('INSERT INTO fluxo (nome, ativo, versao, gancho, segredo, proxima_em, mudou_em) VALUES (?,?,1,?,?,?,?)', nome, ativo ? 1 : 0, `exemplo-${i + 1}`, `segredo-de-exemplo-${i + 1}`, ativo ? ex.proximaDe(grafo) : null, t)
      db.run('INSERT INTO versao (fluxo_id, numero, grafo, criada_em) VALUES (?,1,?,?)', id, JSON.stringify(grafo), t)
      return id
    })
  for (const [metodo, url, modo, falhas, ms, resposta] of DESTINOS) db.run('INSERT INTO destino (metodo, url, modo, status, falhas, ms, resposta) VALUES (?,?,?,200,?,?,?)', metodo, url, modo, falhas, ms, JSON.stringify(resposta, null, 2))

  let semente = 7
  const sorte = (n: number) => { semente = (semente * 48271) % 2147483647; return semente % n }
  let numero = 4700
  const lote = (tamanho: number): Item[] => Array.from({ length: tamanho }, (_, i) => {
    const [produto, centavos] = CAFES[sorte(CAFES.length)]!
    const qtd = 1 + sorte(3)
    return { pedido: ++numero, cliente: CLIENTES[sorte(CLIENTES.length)]!, situacao: i % 4 === 3 ? 'aberto' : 'pago', entrega: i % 2 ? 'normal' : 'expressa', uf: ['SP', 'MG', 'PR', 'RJ', 'SC'][sorte(5)]!, linhas: [{ produto, qtd, centavos: centavos * qtd }] }
  })
  const servico = (url: string, modo: string) => db.run('UPDATE destino SET modo = ? WHERE url LIKE ?', modo, `%${url}%`)
  const mandar = (i: number, itens: () => Item[]) => () => { ex.criar(ex.fluxo(fluxos[i]!), 'webhook', itens()) }

  const eventos: { em: number; fazer: () => void }[] = []
  for (let em = fim - 118 * HORA; em < fim - 2 * HORA; em += (3 + sorte(4)) * HORA + sorte(50) * MIN) eventos.push({ em, fazer: mandar(0, () => lote(1 + sorte(6))) })
  let carro = 700
  for (let em = fim - 110 * HORA; em < fim - 3 * HORA; em += (7 + sorte(6)) * HORA) eventos.push({ em, fazer: mandar(2, () => [{ carrinho: ++carro, nome: CLIENTES[carro % 10]!, email: `cliente${carro}@example.com`, centavos: 3900 + sorte(9000) }]) })
  eventos.push(
    { em: fim - 52 * HORA, fazer: () => servico('rotasul', 'fora') },
    { em: fim - 51 * HORA, fazer: mandar(0, () => lote(4)) },
    { em: fim - 50 * HORA, fazer: () => servico('rotasul', 'instavel') },
    // O contábil cai no último dia: sobra um fechamento com falha para refazer.
    { em: fim - 24 * HORA, fazer: () => servico('contabil', 'fora') },
    { em: fim - 41 * MIN, fazer: mandar(0, () => lote(6)) },
    { em: fim - 12 * MIN, fazer: mandar(2, () => [{ carrinho: 733, nome: 'Marina Couto', email: 'marina@example.com', centavos: 16390 }]) },
  )
  eventos.sort((a, b) => a.em - b.em)

  for (;;) {
    const relogio = db.get<{ t: number | null }>("SELECT min(t) t FROM (SELECT coalesce(acordar_em, 0) t FROM execucao WHERE status = 'rodando' UNION ALL SELECT proxima_em FROM fluxo WHERE ativo = 1)")!.t ?? Infinity
    const evento = eventos[0]?.em ?? Infinity
    const vez = Math.max(t, Math.min(relogio, evento))
    if (vez > fim) break
    t = vez
    if (evento <= t) eventos.shift()!.fazer()
    await ex.tique()
  }
  db.exec('PRAGMA synchronous = FULL')
  db.run("INSERT INTO meta (chave, valor) VALUES ('semeado', '1')")
}
