import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { createApp } from './app.ts'
import { abrirNode } from './db-node.ts'
import { criarExecutor, ligarRelogio } from './executor.ts'
import { criarTabelas } from './schema.ts'
import { semear } from './semente.ts'

const db = abrirNode(process.env.DB_PATH ?? 'app.db')
criarTabelas(db)
await semear(db)
const executor = criarExecutor(db)

const raiz = new Hono()
raiz.route('/', createApp(db, executor))
raiz.use('/*', serveStatic({ root: './dist' }))

const port = Number(process.env.PORT ?? 3000)
const hostname = process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')
ligarRelogio(executor)
serve({ fetch: raiz.fetch, port, hostname }, () => console.log(`Pronto em http://localhost:${port}`))
