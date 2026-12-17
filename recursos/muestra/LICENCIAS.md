# Licencias de las muestras de prueba

Dos vídeos cortos para probar el editor sin usar la cara ni la voz de nadie identificable:

| Archivo | Dura | Qué es |
|---|---|---|
| `muestra.mp4` | 8 s | Fondo generado + una estrofa leída en español. Lleva silencios al principio y entre frases para probar los cortes. |
| `muestra-repetida.mp4` | 12 s | Lo mismo, pero la primera frase se dice dos veces (toma repetida). Al montarla, la frase tiene que salir **una sola vez** (requisito E3). |

## La voz: dominio público

- **Obra:** «A tan alta va la luna», del *Romancero Viejo* (anónimo, Edad Media). Texto en dominio público.
- **Grabación:** LibriVox, *El Romancero Viejo*, capítulo 005, leída por una persona voluntaria de LibriVox. Las grabaciones de LibriVox se publican en dominio público; esta en concreto lleva la dedicación **CC0 1.0**.
  - Página: https://archive.org/details/romanceroviejo_1301_librivox
  - Archivo usado: https://archive.org/download/romanceroviejo_1301_librivox/romanceroviejo_005_anonimo_64kb.mp3
  - Licencia: http://creativecommons.org/publicdomain/zero/1.0/
- **Trozo usado:** del segundo 10,75 al 17,75 («A tan alta va la luna, como el sol a mediodía, cuando el buen conde Alemán con esa dama dormía»). En la variante repetida se antepone el trozo 10,75-14,30.

## La imagen: generada

El fondo es un degradado en movimiento generado con el filtro `gradients` de ffmpeg (sin fotos ni vídeos de nadie). Cómo se hizo:

```
ffmpeg -f lavfi -i "gradients=s=1080x1920:r=30:c0=0x1d2b3a:c1=0x3f6e8c:c2=0x9a6b4f:nb_colors=3:speed=0.03:type=radial" \
       -i voz.wav -t <duración> -c:v libx264 -crf 26 -pix_fmt yuv420p -profile:v main \
       -c:a aac -b:a 128k -movflags +faststart muestra.mp4
```
