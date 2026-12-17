# Playbook · Motivacional o solo texto

**Esencia:** una frase o idea que golpea sola. Pocas palabras en pantalla, grandes, con ritmo; la imagen acompaña.

**Cuándo:** el vídeo no tiene voz (solo imagen o música) o el encargo es «ponle una frase motivadora».

**Orden:**
```
node herramientas/montaje/montar.mjs "<vídeo>" --tipo motivacional --gancho "Nadie lo va a hacer *por ti*" --textos textos.json
```
`textos.json`: 2-5 frases cortas con `t` (segundo en el que entran) y `dur`.

**Qué cambia:** no se quitan silencios ni repeticiones (no hay voz que cortar); si no hay voz, no hay subtítulos. Los zooms marcan el ritmo y en los primeros 5 s hay un cambio cada ≤ 1,5 s igualmente.

**Música:** sin cama por defecto. Avisa de ponerle una canción de la red social al publicar. Si el cliente da su música: `--musica <archivo>`.

**Reglas:** una idea por pantalla · el texto nunca se pisa consigo mismo · la QA comprueba que no salga «solo letras sobre algo quieto» (slideshow-risk).
