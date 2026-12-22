import { useRota } from './kit/rota.ts'
import { Casca, Vazio } from './kit/ui.tsx'
import { Editor } from './telas/Editor.tsx'
import { Execucao } from './telas/Execucao.tsx'
import { Execucoes } from './telas/Execucoes.tsx'
import { Fluxos } from './telas/Fluxos.tsx'
import { Listas } from './telas/Listas.tsx'
import { Servicos } from './telas/Servicos.tsx'

export function App() {
  const { partes: [tela, id], busca } = useRota()
  const n = id !== undefined && /^\d+$/.test(id) ? Number(id) : undefined
  return (
    <Casca nome="Fluxo de Automações" itens={[{ para: '/', rotulo: 'Editor' }, { para: '/fluxos', rotulo: 'Fluxos' }, { para: '/execucoes', rotulo: 'Execuções' }, { para: '/listas', rotulo: 'Listas' }, { para: '/servicos', rotulo: 'Serviços' }]}>
      {tela === undefined ? <Editor noInicial={busca.get('no') ?? undefined} />
        : tela === 'fluxos' ? (n ? <Editor id={n} noInicial={busca.get('no') ?? undefined} /> : <Fluxos />)
        : tela === 'execucoes' ? (n ? <Execucao key={n} id={n} /> : <Execucoes busca={busca} />)
        : tela === 'listas' ? <Listas id={n} />
        : tela === 'servicos' ? <Servicos />
        : <><h1>Página não encontrada</h1><Vazio><a href="#/">Ir para o editor</a></Vazio></>}
    </Casca>
  )
}
