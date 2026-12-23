import { useEffect, useRef, type ReactNode } from 'react'
import { ir, useRota } from './kit/rota.ts'
import { Fechar, Folha, Vazio } from './kit/ui.tsx'
import { Editor } from './telas/Editor.tsx'
import { Execucao } from './telas/Execucao.tsx'
import { Execucoes } from './telas/Execucoes.tsx'
import { Fluxos } from './telas/Fluxos.tsx'
import { Listas } from './telas/Listas.tsx'
import { Servicos } from './telas/Servicos.tsx'

const FOLHAS = [
  { para: 'fluxos', rotulo: 'Fluxos', icone: 'M3 5h5v4H3zM12 11h5v4h-5zM8 7c5 0 0 6 4 6' },
  { para: 'execucoes', rotulo: 'Execuções', icone: 'M5 3v14M9 5h8M9 10h8M9 15h5M3 5h4M3 10h4M3 15h4' },
  { para: 'listas', rotulo: 'Listas', icone: 'M3 4h14v12H3zM3 8h14M8 8v8' },
  { para: 'servicos', rotulo: 'Serviços', icone: 'M7 3v4M13 3v4M5 7h10v3a5 5 0 0 1-10 0zM10 15v2' },
] as const

/** A mesa nunca sai da tela. As folhas abrem por cima e, ao fechar, ela está como ficou. */
export function App() {
  const { caminho, partes: [tela, id], busca } = useRota()
  const n = id !== undefined && /^\d+$/.test(id) ? Number(id) : undefined
  const naMesa = tela === undefined || (n !== undefined && (tela === 'fluxos' || tela === 'execucoes'))
  const mesa = useRef({ caminho: '/', execucao: undefined as number | undefined, fluxo: undefined as number | undefined })
  if (naMesa) mesa.current = { caminho, execucao: tela === 'execucoes' ? n : undefined, fluxo: tela === 'fluxos' ? n : undefined }
  const { execucao, fluxo, caminho: volta } = mesa.current
  const nav = useRef<HTMLElement>(null)
  useEffect(() => { if (naMesa) (document.activeElement as HTMLElement | null)?.closest('.folha') && nav.current?.focus() }, [naMesa])

  let folha: ReactNode = null
  if (!naMesa) {
    folha = tela === 'fluxos' ? <Fluxos />
      : tela === 'execucoes' ? <Execucoes busca={busca} />
      : tela === 'listas' ? <Listas id={n} />
      : tela === 'servicos' ? <Servicos />
      : <Folha titulo="Página não encontrada"><Vazio><a href="#/">Ir para a mesa</a></Vazio></Folha>
  }
  const item = (para: string, rotulo: string, icone: string, ativo: boolean) => (
    <a key={para} href={`#${para}`} aria-current={ativo ? 'page' : undefined}><svg viewBox="0 0 20 20" aria-hidden="true"><path className="icone" d={icone} /></svg><span data-rotulo={rotulo}>{rotulo}</span></a>
  )
  return (
    <Fechar value={volta}>
      {execucao !== undefined
        ? <Execucao key={execucao} id={execucao} fundo={!naMesa} />
        : <Editor id={fluxo} noInicial={naMesa ? busca.get('no') ?? undefined : undefined} fundo={!naMesa} aoApagar={() => { mesa.current = { caminho: '/', execucao: undefined, fluxo: undefined }; ir('/fluxos') }} />}
      {folha && <><a className="veu" href={`#${volta}`} tabIndex={-1} aria-hidden="true" />{folha}</>}
      <nav ref={nav} tabIndex={-1} className="principal" aria-label="Principal">
        <a className="marca" href="#/" aria-label="Fluxo de Automações"><img src="./favicon.svg" alt="" width="26" height="26" /><span>Fluxo de Automações</span></a>
        {item(naMesa ? caminho : volta, 'Mesa', 'M3 10c0 6 14 6 14 0M3 7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M17 7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M3 7.5V10M17 7.5V10', naMesa)}
        {FOLHAS.map((f) => item(`/${f.para}`, f.rotulo, f.icone, !naMesa && tela === f.para))}
      </nav>
    </Fechar>
  )
}
