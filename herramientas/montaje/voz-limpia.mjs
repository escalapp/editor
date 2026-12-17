// voz-limpia.mjs — limpieza LIGERA de la voz (E6, T7) solo con ffmpeg: quita graves de ruido, reduce el ruido de fondo
// y compacta un poco la dinámica. Si hay un modelo RNNoise (.rnnn) en ~/EscalappEditor/.bin/rnnoise/, usa arnndn.
// DeepFilterNet queda fuera de la v1 (pesado).
import fs from 'node:fs';
import path from 'node:path';
import { CARPETAS } from '../comun/rutas.mjs';
import { tieneFiltro, rutaFiltro } from './util.mjs';

export function modeloRnn() {
  const dir = path.join(CARPETAS.bin, 'rnnoise');
  if (!fs.existsSync(dir)) return null;
  const f = fs.readdirSync(dir).find((x) => x.endsWith('.rnnn'));
  return f ? path.join(dir, f) : null;
}

// Cadena de filtros de audio para la voz. `intensidad`: 'ligera' (por defecto) | 'media' | 'ninguna'.
export function filtroVozLimpia({ intensidad = 'ligera' } = {}) {
  if (intensidad === 'ninguna') return { filtro: 'anull', metodo: 'sin limpieza' };
  const rnn = modeloRnn();
  const ruido = rnn && tieneFiltro('arnndn')
    ? `arnndn=m='${rutaFiltro(rnn)}':mix=${intensidad === 'media' ? 0.9 : 0.7}`
    : `afftdn=nr=${intensidad === 'media' ? 14 : 9}:nf=-48:tn=1`;
  return {
    filtro: `highpass=f=75,${ruido},acompressor=threshold=-21dB:ratio=2.2:attack=12:release=180:makeup=1.5`,
    metodo: rnn ? 'arnndn (RNNoise) + compresor suave' : 'afftdn + compresor suave',
  };
}
