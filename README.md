# Escalapp Editor

**Tu editor de vídeo para redes, dentro de Claude.**

Le pasas a Claude un reel que te gusta y tus vídeos, y te monta uno con ese formato y con tu marca. También corta los silencios y las tomas repetidas, pone subtítulos palabra a palabra, zooms y sonidos, y te deja el vídeo listo para publicar, con su portada y su texto.

---

## Qué necesitas

- Una cuenta de **Claude Pro** o superior (con el plan gratis no funciona).
- La **app de Claude para el ordenador** (Windows 10/11 o Mac con macOS 13 o más nuevo): https://claude.ai/download
- Unos **5 GB libres** en el disco.

No hace falta saber nada de tecnología ni pagar nada más: el editor funciona gratis. Si un día quieres más calidad, puedes añadir extras de pago (te lo explica Claude).

## Cómo se instala (una sola vez)

1. Abre la app de Claude en tu ordenador y entra en **Code**.
2. Elige una carpeta de tu ordenador (por ejemplo, **Documentos**).
3. Copia el texto del recuadro gris de abajo, pégalo y pulsa Enviar.
4. Claude lo hace todo él, en esa misma conversación. Tarda unos 15-30 minutos, casi todo esperando descargas. Si te pide permiso para hacer algo en tu ordenador, pulsa **Permitir**.

```
Quiero instalar el editor de vídeo de Escalapp para que a partir de ahora me edites mis vídeos para redes. No sé nada de tecnología: hazlo tú todo, de principio a fin, en esta misma conversación. Frases cortas y sin palabras técnicas. Nunca me pidas que escriba comandos, que instale plugins ni que pegue claves aquí. Si ya tengo Escalapp conectado, no lo toques.

1. Si no puedes lanzar órdenes en mi ordenador, dime que abra la app de Claude → Code → elija una carpeta y pegue este texto allí, y para.
2. Si dentro de mi carpeta de usuario no está EscalappEditor/.editor/INSTALAR.md, baja el editor de github.com/escalapp/editor a EscalappEditor/.editor. No hace falta git: curl y tar ya vienen en Windows y en Mac.
   - Bash (Mac, o Windows con Git Bash):
     mkdir -p ~/EscalappEditor/.editor && cd ~/EscalappEditor/.editor && curl -fsSL https://codeload.github.com/escalapp/editor/tar.gz/refs/heads/main | tar -xz --strip-components 1
   - PowerShell (Windows):
     $d = "$HOME\EscalappEditor\.editor"; New-Item -ItemType Directory -Force $d | Out-Null; curl.exe -fsSL -o "$env:TEMP\escalapp-editor.tgz" https://codeload.github.com/escalapp/editor/tar.gz/refs/heads/main; tar -xzf "$env:TEMP\escalapp-editor.tgz" -C $d --strip-components 1
3. Lee EscalappEditor/.editor/INSTALAR.md y síguelo hasta el final.
```

Si se corta a medias, vuelve a pegar el mismo texto: sigue donde lo dejaste. Si ya tienes Escalapp conectado, se queda como está: el editor va aparte.

Las mejoras del editor te llegan solas: no hay que volver a instalar nada.

## Cómo se usa

Tus vídeos van en la carpeta **EscalappEditor/mis-videos** y los terminados salen en **EscalappEditor/listos**. Luego le hablas a Claude con tus palabras. Por ejemplo:

- «Hazme uno como este: [enlace de un reel] con los vídeos de mis-videos»
- «Edítame el vídeo que he puesto en mis-videos, es un top 3»
- «Más rápido al principio y quita el zoom del segundo 5»
- «Cambia mi color principal a verde»

Más ejemplos y cómo pasar los vídeos del móvil al ordenador, en la [guía](docs/GUIA.md).

## Tus vídeos son tuyos

- El editor no manda nada a Escalapp ni a nadie.
- Sin extras de pago, tus vídeos no salen de tu ordenador.
- Si activas un extra (por ejemplo ElevenLabs), solo va a ese servicio lo que necesita, y Claude te lo dice antes.

## Licencia

[PolyForm Shield 1.0.0](LICENSE): puedes usarlo y adaptarlo para tu negocio, pero no venderlo ni usarlo para competir con Escalapp. Herramientas de terceros: [TERCEROS.md](TERCEROS.md).
