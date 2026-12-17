import '../comun/arranque.mjs';
// montar.mjs — el montaje entero, de los vídeos del cliente a listos/<fecha>-<nombre>/ (Q2). Se puede retomar (E11).
// Uso:
//   node herramientas/montaje/montar.mjs <vídeo | carpeta> --tipo <tipo> [opciones]
// Tipos (E8): hablando · lista · historia · varios-clips · motivacional · demo-app
// Opciones:
//   --x <0-1>               centro del recorte para un vídeo horizontal (lo decide Claude mirando 3 fotogramas)
//   --modo recorte|fondo    fondo = vídeo entero sobre fondo desenfocado (si la persona se mueve o no hay cara clara)
//   --cara x0,y0,x1,y1      caja de la cara en el 9:16 final, en fracciones (de mirar/encuadre.jpg). Los textos la evitan.
//   --estilo <id>           fija el estilo (si no, uno distinto del último: anti-clon E9)
//   --receta <receta.json>  «hazme uno como este» (F3): ritmo, estructura, subtítulos, zooms, transiciones, textos, SFX
//                           y capas (recurso, pantalla partida, tarjeta, gancho grande)
//   --recursos <carpeta>    clips, imágenes y capturas del cliente para las capas (por defecto mis-videos/recursos si
//                           existe). Sin receta ni --capas: planos de apoyo repartidos solos (editar sin referencia)
//   --capas <capas.json>    [{"capa":"recurso","palabra":"batido","dur":2,"recurso":"batido.mp4"}] o con "t" (vídeo cortado);
//                           capa: cara · recurso · pantalla-partida · tarjeta (con "tarjeta": {tipo, texto|valor|items})
//   --gancho-grande "texto" texto GIGANTE de 0 a 1,5 s (*palabra* = acento); sin tapar los ojos
//   --ia                    el cliente ha dicho «sí» al coste del vídeo IA (MuAPI, con su clave) para las partes con "ia"
//   --sin-recursos          no usa la carpeta de recursos por defecto (con --prueba no se usa salvo --recursos)
//   --gancho "texto"        rótulo de los primeros segundos (*palabra* = color de acento)
//   --cta "texto" | --sin-cta   llamada a la acción del final (por defecto la de marca.json)
//   --textos <textos.json>  [{"texto":"1 · *Proteína*","palabra":"proteína","dur":2}] o con "t" en segundos
//   --titular "texto"       titular de la portada (por defecto el gancho)
//   --musica <archivo>      cama musical del cliente, con ducking (E7). Sin esto, sin música.
//   --nombre <texto>        nombre de la pieza (carpeta en trabajo/ y en listos/)
//   --idioma es             idioma de la voz · --motor auto|gratis|scribe (transcripción)
//   --desde s --hasta s     solo un trozo (obligatorio si el vídeo dura más de 10 minutos)
//   --sin-cortes · --sin-repes · --sin-subtitulos · --umbral 0.35 (silencio mínimo que se quita)
//   --solo-preparar         prepara, transcribe y deja mirar/ (fotos con rejilla) y para: Claude mira y vuelve con --cara
//   --rehacer <paso>        fuerza un paso y los siguientes (preparar, transcribir, cortar, plan, render, audio, final)
//   --prueba                prueba de instalación (A7): monta y pasa la QA, pero no entrega en listos/ ni cuenta en el historial
// El estado vive en trabajo/<pieza>/estado.json: si se corta (límite del plan, ordenador apagado), la misma orden sigue
// donde iba y NO repite lo ya hecho (por ejemplo, no vuelve a transcribir).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { CARPETAS, REQUISITOS, crearCarpetas } from '../comun/rutas.mjs';
import {
  ffmpegAsync, ffmpegBin, sondear, duracion, leerJson, escribirJson, huella, huellaArchivo, argumentos, slug, fechaHoy,
  videosDeCarpeta, EXT_VIDEO, r3,
} from './util.mjs';
import { argsNormalizar, mirar } from './reencuadre.mjs';
import { transcribir } from './transcribir.mjs';
import { planCortes, aplicarCortes, mapearPalabras, alinearConPausas, tiemposDeCorte, SILENCIO_MIN } from './cortar.mjs';
import { planMontaje } from './plan.mjs';
import { recetaConCapas, capaDe, recogerRecursos, tramosDeReceta, tramosDeLista, tramosAuto, partirLargos, asignarRecursos, componerBase, tiempoDePalabra } from './capas.mjs';
import { hayStock, buscarStock } from './stock.mjs';
import { hayIa, generarVideoIa } from './video-ia.mjs';
import { componer, lint, renderizar, mezclarAudio, finalizar } from './ensamblar.mjs';
import { leerMarca } from './marca.mjs';
import { ESTILOS, elegirEstilo, aplicarReceta } from '../../plantillas/estilos.mjs';
import { ejecutarQa } from '../revisar/qa.mjs';
import { ultimosEstilos, registrarEstilo } from '../revisar/historial-estilos.mjs';
import { portada } from '../portada/build-thumbnail.mjs';

export const TIPOS = {
  hablando: { nombre: 'hablando a cámara', silencios: true, repes: true, subtitulos: true, zooms: true, sfx: true, umbral: SILENCIO_MIN, estilos: null },
  lista: { nombre: 'top o lista', silencios: true, repes: true, subtitulos: true, zooms: true, sfx: true, umbral: SILENCIO_MIN, estilos: ['barra-acento', 'golpe-pop', 'caja-marca', 'una-palabra', 'contorno-energia'] },
  historia: { nombre: 'historia', silencios: true, repes: true, subtitulos: true, zooms: true, sfx: true, umbral: 0.5, estilos: ['suave-elegante', 'subrayado-fino', 'karaoke-limpio', 'caja-marca'] },
  'varios-clips': { nombre: 'varios clips', silencios: true, repes: true, subtitulos: true, zooms: true, sfx: true, umbral: SILENCIO_MIN, estilos: null },
  motivacional: { nombre: 'motivacional o solo texto', silencios: false, repes: false, subtitulos: true, zooms: true, sfx: true, umbral: SILENCIO_MIN, estilos: ['una-palabra', 'contorno-energia', 'suave-elegante'] },
  'demo-app': { nombre: 'demo de app', silencios: true, repes: true, subtitulos: true, zooms: true, sfx: true, umbral: SILENCIO_MIN, estilos: ['caja-marca', 'karaoke-limpio', 'subrayado-fino'], modo: 'fondo' },
};
const ALIAS = { 'hablando-a-camara': 'hablando', camara: 'hablando', top: 'lista', listicle: 'lista', 'solo-texto': 'motivacional', texto: 'motivacional', demo: 'demo-app', app: 'demo-app', multiclip: 'varios-clips', varios: 'varios-clips' };
const PASOS = ['preparar', 'transcribir', 'cortar', 'recursos', 'plan', 'capas', 'render', 'audio', 'final', 'qa', 'portada', 'entrega'];
const MAX_SIN_RANGO = 600; // caso límite: vídeo de más de 10 minutos → pedir qué trozo

const lineas = (txt) => txt.split(/\r?\n/);
function versionFfmpeg() {
  const r = spawnSync(ffmpegBin(), ['-version'], { encoding: 'utf8', windowsHide: true });
  return lineas(r.stdout || '')[0]?.replace(/ Copyright.*$/, '') ?? 'ffmpeg';
}
function parseCara(t) {
  if (!t) return null;
  const n = String(t).split(/[,;\s]+/).map(Number);
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x) || x < 0 || x > 1) || n[2] <= n[0] || n[3] <= n[1]) throw new Error('CARA_MAL: --cara va como x0,y0,x1,y1 en fracciones de 0 a 1 (por ejemplo 0.3,0.12,0.7,0.45).');
  return { x0: n[0], y0: n[1], x1: n[2], y1: n[3] };
}
// Huella de una carpeta (nombres y tamaños, 2 niveles): si el cliente añade o cambia un recurso, se rehace.
function huellaCarpeta(dir, nivel = 0) {
  if (!dir || !fs.existsSync(dir)) return null;
  return fs.readdirSync(dir).sort().map((f) => {
    const q = path.join(dir, f);
    const s = fs.statSync(q);
    return s.isDirectory() ? (nivel < 2 ? [f, huellaCarpeta(q, nivel + 1)] : f) : `${f}:${s.size}`;
  });
}
const primeraFrase = (palabras, max = 7) => {
  const out = [];
  for (const p of palabras) { out.push(p.word.replace(/[.,;:!?…]+$/u, '')); if (/[.?!…]$/.test(p.word) || out.length >= max) break; }
  return out.join(' ');
};

export async function montar(entrada, op = {}) {
  crearCarpetas();
  const tipoId = ALIAS[op.tipo] ?? op.tipo ?? 'hablando';
  const tipo = TIPOS[tipoId];
  if (!tipo) throw new Error(`TIPO_DESCONOCIDO: «${op.tipo}». Tipos: ${Object.keys(TIPOS).join(', ')}`);
  if (!fs.existsSync(entrada)) throw new Error(`NO_EXISTE: ${entrada}`);
  const esCarpeta = fs.statSync(entrada).isDirectory();
  const archivos = esCarpeta ? videosDeCarpeta(entrada) : [path.resolve(entrada)];
  if (!archivos.length) throw new Error(`SIN_VIDEOS: no hay vídeos (.mov, .mp4, .m4v…) en ${entrada}`);
  for (const a of archivos) if (!EXT_VIDEO.test(a)) throw new Error(`NO_ES_VIDEO: ${path.basename(a)}`);

  const pieza = slug(op.nombre ?? path.basename(entrada).replace(/\.[^.]+$/, ''));
  const dir = path.join(CARPETAS.trabajo, pieza);
  fs.mkdirSync(dir, { recursive: true });
  const rutaEstado = path.join(dir, 'estado.json');
  const estado = leerJson(rutaEstado, { version: 1, pieza, creado: new Date().toISOString(), pasos: {} });
  const marca = leerMarca();
  const receta = op.receta ? leerJson(op.receta) : null;
  const avisos = [];
  const tiempos = {};
  const desde = op.desde != null ? Number(op.desde) : null;
  const hasta = op.hasta != null ? Number(op.hasta) : null;

  const rehacerDesde = op.rehacer ? PASOS.indexOf(op.rehacer) : -1;
  if (op.rehacer && rehacerDesde < 0) throw new Error(`PASO_DESCONOCIDO: «${op.rehacer}». Pasos: ${PASOS.join(', ')}`);
  const guardar = () => { estado.actualizado = new Date().toISOString(); escribirJson(rutaEstado, estado); };
  const hecho = (paso, h, salidas = []) => {
    const p = estado.pasos[paso];
    if (rehacerDesde >= 0 && PASOS.indexOf(paso) >= rehacerDesde) return false;
    return !!p && p.huella === h && salidas.every((s) => fs.existsSync(path.join(dir, s)));
  };
  const paso = async (nombre, hParametros, salidas, fn) => {
    // la huella lleva también cuándo se hicieron los pasos anteriores: si uno se rehace, todos los de después también
    const h = huella({ p: hParametros, antes: PASOS.slice(0, PASOS.indexOf(nombre)).map((p) => estado.pasos[p]?.hecho ?? null) });
    if (hecho(nombre, h, salidas)) { console.log(`· ${nombre}: ya estaba hecho`); return estado.pasos[nombre].datos ?? {}; }
    console.log(`· ${nombre}…`);
    const t0 = Date.now();
    const datos = (await fn()) ?? {};
    tiempos[nombre] = r3((Date.now() - t0) / 1000);
    estado.pasos[nombre] = { huella: h, hecho: new Date().toISOString(), segundos: tiempos[nombre], datos };
    guardar();
    return datos;
  };
  estado.entradas = archivos.map((a) => path.basename(a));
  estado.tipo = tipoId;
  guardar();

  // ---------- 1. preparar: color + encuadre + 30 fps, y unir si son varios clips ----------
  const infos = archivos.map((a) => sondear(a));
  const total = infos.reduce((s, i) => s + i.duracion, 0);
  if (total > MAX_SIN_RANGO && desde == null && hasta == null) {
    throw new Error(`VIDEO_LARGO: dura ${Math.round(total / 60)} min. Dile al cliente que es largo y pregúntale qué trozo quiere; luego usa --desde y --hasta (segundos).`);
  }
  const modoPedido = op.modo ?? tipo.modo ?? 'auto';
  const x = op.x != null ? Number(op.x) : null;
  const hPrep = huella({ a: archivos.map(huellaArchivo), x, modo: modoPedido, desde, hasta });
  const prep = await paso('preparar', hPrep, ['normalizado.mp4'], async () => {
    fs.mkdirSync(path.join(dir, 'clips'), { recursive: true });
    const hechos = [];
    let detalle = null;
    for (const [i, info] of infos.entries()) {
      const destino = path.join(dir, 'clips', `${String(i + 1).padStart(2, '0')}.mp4`);
      const n = argsNormalizar(info, `${destino}.tmp.mp4`, { modo: modoPedido, x });
      const args = (desde != null || hasta != null) && infos.length === 1
        ? [...(desde != null ? ['-ss', String(desde)] : []), ...(hasta != null ? ['-to', String(hasta)] : []), ...n.args]
        : n.args;
      await ffmpegAsync(args);
      fs.renameSync(`${destino}.tmp.mp4`, destino);
      hechos.push(destino);
      detalle ??= { modo: n.modo, color: n.color, recorte: n.recorte };
    }
    const norm = path.join(dir, 'normalizado.mp4');
    if (hechos.length === 1) fs.copyFileSync(hechos[0], norm);
    else {
      const lista = path.join(dir, 'clips', 'lista.txt');
      fs.writeFileSync(lista, hechos.map((h) => `file '${h.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
      await ffmpegAsync(['-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', '-movflags', '+faststart', `${norm}.tmp.mp4`]);
      fs.renameSync(`${norm}.tmp.mp4`, norm);
    }
    return { ...detalle, clips: archivos.map((a) => path.basename(a)), hdr: infos.some((i) => i.hdr), duracion: r3(duracion(norm)), orden: archivos.length > 1 ? 'por nombre y fecha' : null };
  });
  if (archivos.length > 1) avisos.push(`Uní ${archivos.length} clips en orden por nombre y fecha: ${archivos.map((a) => path.basename(a)).join(', ')}.`);
  if (prep.color?.includes('aproximado')) avisos.push('Este ffmpeg no tiene zscale: el paso de HDR a SDR es aproximado. Lanza «empezar» para poner un ffmpeg completo.');

  // ---------- 2. transcribir ----------
  const idioma = op.idioma ?? marca.idioma ?? 'es';
  const hTrans = huella({ hPrep, idioma, motor: op.motor ?? 'auto' });
  const trans = await paso('transcribir', hTrans, ['palabras.json'], async () => {
    const r = await transcribir(path.join(dir, 'normalizado.mp4'), { idioma, motor: op.motor ?? 'auto', tmp: path.join(dir, 'tmp') });
    escribirJson(path.join(dir, 'palabras.json'), r.palabras);
    fs.writeFileSync(path.join(dir, 'transcripcion.txt'), `${r.palabras.map((p) => p.word).join(' ')}\n`);
    return { motor: r.motor, palabras: r.palabras.length, segundos: r.segundos, aviso: r.aviso, pago: r.pago };
  });
  if (trans.aviso) avisos.push(trans.aviso);
  const palabras = leerJson(path.join(dir, 'palabras.json'));
  const sinVoz = palabras.length < 3;
  if (sinVoz) avisos.push('No oigo voz (o casi): va sin subtítulos y sin quitar silencios.');

  // mirar: fotos del 9:16 con rejilla para que Claude lea la caja de la cara (--cara)
  if (!fs.existsSync(path.join(dir, 'mirar', 'encuadre.jpg')) || estado.pasos.preparar?.hecho > (estado.mirado ?? '')) {
    mirar(path.join(dir, 'normalizado.mp4'), path.join(dir, 'mirar'));
    estado.mirado = new Date().toISOString();
    guardar();
  }
  if (op['solo-preparar']) {
    return { pieza, dir, parado: 'solo-preparar', mirar: path.join(dir, 'mirar', 'encuadre.jpg'), transcripcion: path.join(dir, 'transcripcion.txt'), avisos };
  }

  // ---------- 3. cortar ----------
  const quitarSil = tipo.silencios && !sinVoz && !op['sin-cortes'];
  const quitarRepes = tipo.repes && !sinVoz && !op['sin-cortes'] && !op['sin-repes'];
  const umbral = Number(op.umbral ?? receta?.ritmo?.silencio_max ?? tipo.umbral);
  const hCort = huella({ hTrans, quitarSil, quitarRepes, umbral });
  const cort = await paso('cortar', hCort, ['cortado.mp4', 'palabras-final.json', 'cortes.json'], async () => {
    const norm = path.join(dir, 'normalizado.mp4');
    let plan;
    if (!quitarSil && !quitarRepes) plan = { duracion: r3(duracion(norm)), trozos: [[0, r3(duracion(norm))]], silencios: [], repes: [], umbral: null };
    else plan = planCortes(norm, palabras, { silencioMin: umbral, quitarSilencios: quitarSil, quitarRepes });
    if (plan.trozos.length === 1 && plan.trozos[0][0] === 0 && Math.abs(plan.trozos[0][1] - plan.duracion) < 0.05) fs.copyFileSync(norm, path.join(dir, 'cortado.mp4'));
    else await aplicarCortes(norm, plan.trozos, path.join(dir, 'cortado.mp4'), { carpetaTmp: dir });
    escribirJson(path.join(dir, 'cortes.json'), plan);
    const al = alinearConPausas(mapearPalabras(palabras, plan.trozos), path.join(dir, 'cortado.mp4'));
    escribirJson(path.join(dir, 'palabras-final.json'), al.palabras ?? []);
    return { antes: plan.duracion, despues: r3(duracion(path.join(dir, 'cortado.mp4'))), frases_alineadas: al.ajustadas ?? 0, trozos: plan.trozos.length, silencios: plan.silencios.length, repes: plan.repes.map((r) => ({ texto: r.texto, desde: r.desde, hasta: r.hasta })) };
  });
  for (const r of cort.repes ?? []) avisos.push(`Toma repetida quitada: «${r.texto}» (me quedé la última).`);

  // ---------- 4. recursos para las capas (D7: cliente → stock con clave → tarjeta → IA con clave y «sí») ----------
  const porDefecto = path.join(CARPETAS.misVideos, 'recursos');
  // la prueba de instalación (--prueba) no coge sola la carpeta del cliente: solo con --recursos
  const carpetaRec = op['sin-recursos'] ? null : op.recursos ? path.resolve(op.recursos) : !op.prueba && fs.existsSync(porDefecto) ? porDefecto : null;
  if (op.recursos && (!fs.existsSync(carpetaRec) || !fs.statSync(carpetaRec).isDirectory())) throw new Error(`NO_EXISTE la carpeta de recursos: ${carpetaRec}`);
  const listaCapas = op.capas ? leerJson(path.resolve(op.capas)) : null;
  const conCapasReceta = recetaConCapas(receta);
  const ganchoGrande = op['gancho-grande'] ? { texto: String(op['gancho-grande']), segundos: 1.5 } : receta?.gancho_grande?.texto ? receta.gancho_grande : null;
  const usarCapas = conCapasReceta || !!listaCapas || !!carpetaRec || !!ganchoGrande;
  const pedidas = (conCapasReceta ? receta.partes : listaCapas ?? []).filter((x) => ['recurso', 'pantalla-partida'].includes(capaDe(x.capa)));
  const busquedas = [...new Set(pedidas.map((x) => x.busqueda).filter(Boolean))];
  const promptsIa = [...new Set(pedidas.map((x) => x.ia).filter(Boolean))];
  const iaOk = !!op.ia && hayIa();
  const hRec = huella({ carpetaRec, h: huellaCarpeta(carpetaRec), busquedas, promptsIa, stock: hayStock(), iaOk, usarCapas, v: 1 });
  const rec = await paso('recursos', hRec, ['recursos.json'], async () => {
    const av = [];
    const coste = [];
    const cliente = usarCapas ? recogerRecursos(carpetaRec, { origen: 'cliente', excluir: archivos }) : [];
    const porBusqueda = {};
    const porIa = {};
    if (usarCapas && busquedas.length && hayStock()) {
      for (const b of busquedas) {
        const r = await buscarStock(b, path.join(dir, 'recursos', 'stock'), { n: 3 });
        porBusqueda[b] = r.archivos.map((a) => path.basename(a));
        av.push(...r.avisos);
      }
    }
    if (usarCapas && promptsIa.length && iaOk) {
      for (const [i, pr] of promptsIa.entries()) {
        try {
          const r = await generarVideoIa(pr, path.join(dir, 'recursos', 'ia', `ia-${String(i + 1).padStart(2, '0')}.mp4`));
          porIa[pr] = path.basename(r.archivo);
          coste.push({ servicio: `MuAPI ${r.modelo}`, clips: 1, coste: r.coste });
        } catch (e) { av.push(e.message); }
      }
    } else if (promptsIa.length && op.ia && !hayIa()) av.push('Sin clave de MuAPI: los planos de vídeo IA van con tarjetas de la marca.');
    const lista = [...cliente, ...recogerRecursos(path.join(dir, 'recursos', 'stock'), { origen: 'stock' }), ...recogerRecursos(path.join(dir, 'recursos', 'ia'), { origen: 'ia' })];
    escribirJson(path.join(dir, 'recursos.json'), { carpeta: carpetaRec, recursos: lista, porBusqueda, porIa, coste });
    return { carpeta: carpetaRec, cliente: cliente.length, stock: lista.filter((r) => r.origen === 'stock').length, ia: lista.filter((r) => r.origen === 'ia').length, avisos: av, coste };
  });
  avisos.push(...(rec.avisos ?? []));
  const recursosInfo = leerJson(path.join(dir, 'recursos.json'), { recursos: [], porBusqueda: {}, porIa: {} });

  // ---------- 5. plan (montaje.json) ----------
  const cortesPlan = leerJson(path.join(dir, 'cortes.json'));
  const palabrasFinal = leerJson(path.join(dir, 'palabras-final.json'));
  const D = r3(duracion(path.join(dir, 'cortado.mp4')));
  // estilo: el pedido, el de la receta o uno distinto de los últimos (se guarda: al retomar sale el mismo)
  const fijado = !!op.estilo || !!receta?.estilo_base;
  let estiloId = op.estilo ?? receta?.estilo_base ?? estado.estiloElegido ?? null;
  if (!estiloId) {
    const evitar = ultimosEstilos(3);
    const preferidos = (tipo.estilos ?? []).filter((e) => !evitar.includes(e));
    const n = [...pieza].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
    estiloId = preferidos.length ? preferidos[n % preferidos.length] : elegirEstilo({ evitar, semilla: pieza }).id;
  }
  estado.estiloElegido = estiloId;
  guardar();
  let estilo = aplicarReceta(elegirEstilo({ pedido: estiloId }), receta);
  if (tipoId === 'historia') estilo = { ...estilo, zoom: { ...estilo.zoom, cada: Math.max(estilo.zoom.cada, 3) } };
  const cara = parseCara(op.cara);
  const textos = op.textos ? leerJson(op.textos) : (receta?.texto_pantalla ?? []).filter((t) => t.texto && (t.t != null || t.palabra));
  const gancho = op.gancho ?? receta?.gancho?.texto_pantalla ?? null;
  const cta = op['sin-cta'] ? null : (op.cta ?? receta?.cta?.texto ?? (marca.cta || null));
  const musica = op.musica ? path.resolve(op.musica) : null;
  if (musica && !fs.existsSync(musica)) throw new Error(`NO_EXISTE la música: ${musica}`);
  const hPlan = huella({ hCort, hRec, estilo, cara, textos, gancho, cta, receta, tipoId, listaCapas, ganchoGrande, marca: { ...marca, existe: undefined }, subs: !op['sin-subtitulos'], v: 2 });
  await paso('plan', hPlan, ['montaje.json'], async () => {
    // capas: de la receta, de la lista (--capas) o repartidas solas con los recursos del cliente
    let capasPlan = null;
    if (usarCapas) {
      const cortesT = tiemposDeCorte(cortesPlan.trozos);
      let base = null;
      if (conCapasReceta) base = tramosDeReceta(receta, D, { palabras: palabrasFinal, cortes: cortesT });
      else if (listaCapas) base = tramosDeLista(listaCapas, D, palabrasFinal);
      else if (carpetaRec && recursosInfo.recursos.length) {
        const anclas = textos.map((x) => (x.t != null ? Number(x.t) : x.palabra ? tiempoDePalabra(palabrasFinal, x.palabra) : null)).filter((x) => x != null).sort((a, b) => a - b);
        base = tramosAuto({ tipo: tipoId, D, palabras: palabrasFinal, anclas });
      }
      if (base) {
        partirLargos(base.tramos);
        const asig = asignarRecursos(base.tramos, recursosInfo.recursos, { palabras: palabrasFinal, porBusqueda: recursosInfo.porBusqueda, porIa: recursosInfo.porIa });
        capasPlan = { tramos: asig.tramos, sustituidas: asig.sustituidas, mapa: base.mapa, proporcion: receta?.pantalla_partida?.proporcion ?? null };
      }
    }
    const m = planMontaje({
      pieza, duracion: D, palabras: palabrasFinal, cortes: tiemposDeCorte(cortesPlan.trozos), estilo, marca, cara,
      encuadre: { modo: prep.modo, franja: prep.recorte?.franja ?? null },
      subtitulos: tipo.subtitulos && !sinVoz && !op['sin-subtitulos'], zooms: tipo.zooms, sfx: tipo.sfx,
      gancho, cta, textos, receta, musica: musica ? { archivo: path.basename(musica) } : null,
      capas: capasPlan, ganchoGrande,
    });
    m.tipo = tipoId;
    m.origen = { trozos: cortesPlan.trozos, repes: cortesPlan.repes?.map((r) => r.texto) ?? [] };
    escribirJson(path.join(dir, 'montaje.json'), m);
    return { estilo: m.estilo.id, retencion: m.retencion, avisos: m.avisos };
  });
  const montaje = leerJson(path.join(dir, 'montaje.json'));
  avisos.push(...(montaje.avisos ?? []));
  const dRef = Number(receta?.duracion_total);
  if (dRef && (D > 1.5 * dRef || D < dRef / 1.5)) {
    avisos.push(`El original dura ${Math.round(dRef)} s y tu vídeo ${Math.round(D)} s: he escalado la estructura (gancho, desarrollo y llamada a la acción) a tu duración.`);
  }

  if (montaje.capas?.sustituidas?.length) {
    const s = montaje.capas.sustituidas;
    const n = (c) => s.filter((x) => x.capa === c).length;
    const r = n('recurso'); const pp = n('pantalla-partida');
    const partes = [
      ...(r ? [r === 1 ? 'el plano de recurso va con una tarjeta de tu marca' : `los ${r} planos de recurso van con tarjetas de tu marca`] : []),
      ...(pp ? [pp === 1 ? 'la pantalla partida va con tu cara entera' : `las ${pp} pantallas partidas van con tu cara entera`] : []),
    ];
    avisos.push(`No tengo clips ni capturas tuyas para ${s.length === 1 ? 'un momento' : `${s.length} momentos`} del formato: ${partes.join(' y ')}. Pon clips o capturas en mis-videos/recursos y lo rehago.`);
  }

  // ---------- 6. capas: recursos y pantalla partida compuestos con ffmpeg (antes de HyperFrames, E10) ----------
  const necesitaBase = (montaje.capas?.tramos ?? []).some((x) => x.capa === 'recurso' || x.capa === 'pantalla-partida');
  const hCapas = huella({ hPlan, v: 1 });
  const capasHechas = await paso('capas', hCapas, necesitaBase ? ['base-capas.mp4'] : [], async () => {
    if (!necesitaBase) { fs.rmSync(path.join(dir, 'base-capas.mp4'), { force: true }); return { base: null, segmentos: 0 }; }
    const r = await componerBase(montaje.capas.tramos, { cortado: path.join(dir, 'cortado.mp4'), salida: path.join(dir, 'base-capas.mp4'), carpetaTmp: dir, duracion: D });
    return { base: r.base ? path.basename(r.base) : null, segmentos: r.segmentos };
  });
  const videoBase = capasHechas.base ? path.join(dir, capasHechas.base) : null;

  // ---------- 7. render (HyperFrames, de uno en uno) ----------
  const hRender = huella({ hPlan, hf: REQUISITOS.hyperframes });
  await paso('render', hRender, ['render.mp4'], async () => {
    const comp = await componer(dir, montaje, { videoCortado: path.join(dir, 'cortado.mp4'), videoBase, marca });
    const l = lint(comp);
    if (!l.ok) throw new Error(`LINT_FALLA: ${l.errores.join(' · ') || l.crudo}`);
    const r = await renderizar(comp, path.join(dir, 'render.mp4'));
    return { segundos_render: r.segundos, avisos_lint: l.avisos.length };
  });

  // ---------- 8. audio ----------
  const hAudio = huella({ hCort, sfx: montaje.sfx, musica: musica ? huellaArchivo(musica) : null });
  const audio = await paso('audio', hAudio, ['audio.wav'], async () => mezclarAudio(path.join(dir, 'cortado.mp4'), montaje, path.join(dir, 'audio.wav'), { musica }));
  if (!musica) avisos.push('Va sin música: ponle una canción de Instagram o TikTok al publicar (por licencia y porque da más alcance).');

  // ---------- 9. final ----------
  const hFinal = huella({ hRender, hAudio });
  await paso('final', hFinal, ['video.mp4'], async () => { await finalizar(path.join(dir, 'render.mp4'), path.join(dir, 'audio.wav'), path.join(dir, 'video.mp4'), D); });

  // ---------- 10. QA (Q1): si falla, no se entrega ----------
  const hQa = huella({ hFinal, v: 2 });
  const qa = await paso('qa', hQa, ['qa.json'], async () => {
    const r = ejecutarQa(path.join(dir, 'video.mp4'), { montaje, carpeta: dir, voz: path.join(dir, 'cortado.mp4') });
    escribirJson(path.join(dir, 'qa.json'), r);
    return { resultado: r.resultado, fallos: r.checks.filter((c) => !c.ok).map((c) => `${c.nombre}: ${c.detalle}`) };
  });
  if (qa.resultado !== 'PASS') {
    delete estado.pasos.qa; // la próxima vez se vuelve a pasar
    guardar();
    const e = new Error(`QA_FALLA: no se entrega.\n  - ${qa.fallos.join('\n  - ')}\nArregla lo que falla y vuelve a lanzar la misma orden (sigue donde iba).`);
    e.qa = qa;
    throw e;
  }

  if (op.prueba) {
    return { pieza, dir, destino: null, qa: 'PASS', estilo: montaje.estilo.id, duracion: D, video: path.join(dir, 'video.mp4'), avisos: [...new Set(avisos)], contactos: path.join(dir, 'contactos.jpg') };
  }

  // ---------- 11. portada ----------
  const titular = op.titular ?? gancho ?? (primeraFrase(palabrasFinal) || marca.nombre || '');
  const hPortada = huella({ hCort, titular, cara: montaje.cara, marca: { ...marca, existe: undefined } });
  await paso('portada', hPortada, ['portada.jpg'], async () => portada({ video: path.join(dir, 'cortado.mp4'), salida: path.join(dir, 'portada.jpg'), titular: titular || ' ', en: op['portada-en'] ?? null, montaje, marca }));

  // ---------- 12. entrega en listos/ ----------
  const destino = path.join(CARPETAS.listos, `${fechaHoy()}-${pieza}`);
  const hEntrega = huella({ hFinal, hPortada, destino });
  await paso('entrega', hEntrega, [], async () => {
    fs.mkdirSync(destino, { recursive: true });
    fs.copyFileSync(path.join(dir, 'video.mp4'), path.join(destino, 'video.mp4'));
    fs.copyFileSync(path.join(dir, 'portada.jpg'), path.join(destino, 'portada.jpg'));
    const txt = path.join(destino, 'texto-para-publicar.txt');
    if (!fs.existsSync(txt)) {
      fs.writeFileSync(txt, [
        `[PIE: escríbelo en tono ${marca.tono}. Una primera frase que enganche, dos o tres frases de valor y la llamada a la acción.]`,
        '',
        cta ? `Llamada a la acción: ${cta.replace(/\*/g, '')}` : '[Llamada a la acción]',
        '',
        '[5-8 hashtags del tema: #... #... #...]',
        '',
        '--- Lo que dice el vídeo (para inspirarte; bórralo al terminar) ---',
        palabrasFinal.map((p) => p.word).join(' '),
        '',
      ].join('\n'));
    }
    const qaJson = leerJson(path.join(dir, 'qa.json'));
    const recibo = {
      pieza, fecha: new Date().toISOString(), tipo: `${tipoId} (${tipo.nombre})`, estilo: montaje.estilo.id,
      entradas: archivos.map((a) => path.basename(a)),
      que_se_hizo: [
        prep.hdr ? `HDR → SDR (${prep.color})` : 'color SDR (sin cambios)',
        `encuadre 9:16: ${prep.modo}${prep.recorte?.x != null ? ` (centro x ${prep.recorte.x})` : ''}`,
        `transcripción: ${trans.motor} (${trans.palabras} palabras)`,
        `cortes: ${cort.silencios} silencio(s), ${cort.repes?.length ?? 0} toma(s) repetida(s) (${cort.antes} s → ${cort.despues} s)`,
        montaje.subtitulos.activos ? `subtítulos palabra a palabra (${montaje.subtitulos.animacion}, ${montaje.subtitulos.golpes.length} golpes)` : 'sin subtítulos',
        `${montaje.zooms.length} zooms, ${montaje.transiciones.length} transiciones, ${montaje.rotulos.length} rótulos, ${montaje.sfx.length} efectos de sonido`,
        ...(montaje.capas ? [`capas: ${['recurso', 'pantalla-partida', 'tarjeta'].map((c) => `${c} ${montaje.capas.cuenta[c]} s`).join(', ')}${montaje.rotulos.some((r) => r.tipo === 'gancho-grande') ? ', gancho grande' : ''} · recursos: ${rec.cliente ?? 0} tuyos, ${rec.stock ?? 0} de stock, ${rec.ia ?? 0} de IA`] : []),
        `voz: ${audio.limpieza}; sonido a −14 LUFS`,
        musica ? `música del cliente con ducking (${path.basename(musica)})` : 'sin música (aviso de ponerla al publicar)',
        'portada 9:16 con titular',
      ],
      herramientas: { ffmpeg: versionFfmpeg(), hyperframes: REQUISITOS.hyperframes, node: process.version, transcripcion: trans.motor },
      coste: (trans.pago || rec.coste?.length) ? { hubo_pago: true, servicios: [
        ...(trans.pago ? [{ servicio: trans.pago.servicio, segundos_de_audio: trans.pago.segundos, nota: 'se descuenta de tu plan de ElevenLabs' }] : []),
        ...(rec.coste ?? []).map((c) => ({ ...c, nota: 'se descuenta de tus créditos de MuAPI' })),
      ] } : { hubo_pago: false, eur: 0 },
      retencion: montaje.retencion,
      qa: { resultado: qaJson.resultado, checks: qaJson.checks.map((c) => ({ n: c.n, nombre: c.nombre, ok: c.ok, cifra: c.cifra })) },
      tiempos_segundos: Object.fromEntries(PASOS.map((p) => [p, estado.pasos[p]?.segundos ?? null]).filter(([, v]) => v != null)),
      avisos: [...new Set(avisos)],
    };
    escribirJson(path.join(destino, 'recibo.json'), recibo);
    registrarEstilo({ estilo: montaje.estilo.id, pieza, fijado });
    return { destino };
  });
  return { pieza, dir, destino, qa: 'PASS', estilo: montaje.estilo.id, duracion: D, avisos: [...new Set(avisos)], contactos: path.join(dir, 'contactos.jpg') };
}

// ---------- línea de órdenes ----------
const CON_VALOR = ['tipo', 'x', 'modo', 'cara', 'estilo', 'receta', 'gancho', 'cta', 'textos', 'titular', 'musica', 'nombre', 'idioma', 'motor', 'desde', 'hasta', 'umbral', 'rehacer', 'portada-en', 'recursos', 'capas', 'gancho-grande'];
if (process.argv[1] && /montar\.mjs$/.test(process.argv[1])) {
  const { opciones, sueltos } = argumentos(process.argv.slice(2), CON_VALOR);
  if (!sueltos[0] || opciones.ayuda || opciones.help) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split(/\r?\n/).filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
    console.log(`\nEstilos: ${ESTILOS.map((e) => e.id).join(', ')}`);
    process.exit(sueltos[0] || opciones.ayuda || opciones.help ? 0 : 2);
  }
  try {
    const r = await montar(sueltos[0], opciones);
    if (opciones.json) console.log(JSON.stringify(r, null, 2));
    else if (r.parado) {
      console.log(`\nPreparado y transcrito. Mira ${r.mirar} (rejilla cada 10 %) y vuelve a lanzar con --cara x0,y0,x1,y1.`);
      for (const a of r.avisos) console.log(`  aviso: ${a}`);
    } else {
      console.log(r.destino ? `\nLISTO → ${r.destino}` : `\nPRUEBA OK (QA PASS) → ${r.video}`);
      console.log(`  estilo ${r.estilo} · ${r.duracion} s · QA ${r.qa} · hoja de contactos: ${r.contactos}`);
      for (const a of r.avisos) console.log(`  aviso: ${a}`);
    }
  } catch (e) {
    console.error(`\n${e.message}`);
    process.exitCode = 1;
  }
}
