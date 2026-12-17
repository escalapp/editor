# Playbook · Historia

**Esencia:** una historia personal o un antes/después. Ritmo más respirado: se dejan algunas pausas para que las frases peguen.

**Cuándo:** el vídeo cuenta algo que pasó («la semana pasada…», «hace un año…»), con tono íntimo.

**Orden:**
```
node herramientas/montaje/montar.mjs "<vídeo o carpeta>" --tipo historia --cara x0,y0,x1,y1 --gancho "Lo que nadie me *dijo*"
```

**Lo que cambia respecto a «hablando»:** solo se quitan silencios de más de 0,5 s (respira), los zooms van más espaciados (cada 3 s o más) y los estilos son tranquilos (suave, subrayado, karaoke, caja).

**Lo que decide Claude:** el gancho (la tensión de la historia, sin destriparla) y, si hay un giro, un texto en pantalla en ese momento (`--textos`).

**Reglas:** cara siempre libre · la QA manda · si hay clips de apoyo del cliente, van como «varios clips».
