// fuentes.mjs — los 5 tipos de letra incluidos (OFL, ver recursos/fuentes/LICENCIAS.md) y cómo usarlos en las plantillas.
// «ancho» = ancho medio de una letra en em (minúsculas / mayúsculas): sirve para que un golpe de subtítulos quepa en
// una línea sin medir en el navegador. Es una estimación prudente (por arriba).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CARPETA_FUENTES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'recursos', 'fuentes');

export const FUENTES = {
  Montserrat: { archivos: [{ f: 'montserrat/Montserrat-Variable.ttf', peso: '100 900' }], ancho: [0.64, 0.78], soloMayus: false, pesoTitulo: 900, pesoTexto: 800 },
  Inter: { archivos: [{ f: 'inter/Inter-Variable.ttf', peso: '100 900' }], ancho: [0.58, 0.72], soloMayus: false, pesoTitulo: 900, pesoTexto: 800 },
  Poppins: {
    archivos: [
      { f: 'poppins/Poppins-Medium.ttf', peso: '500' }, { f: 'poppins/Poppins-Bold.ttf', peso: '700' },
      { f: 'poppins/Poppins-ExtraBold.ttf', peso: '800' }, { f: 'poppins/Poppins-Black.ttf', peso: '900' },
    ],
    ancho: [0.64, 0.78], soloMayus: false, pesoTitulo: 900, pesoTexto: 800,
  },
  Anton: { archivos: [{ f: 'anton/Anton-Regular.ttf', peso: '400' }], ancho: [0.46, 0.52], soloMayus: false, pesoTitulo: 400, pesoTexto: 400 },
  'Bebas Neue': { archivos: [{ f: 'bebas-neue/BebasNeue-Regular.ttf', peso: '400' }], ancho: [0.42, 0.42], soloMayus: true, pesoTitulo: 400, pesoTexto: 400 },
};

// Nombre de letra de marca.json → una de las incluidas (sin distinguir mayúsculas ni espacios). null si no es ninguna.
export function fuenteIncluida(nombre) {
  if (!nombre) return null;
  const n = String(nombre).toLowerCase().replace(/[\s_-]+/g, '');
  return Object.keys(FUENTES).find((k) => k.toLowerCase().replace(/\s+/g, '') === n) ?? null;
}

// Copia los archivos de una letra a <composicion>/assets/fonts y devuelve el CSS @font-face.
export function prepararFuente(familia, carpetaComposicion) {
  const def = FUENTES[familia];
  if (!def) throw new Error(`LETRA_DESCONOCIDA: ${familia}`);
  const destino = path.join(carpetaComposicion, 'assets', 'fonts');
  fs.mkdirSync(destino, { recursive: true });
  return def.archivos.map(({ f, peso }) => {
    const nombre = path.basename(f);
    fs.copyFileSync(path.join(CARPETA_FUENTES, f), path.join(destino, nombre));
    return `@font-face { font-family: '${familia}'; src: url('assets/fonts/${nombre}') format('truetype'); font-weight: ${peso}; font-style: normal; font-display: block; }`;
  }).join('\n');
}

// Ancho estimado (px) de un texto a `tam` px.
export function anchoTexto(texto, familia, tam, { mayus = false } = {}) {
  const def = FUENTES[familia] ?? FUENTES.Montserrat;
  const t = String(texto);
  let em = 0;
  for (const ch of t) {
    if (ch === ' ') em += 0.28;
    else if (/[.,;:!¡?¿'"«»]/.test(ch)) em += 0.3;
    else if (/[iIl1|j]/.test(ch) && !mayus) em += def.ancho[0] * 0.5;
    else if (mayus || def.soloMayus || /[A-ZÁÉÍÓÚÑÜ0-9]/.test(ch)) em += def.ancho[1];
    else em += def.ancho[0];
  }
  return em * tam;
}
