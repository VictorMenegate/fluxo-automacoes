import type { Db } from './db.ts'

export function criarTabelas(db: Db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS fluxo (
  id INTEGER PRIMARY KEY, nome TEXT NOT NULL, ativo INTEGER NOT NULL DEFAULT 0 CHECK (ativo IN (0,1)), versao INTEGER NOT NULL,
  gancho TEXT NOT NULL UNIQUE, segredo TEXT NOT NULL, proxima_em INTEGER, mudou_em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS fluxo_agenda ON fluxo (proxima_em) WHERE ativo = 1 AND proxima_em IS NOT NULL;
-- Toda execução aponta para a versão que rodou, então editar o fluxo não reescreve o passado.
CREATE TABLE IF NOT EXISTS versao (
  fluxo_id INTEGER NOT NULL REFERENCES fluxo ON DELETE CASCADE, numero INTEGER NOT NULL, grafo TEXT NOT NULL CHECK (json_valid(grafo)), criada_em INTEGER NOT NULL,
  PRIMARY KEY (fluxo_id, numero)
);
CREATE TABLE IF NOT EXISTS execucao (
  id INTEGER PRIMARY KEY, fluxo_id INTEGER NOT NULL, versao INTEGER NOT NULL,
  origem TEXT NOT NULL CHECK (origem IN ('manual','agenda','webhook','refeita')),
  status TEXT NOT NULL DEFAULT 'rodando' CHECK (status IN ('rodando','ok','falhou','cancelada')),
  raiz INTEGER NOT NULL, refaz_de INTEGER REFERENCES execucao ON DELETE SET NULL,
  criada_em INTEGER NOT NULL, terminada_em INTEGER, acordar_em INTEGER, agendada_para INTEGER,
  trava TEXT, trava_ate INTEGER,
  FOREIGN KEY (fluxo_id, versao) REFERENCES versao ON DELETE CASCADE,
  UNIQUE (fluxo_id, agendada_para)
);
CREATE INDEX IF NOT EXISTS execucao_fila ON execucao (acordar_em) WHERE status = 'rodando';
CREATE INDEX IF NOT EXISTS execucao_fluxo ON execucao (fluxo_id, id DESC);
CREATE TABLE IF NOT EXISTS execucao_no (
  execucao_id INTEGER NOT NULL REFERENCES execucao ON DELETE CASCADE, no_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pendente','esperando','ok','pulado','falhou')),
  entrada TEXT NOT NULL, saidas TEXT NOT NULL, feitos TEXT NOT NULL, tentativa INTEGER NOT NULL, retoma_em INTEGER, erro TEXT, reuso INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (execucao_id, no_id),
  CHECK ((status = 'esperando') = (retoma_em IS NOT NULL))
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS passo (
  id INTEGER PRIMARY KEY, execucao_id INTEGER NOT NULL REFERENCES execucao ON DELETE CASCADE, no_id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('ok','pulado','dormiu','tentar','falhou','reuso')), em INTEGER NOT NULL, erro TEXT, ate INTEGER, contagem TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS passo_execucao ON passo (execucao_id, id);
CREATE TABLE IF NOT EXISTS recebimento (
  fluxo_id INTEGER NOT NULL REFERENCES fluxo ON DELETE CASCADE, chave TEXT NOT NULL, corpo TEXT NOT NULL,
  execucao_id INTEGER NOT NULL REFERENCES execucao ON DELETE CASCADE, em INTEGER NOT NULL,
  PRIMARY KEY (fluxo_id, chave)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS lista (id INTEGER PRIMARY KEY, nome TEXT NOT NULL COLLATE NOCASE UNIQUE);
CREATE TABLE IF NOT EXISTS registro (
  id INTEGER PRIMARY KEY, lista_id INTEGER NOT NULL REFERENCES lista ON DELETE CASCADE, chave TEXT NOT NULL, dados TEXT NOT NULL,
  execucao_id INTEGER REFERENCES execucao ON DELETE SET NULL, em INTEGER NOT NULL, UNIQUE (lista_id, chave)
);
-- Simulador: o que cada endereço fictício responde e o que ele recebeu.
CREATE TABLE IF NOT EXISTS destino (
  id INTEGER PRIMARY KEY, metodo TEXT NOT NULL CHECK (metodo IN ('GET','POST','PUT','DELETE')), url TEXT NOT NULL,
  modo TEXT NOT NULL CHECK (modo IN ('ok','instavel','fora')), status INTEGER NOT NULL, falhas INTEGER NOT NULL, ms INTEGER NOT NULL, resposta TEXT NOT NULL CHECK (json_valid(resposta)),
  UNIQUE (metodo, url)
);
CREATE TABLE IF NOT EXISTS chamada (
  id INTEGER PRIMARY KEY, metodo TEXT NOT NULL, url TEXT NOT NULL, corpo TEXT NOT NULL, chave TEXT NOT NULL,
  status INTEGER NOT NULL, resposta TEXT NOT NULL, ms INTEGER NOT NULL, em INTEGER NOT NULL, repetida INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS chamada_chave ON chamada (chave);
CREATE TABLE IF NOT EXISTS meta (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
`)
}
