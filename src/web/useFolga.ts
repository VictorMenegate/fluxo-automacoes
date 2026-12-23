import { useSyncExternalStore } from 'react'
import type { Folga } from './Quadro.tsx'

const estreita = matchMedia('(max-width: 960px)')
const ouvir = (f: () => void) => { estreita.addEventListener('change', f); addEventListener('resize', f); return () => { estreita.removeEventListener('change', f); removeEventListener('resize', f) } }

/** O que as docas cobrem da mesa. Acompanha as medidas de app.css. */
export function useFolga(tipo: 'editor' | 'execucao', gaveta: boolean, gavetaNoCelular = gaveta): Folga {
  const celular = useSyncExternalStore(ouvir, () => estreita.matches)
  const altura = useSyncExternalStore(ouvir, () => innerHeight)
  if (celular) return { t: tipo === 'editor' ? 92 : 136, l: 16, r: 16, b: gavetaNoCelular ? Math.round(altura * 0.6) + 20 : tipo === 'editor' ? 190 : 262 }
  const lado = tipo === 'editor' ? 344 : 400
  return { t: 148, l: tipo === 'editor' ? 122 : 36, r: gaveta ? lado + 36 : 36, b: tipo === 'editor' ? 96 : 180 }
}
