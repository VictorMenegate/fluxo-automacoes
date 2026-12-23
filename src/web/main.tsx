import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { usarTransporte } from './kit/api.ts'
import { Avisos } from './kit/ui.tsx'
import './kit/fontes.css'
import './kit/kit.css'
import './app.css'

if (import.meta.env.MODE === 'demo') {
  const [{ abrirNavegador }, { createApp }, { criarTabelas }, { semear }, { criarExecutor, ligarRelogio }] = await Promise.all([
    import('../demo/db-navegador.ts'), import('../server/app.ts'), import('../server/schema.ts'),
    import('../server/semente.ts'), import('../server/executor.ts'),
  ])
  const db = await abrirNavegador()
  criarTabelas(db)
  await semear(db)
  const executor = criarExecutor(db)
  ligarRelogio(executor)
  const app = createApp(db, executor)
  usarTransporte(async (url, init) => app.request(url, init))
}

createRoot(document.getElementById('root')!).render(<><App /><Avisos /></>)
