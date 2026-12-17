// estilos.mjs — UNA familia de estilos neutros. Cada variante cambia la animación de los subtítulos, cuántas palabras
// salen por golpe, mayúsculas, tamaño, posición, el patrón de zooms y la transición de los cortes. Los colores, la letra
// y la llamada a la acción salen SIEMPRE de marca.json (B2): aquí no hay ningún color de nadie.
// Anti-clon (E9): historial-estilos.json guarda los últimos y montar.mjs no repite el del vídeo anterior.
//
// animacion:
//   pop       las palabras entran de una en una con rebote; la que suena, en color de acento
//   karaoke   el golpe entero en gris claro y cada palabra se enciende al decirla (y se queda encendida)
//   caja      el golpe sobre una caja de color; la palabra que suena cambia de color
//   barra     una pastilla de color de acento salta de palabra en palabra
//   subrayado una raya de acento debajo de la palabra que suena
//   una       una sola palabra enorme cada vez
//   suave     elegante: sin contorno, sombra suave, la que suena crece un poco
//   contorno  letras huecas (solo contorno) y la que suena se rellena de acento
export const ESTILOS = [
  { id: 'golpe-pop', animacion: 'pop', palabras: 2, mayus: true, tam: 92, posicion: 'abajo', letra: 'Montserrat', zoom: { cada: 2.2, escala: [1.0, 1.12, 1.04, 1.16] }, transicion: 'flash', sfx: 0.4 },
  { id: 'karaoke-limpio', animacion: 'karaoke', palabras: 3, mayus: false, tam: 80, posicion: 'abajo', letra: 'Inter', zoom: { cada: 3.0, escala: [1.0, 1.08, 1.0, 1.1] }, transicion: 'corte', sfx: 0.3 },
  { id: 'caja-marca', animacion: 'caja', palabras: 3, mayus: false, tam: 76, posicion: 'centro', letra: 'Poppins', zoom: { cada: 2.6, escala: [1.0, 1.1, 1.03, 1.14] }, transicion: 'barrido', sfx: 0.35 },
  { id: 'barra-acento', animacion: 'barra', palabras: 3, mayus: true, tam: 78, posicion: 'abajo', letra: 'Montserrat', zoom: { cada: 2.0, escala: [1.0, 1.14, 1.0, 1.18] }, transicion: 'zoom-golpe', sfx: 0.45 },
  { id: 'subrayado-fino', animacion: 'subrayado', palabras: 3, mayus: false, tam: 82, posicion: 'abajo', letra: 'Poppins', zoom: { cada: 2.8, escala: [1.0, 1.07, 1.12, 1.03] }, transicion: 'corte', sfx: 0.3 },
  { id: 'una-palabra', animacion: 'una', palabras: 1, mayus: true, tam: 140, posicion: 'centro', letra: 'Anton', zoom: { cada: 1.8, escala: [1.0, 1.15, 1.05, 1.2] }, transicion: 'flash', sfx: 0.45 },
  { id: 'suave-elegante', animacion: 'suave', palabras: 4, mayus: false, tam: 72, posicion: 'abajo', letra: 'Inter', zoom: { cada: 3.4, escala: [1.0, 1.06, 1.0, 1.09] }, transicion: 'corte', sfx: 0.3 },
  { id: 'contorno-energia', animacion: 'contorno', palabras: 2, mayus: true, tam: 104, posicion: 'centro', letra: 'Bebas Neue', zoom: { cada: 1.9, escala: [1.0, 1.13, 1.04, 1.18] }, transicion: 'barrido', sfx: 0.45 },
];

export const ANIMACIONES = ['pop', 'karaoke', 'caja', 'barra', 'subrayado', 'una', 'suave', 'contorno'];

// Elige variante: la pedida, o la primera que no esté entre las últimas usadas (orden barajado por la semilla de la pieza).
export function elegirEstilo({ pedido = null, evitar = [], semilla = '' } = {}) {
  if (pedido) {
    const e = ESTILOS.find((x) => x.id === pedido);
    if (!e) throw new Error(`ESTILO_DESCONOCIDO: «${pedido}». Hay: ${ESTILOS.map((x) => x.id).join(', ')}`);
    return e;
  }
  let h = 2166136261;
  for (const c of String(semilla)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  const orden = ESTILOS.map((e, i) => ({ e, k: ((h >>> 0) * (i + 7)) % 9973 })).sort((a, b) => a.k - b.k).map((x) => x.e);
  return orden.find((e) => !evitar.includes(e.id)) ?? orden[0];
}

// Mezcla la variante con la receta de «como este» (subtítulos, zooms, transiciones). La receta manda.
export function aplicarReceta(estilo, receta) {
  if (!receta) return { ...estilo };
  const s = { ...estilo, zoom: { ...estilo.zoom } };
  const sub = receta.subtitulos ?? {};
  if (sub.palabras_por_golpe) s.palabras = Math.max(1, Math.min(6, Math.round(sub.palabras_por_golpe)));
  if (typeof sub.mayusculas === 'boolean') s.mayus = sub.mayusculas;
  if (sub.posicion) s.posicion = ['arriba', 'centro', 'abajo'].includes(sub.posicion) ? sub.posicion : s.posicion;
  if (sub.tamano) s.tam = typeof sub.tamano === 'number' ? sub.tamano : ({ pequeno: 64, mediano: 80, grande: 100, enorme: 132 }[sub.tamano] ?? s.tam);
  if (sub.animacion && ANIMACIONES.includes(sub.animacion)) s.animacion = sub.animacion;
  if (sub.palabra_activa) {
    const pa = sub.palabra_activa;
    if (pa === 'fondo') s.animacion = 'barra';
    else if (pa === 'subrayado') s.animacion = 'subrayado';
    else if (pa === 'escala' && !sub.animacion) s.animacion = 'suave';
    // «color»: la palabra que suena cambia de color (no vale una animación de pastilla, raya o crecer)
    else if (pa === 'color' && ['barra', 'subrayado', 'suave'].includes(s.animacion)) s.animacion = sub.mayusculas === false ? 'karaoke' : 'pop';
    else if (pa === 'ninguna') s.activa = false;
  }
  if (sub.color) s.colorActiva = sub.color; // «acento» | «secundario» | «#hex»
  // sin palabra activa y con color: el texto entero va en ese color (subtítulos de un solo color)
  if (sub.palabra_activa === 'ninguna' && sub.color) s.colorTodo = true;
  if (sub.letra) s.letra = sub.letra;
  if (sub.visibles === false) s.sinSubtitulos = true;
  const z = receta.zooms ?? {};
  if (z.cada_segundos) s.zoom.cada = Number(z.cada_segundos);
  if (z.intensidad) {
    const top = { suave: 1.07, media: 1.13, fuerte: 1.2 }[z.intensidad] ?? 1.12;
    s.zoom.escala = [1.0, top, 1.0 + (top - 1) / 3, top];
  }
  if (z.activos === false) s.zoom.cada = 0;
  const t = receta.transiciones ?? {};
  if (t.tipo && ['corte', 'flash', 'barrido', 'zoom-golpe'].includes(t.tipo)) s.transicion = t.tipo;
  if (t.cada_cortes) s.transicionCada = Math.max(1, Math.round(t.cada_cortes));
  if (receta.sfx?.volumen) s.sfx = Math.min(0.5, Math.max(0.3, Number(receta.sfx.volumen)));
  s.id = `${estilo.id}+receta`;
  return s;
}
