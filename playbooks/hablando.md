# Playbook · Hablando a cámara

**Esencia:** una persona cuenta algo mirando a cámara. El valor está en el mensaje: quitar el aire muerto, subtitular palabra a palabra y dar ritmo sin tapar la cara.

**Cuándo:** un solo clip (o pocos) de alguien hablando, sin lista clara ni historia larga. Es el tipo por defecto.

**Orden:**
```
node herramientas/montaje/montar.mjs "<vídeo>" --tipo hablando --cara x0,y0,x1,y1 --gancho "Texto con *clave*"
```

**Lo que decide Claude:**
- **Cara:** mira `trabajo/<pieza>/mirar/encuadre.jpg` (rejilla cada 10 %) y pasa `--cara` con la caja de la frente a la barbilla. Si dudas, primero `--solo-preparar`.
- **Gancho:** de la primera frase, 3-6 palabras que prometan algo; una palabra entre `*asteriscos*` (color de acento). Nunca un resumen plano.
- **Llamada a la acción:** la de `marca.json`; si el vídeo pide otra, `--cta`.
- **Estilo:** deja que el anti-clon elija salvo que el cliente pida uno (`--estilo`).

**Reglas:** silencios de más de 0,35 s fuera · tomas repetidas fuera (se queda la última) · subtítulos sin tapar la cara · primer cambio ≤ 0,5 s · QA en PASS antes de entregar.

**Revisar antes de entregar:** lee `trabajo/<pieza>/cortes.json` → `repes`: si un «repetido» era una frase que se dice dos veces a propósito, vuelve con `--sin-repes`. Mira `contactos.jpg`.
