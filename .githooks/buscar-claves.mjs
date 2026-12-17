// Mira solo las líneas que entran en el commit (git diff --cached) y para si alguna parece una clave:
//   · sk_, sk-, xi-, r8_, ghp_ o github_pat_ seguidos de 16 caracteres o más;
//   · una línea NOMBRE=valor con un valor de 20 caracteres o más.
// Nunca imprime el valor: solo el archivo y la línea.
import { spawnSync } from 'node:child_process';

const PREFIJO = /(?:sk_|sk-|xi-|r8_|ghp_|github_pat_)[A-Za-z0-9_-]{16,}/;
const NOMBRE_VALOR = /^\s*(?:export\s+)?[A-Z][A-Z0-9_]*\s*=\s*["']?[^\s"']{20,}/;

const diff = spawnSync('git', ['diff', '--cached', '-U0', '--no-color', '--no-ext-diff'], { encoding: 'utf8', maxBuffer: 1 << 28 });
if (diff.status !== 0) {
  console.error('buscar-claves: no pude leer el commit.');
  process.exit(1);
}

const hallazgos = [];
let archivo = '';
let linea = 0;
for (const l of diff.stdout.split(/\r?\n/)) {
  if (l.startsWith('+++ ')) { archivo = l.replace(/^\+\+\+ (b\/)?/, ''); continue; }
  const h = l.match(/^@@ -\S+ \+(\d+)/);
  if (h) { linea = Number(h[1]); continue; }
  if (l.startsWith('+')) {
    const texto = l.slice(1);
    if (PREFIJO.test(texto)) hallazgos.push(`${archivo}:${linea} (prefijo de clave)`);
    else if (NOMBRE_VALOR.test(texto)) hallazgos.push(`${archivo}:${linea} (NOMBRE=valor largo)`);
    linea++;
  }
}

if (hallazgos.length) {
  console.error('COMMIT PARADO: esto parece una clave. Sácala del archivo (las claves van en el .env de la carpeta de trabajo):');
  for (const h of hallazgos) console.error(`  ${h}`);
  process.exit(1);
}
