# Playbook · Top o lista

**Esencia:** «3 errores», «5 cosas que…». Ritmo rápido y escaneable: cada punto se ve en pantalla cuando se dice.

**Cuándo:** el encargo o la transcripción tienen puntos numerados («uno», «primero», «el número dos»…).

**Orden:**
```
node herramientas/montaje/montar.mjs "<vídeo>" --tipo lista --cara x0,y0,x1,y1 --gancho "*3* errores que…" --textos textos.json
```
`textos.json` (lo escribe Claude leyendo `trabajo/<pieza>/transcripcion.txt` tras `--solo-preparar`):
```json
[
  { "texto": "1 · *Dormir poco*", "palabra": "primero", "dur": 2.2 },
  { "texto": "2 · *Saltarte comidas*", "palabra": "segundo", "dur": 2.2 },
  { "texto": "3 · *Entrenar sin plan*", "palabra": "tercero", "dur": 2.2 }
]
```
`palabra` = la palabra que marca el punto (aparece cuando se dice). Si no hay una clara, usa `t` en segundos del vídeo ya cortado (`trabajo/<pieza>/palabras-final.json`).

**Reglas:** un punto = un rótulo corto (2-4 palabras); el número siempre visible; suena un «tick» en cada punto. Estilos que mejor van: barra, golpe, caja, una palabra, contorno.

**Revisar:** que cada rótulo cae en su punto (mira `contactos.jpg` y `montaje.json` → `rotulos`).
