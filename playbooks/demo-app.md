# Playbook · Demo de app

**Esencia:** enseñar una app o una web en movimiento: grabación de pantalla, subtítulos y zooms suaves hacia lo que importa.

**Cuándo:** grabaciones de pantalla del móvil o del ordenador.

**Orden:**
```
node herramientas/montaje/montar.mjs "<grabación>" --tipo demo-app --gancho "Así se hace en *30 s*"
```
- Grabación **vertical** del móvil: se recorta a 9:16 sin perder nada.
- Grabación **horizontal** del ordenador: por defecto va entera sobre fondo desenfocado (`--modo fondo`), para que no se corte la pantalla. Si solo importa una zona, `--x` centra el recorte en ella.

**Lo que decide Claude:** el gancho (el resultado que se consigue) y un texto por paso con `--textos` («1 · Abre…», «2 · Pulsa…»).

**Reglas:** el texto no tapa lo que se está pulsando: en `--cara` pon la caja de la zona importante de la pantalla (así los textos la evitan) · voz limpia · QA en PASS.
