// Comprueba que en el repo no se ha colado nada personal del dueño ni de sus clientes (requisito I1).
// Recorre los ficheros que sigue git y avisa de cada coincidencia (fichero:línea y qué patrón).
// Uso: node herramientas/revisar/limpieza.mjs   → sale con código 1 si encuentra algo.
// Los patrones privados (nombres, marcas, clientes, IDs de voz o de avatar…) NUNCA van escritos aquí:
// se pasan desde fuera, una línea por patrón, de dos formas que se suman:
//   ESCALAPP_LIMPIEZA_EXTRA=<ruta de un fichero FUERA del repo>   (en local)
//   ESCALAPP_LIMPIEZA_PRIVADA=<el texto del fichero>               (en CI, desde un secreto de GitHub)
// Cada línea es un texto literal sin distinguir mayúsculas; si empieza por «re:», es una expresión regular.
// Las líneas vacías y las que empiezan por # no cuentan.
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const PROPIO = 'herramientas/revisar/limpieza.mjs';

// Comprobaciones públicas: valen para cualquier dueño.
const PATRONES = [
  ['ruta personal de Windows', /[A-Z]:[\\/]+Users[\\/]+(?!(?:Public|Default|<|%|\$)\b)[\w.-]+/i],
  ['ruta personal de Mac', /\/Users\/(?!(?:Shared|<|\$))[\w.-]+/],
];

function anadir(texto) {
  for (const l of texto.split(/\r?\n/)) {
    const p = l.trim();
    if (!p || p.startsWith('#')) continue;
    const re = p.startsWith('re:') ? new RegExp(p.slice(3), 'i') : new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    PATRONES.push(['patrón privado', re]);
  }
}
const extra = process.env.ESCALAPP_LIMPIEZA_EXTRA;
if (extra && existsSync(extra)) anadir(readFileSync(extra, 'utf8'));
if (process.env.ESCALAPP_LIMPIEZA_PRIVADA) anadir(process.env.ESCALAPP_LIMPIEZA_PRIVADA);
const privados = PATRONES.length - 2;

const raiz = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim();
const lista = spawnSync('git', ['ls-files', '-z'], { cwd: raiz, encoding: 'utf8', maxBuffer: 1 << 26 });
if (lista.status !== 0) {
  console.error('limpieza: no pude listar los ficheros del repo.');
  process.exit(2);
}

const BINARIO = /\.(png|jpe?g|gif|webp|mp4|mov|m4v|webm|mp3|wav|m4a|ogg|woff2?|ttf|otf|zip|ico)$/i;
const hallazgos = [];
for (const rel of lista.stdout.split('\0').filter(Boolean)) {
  if (rel === PROPIO || BINARIO.test(rel)) continue;
  let texto;
  try { texto = readFileSync(path.join(raiz, rel), 'utf8'); } catch { continue; }
  texto.split(/\r?\n/).forEach((linea, i) => {
    for (const [nombre, re] of PATRONES) {
      if (re.test(linea)) hallazgos.push(`${rel}:${i + 1} (${nombre})`);
    }
  });
}

if (hallazgos.length) {
  console.error(`LIMPIEZA: ${hallazgos.length} coincidencia(s) que no deberían estar en el repo:`);
  for (const h of hallazgos) console.error(`  ${h}`);
  process.exit(1);
}
console.log(`LIMPIEZA OK: nada personal en el repo (${privados} patrones privados).`);
