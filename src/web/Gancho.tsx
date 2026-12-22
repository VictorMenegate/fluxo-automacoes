import { useState } from 'react'
import { aleatorio, assinar } from '../core/assinatura.ts'
import { pedir } from './kit/api.ts'
import { avisar, Botao, Campo, Dialogo, Selo } from './kit/ui.tsx'
import type { Fluxo } from './tipos.ts'

async function copiar(texto: string) {
  try { await navigator.clipboard.writeText(texto); avisar('Copiado') } catch { avisar('O navegador não deixou copiar', 'ruim') }
}

export function Gancho(p: { fluxo: Fluxo; exemplo: string; sujo: boolean; aoTrocarSegredo: () => void }) {
  const [ver, setVer] = useState(false)
  const [dialogo, setDialogo] = useState<'teste' | 'segredo' | null>(null)
  const url = `${location.origin}/api/ganchos/${p.fluxo.gancho}`
  return (
    <>
      <Campo rotulo="Endereço">{(id) => <div className="linha-flex junto"><input id={id} readOnly className="codigo cresce" value={url} /><Botao pequeno onClick={() => copiar(url)}>Copiar</Botao></div>}</Campo>
      <Campo rotulo="Segredo">{(id) => <div className="linha-flex junto"><input id={id} readOnly className="codigo cresce" type={ver ? 'text' : 'password'} value={p.fluxo.segredo} /><Botao pequeno onClick={() => setVer(!ver)}>{ver ? 'Esconder' : 'Ver'}</Botao><Botao pequeno onClick={() => setDialogo('segredo')}>Trocar</Botao></div>}</Campo>
      <Botao disabled={!p.fluxo.ativo || p.sujo} onClick={() => setDialogo('teste')}>Enviar teste assinado</Botao>
      {(!p.fluxo.ativo || p.sujo) && <p className="mudo nota">{p.sujo ? 'Salve antes de testar.' : 'Ligue o fluxo para receber.'}</p>}
      {dialogo === 'segredo' && (
        <Dialogo titulo="Trocar o segredo?" aoFechar={() => setDialogo(null)} pe={<><Botao onClick={() => setDialogo(null)}>Voltar</Botao><Botao tipo="primario" onClick={() => { p.aoTrocarSegredo(); setDialogo(null) }}>Trocar</Botao></>}>
          <p>Quem assina com o segredo atual passa a ser recusado na hora.</p>
        </Dialogo>
      )}
      {dialogo === 'teste' && <Teste url={url} segredo={p.fluxo.segredo} exemplo={p.exemplo} aoFechar={() => setDialogo(null)} />}
    </>
  )
}

function Teste(p: { url: string; segredo: string; exemplo: string; aoFechar: () => void }) {
  const [corpo, setCorpo] = useState(p.exemplo)
  const [chave, setChave] = useState(() => `teste-${aleatorio(4)}`)
  const [r, setR] = useState<{ status: number; corpo: { execucao?: number; repetido?: boolean; erro?: string } } | null>(null)
  async function enviar() {
    try {
      const momento = String(Math.floor(Date.now() / 1000))
      const resp = await pedir(new URL(p.url).pathname, { method: 'POST', body: corpo, headers: { 'x-momento': momento, 'x-assinatura': await assinar(p.segredo, momento, corpo), 'idempotency-key': chave } })
      setR({ status: resp.status, corpo: await resp.json() })
    } catch (e) { avisar((e as Error).message, 'ruim') }
  }
  const aspas = (t: string) => `'${t.replaceAll("'", `'\\''`)}'`
  const comando = [
    `SEGREDO=${aspas(p.segredo)}`, `CORPO=${aspas(corpo)}`, 'MOMENTO=$(date +%s)',
    `ASSINATURA=$(printf '%s.%s' "$MOMENTO" "$CORPO" | openssl dgst -sha256 -hmac "$SEGREDO" | awk '{print $NF}')`,
    `curl -X POST ${aspas(p.url)} -H "x-momento: $MOMENTO" -H "x-assinatura: sha256=$ASSINATURA" -H ${aspas(`idempotency-key: ${chave}`)} --data-binary "$CORPO"`,
  ].join('\n')
  return (
    <Dialogo titulo="Enviar teste" largo aoFechar={p.aoFechar} pe={<><Botao onClick={() => copiar(comando)}>Copiar para o terminal</Botao><Botao tipo="primario" onClick={enviar}>Enviar</Botao></>}>
      <Campo rotulo="Corpo">{(id) => <textarea id={id} className="codigo" rows={9} spellCheck={false} value={corpo} onChange={(e) => setCorpo(e.target.value)} />}</Campo>
      <Campo rotulo="Chave de idempotência" dica="Repetir a chave devolve a mesma execução.">{(id) => <input id={id} className="codigo" value={chave} onChange={(e) => setChave(e.target.value)} />}</Campo>
      {r && <div className="linha-flex" role="status"><Selo tom={r.status < 300 ? 'bom' : 'ruim'}>{r.status}</Selo>{r.corpo.erro ?? (r.corpo.repetido ? 'Repetido, nada rodou de novo.' : 'Recebido.')}{r.corpo.execucao && <a href={`#/execucoes/${r.corpo.execucao}`}>Execução {r.corpo.execucao}</a>}</div>}
    </Dialogo>
  )
}
