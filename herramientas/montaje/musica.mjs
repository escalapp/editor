// musica.mjs — cama musical con «ducking» (baja sola cuando se habla), SOLO si el cliente da un archivo suyo (E7).
// Por defecto no hay música: se avisa de ponerla al publicar en Instagram/TikTok (licencia y alcance).
// Filtro: la música a `nivelDb` y en bucle; la voz hace de cadena lateral del compresor que la aplasta.
export function filtroMusica(indice, etiquetaVoz, { nivelDb = -17, ratio = 6, release = 250 } = {}) {
  return {
    filtros: [
      `[${indice}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${nivelDb}dB,aloop=loop=-1:size=2147483647[mus]`,
      `${etiquetaVoz}asplit=2[vozA][vozSc]`,
      `[mus][vozSc]sidechaincompress=threshold=0.04:ratio=${ratio}:attack=15:release=${release}[musDuck]`,
    ],
    voz: '[vozA]',
    musica: '[musDuck]',
  };
}
