# Playbook · Varios clips

**Esencia:** el vídeo sale de varios clips del cliente (gancho, cuerpo, llamada a la acción, recursos). Se unen en orden y a partir de ahí es un montaje normal.

**Cuándo:** el cliente pasa una carpeta o varios archivos.

**Orden:**
```
node herramientas/montaje/montar.mjs "<carpeta>" --tipo varios-clips --cara x0,y0,x1,y1 --gancho "…"
```
Los clips se ordenan **por nombre y, si empatan, por fecha**, y se dice en una línea. Si el orden bueno es otro, renómbralos con un número delante **en una copia** (nunca toques los originales) o pásale una carpeta con copias ordenadas.

**Qué hace:** cada clip pasa a 1080×1920, 30 fps, SDR (los de iPhone HDR también) y luego se unen. Si uno es horizontal, decide su encuadre igual que en un clip suelto (`--x` o `--modo fondo` afectan a todos).

**Reglas:** mismos cortes, subtítulos y QA que «hablando» · si algún clip no tiene voz, simplemente no lleva subtítulos en ese trozo.
