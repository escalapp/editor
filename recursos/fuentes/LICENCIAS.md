# Licencias de los tipos de letra

Los cinco tipos de letra incluidos son de **Google Fonts** y tienen licencia **SIL Open Font License 1.1 (OFL)**: se pueden usar, incrustar en vídeos e imágenes y redistribuir, también con fines comerciales. Cada carpeta lleva su `OFL.txt` con el aviso de copyright de sus autores.

Descargados de https://github.com/google/fonts (commit `214da10a99e5a6d390cb7465c4bd217f4d3f41ce`, 16-dic-2026). Solo se cambió el nombre de los archivos variables (sin corchetes) para que funcionen bien en rutas y en CSS.

| Carpeta | Archivo | Pesos | Origen en google/fonts |
|---|---|---|---|
| `montserrat/` | `Montserrat-Variable.ttf` | 100-900 (variable) | `ofl/montserrat/Montserrat[wght].ttf` |
| `inter/` | `Inter-Variable.ttf` | 100-900 (variable) | `ofl/inter/Inter[opsz,wght].ttf` |
| `anton/` | `Anton-Regular.ttf` | 400 (letra condensada y gruesa) | `ofl/anton/Anton-Regular.ttf` |
| `bebas-neue/` | `BebasNeue-Regular.ttf` | 400 (solo mayúsculas) | `ofl/bebasneue/BebasNeue-Regular.ttf` |
| `poppins/` | `Poppins-Medium.ttf`, `-Bold`, `-ExtraBold`, `-Black` | 500, 700, 800, 900 | `ofl/poppins/` |

Para añadir otra letra: que sea OFL (o Apache-2.0), con su `OFL.txt` en su carpeta, y apuntarla aquí y en `plantillas/fuentes.mjs`.
