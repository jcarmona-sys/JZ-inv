# JZ-inv — Zeret & Javier

Invitación de boda estática y mobile-first, construida con HTML semántico, CSS modular y JavaScript nativo. No necesita backend, dependencias de navegador ni proceso de compilación. Los artes aprobados se conservan intactos en `assets/`; `assets/optimized/` contiene los paneles recuperados del PDF y sus copias para web.

## Ejecutar localmente

Desde la raíz del proyecto:

```bash
python -m http.server 8000 --bind 127.0.0.1
```

Abre `http://127.0.0.1:8000/`. Las páginas como módulos ES y el registro de ejemplo requieren HTTP; abrir `index.html` como `file://` no es una prueba válida del comportamiento de JavaScript.

La página general no muestra un pase. Para probar el único pase sintético:

```text
http://127.0.0.1:8000/?i=xW7HbMTJRznVVdK6q5xUWM-CZ5dURXST
```

El QR de demostración apunta a la URL prevista de GitHub Pages y funcionará como enlace después de una publicación autorizada. El pase y el folio `DEMO-001` están marcados como prueba y no autorizan el ingreso.

## Experiencia y accesibilidad

- Apertura con cortinas vino, sello Z & J, acción de abrir y opción para saltar la secuencia.
- Frente y reverso originales en tarjeta 3D 2:3, con control accesible por teclado y toque.
- Línea del tiempo con las cinco fechas proporcionadas, revelado progresivo, profundidad suave y ornamentos discretos.
- Cuenta regresiva al 28 de diciembre de 2026 a las 2:00 p. m. en `America/Mexico_City`; al llegar la fecha muestra una despedida apropiada.
- Datos del lugar, enlace oficial de Maps, QR legible y calendario ICS descargable e imprimible.
- Pase de prueba imprimible, oculto por omisión y visible solo al resolver el ID de demostración.
- Se respeta `prefers-reduced-motion`, se puede abrir o saltar la introducción con teclado y se ofrecen textos alternativos para los recursos gráficos.
- No hay música automática ni galería ficticia. `assets/photos/` documenta dónde añadir fotos reales autorizadas; hasta recibirlas, la sección no se muestra.
- No se cargan fuentes ni librerías externas. El lettering de la pareja se mantiene como parte del arte original; la interfaz usa tipografías serif disponibles en el sistema.

## Recursos gráficos inspeccionados

Los PDF permanecen sin cambios en `assets/`:

- `Invitaciones_8_8x13_2_carta.pdf` tiene dos PNG incrustados de 724 × 1086 px. Se extrajeron directamente a `assets/optimized/source-png/tarjeta-frente.png` y `tarjeta-reverso.png`; no se rasterizó la página ni se recomprimieron esas copias.
- `Pases_4x6_carta_20_por_hoja.pdf` contiene el arte del pase en PNG de 1024 × 1536 px, extraído como `assets/optimized/source-png/pase-impreso.png`.
- Las copias WebP de calidad 94 empleadas por el sitio pesan aproximadamente 160 KB (frente), 126 KB (reverso), 188 KB (pase) y 64 KB (ilustración); conservan las dimensiones de origen. La versión PNG lossless extraída queda disponible localmente como referencia.
- Los PDF contienen imágenes aplanadas; no hay capas de siluetas, anillos, flores, fondos o tipografía que se puedan animar por separado. Se conservan las siluetas sin reconstrucción y se anima la tarjeta completa y su entorno.
- `assets/mapa.png` es un QR de 410 × 410 px. Se decodificó a `https://maps.app.goo.gl/6LgXZxjmRDWWbkSc6?g_st=aw`.
- Existen 80 PNG de QR en `assets/pase-001.png` a `assets/pase-080.png`; sus contenidos son folios secuenciales, no identificadores aleatorios ni controles de acceso. Se preservan localmente pero no se usan en la página ni se copian al sitio publicado.
- `INVITACIÓN.jpeg`, `PASE.jpeg`, `original.png`, `flores.png` e `ilustracion.png` permanecen intactos. Los archivos de origen y los QR secuenciales están excluidos de Git por `.gitignore`; el paquete de Pages solo contiene los recursos necesarios para la experiencia.

Para volver a inspeccionar y preparar derivados (requiere Python con PyMuPDF, Pillow y OpenCV), ejecuta:

```bash
python tools/inspect_assets.py
python tools/prepare_assets.py
```

Para generar una sola nueva credencial sintética (requiere el paquete Python `qrcode`):

```bash
python tools/generate_demo_pass.py --base-url https://jcarmona-sys.github.io/JZ-inv/
```

Este script reemplaza el único registro de prueba y su QR. No genera invitados reales ni crea una lista de pases.
Al regenerarlo, copia el nuevo ID de `data/guests.example.json` en la URL local de prueba que uses.

## Datos del evento

Edita `data/event.json` para actualizar nombres, fecha, hora, sede, dirección, Maps y frase. Después regenera el calendario y el paquete:

```bash
python tools/create_calendar.py
python tools/package_site.py
python tools/check_static.py
```

El calendario convierte el inicio desde el offset de `startsAt` a UTC. No añade hora de término ni duración porque no se proporcionaron. La línea del tiempo está en `index.html`; sus fechas son las propuestas en el brief y se pueden editar allí.

## Pases: límites y alternativas

La lista real de invitados todavía no existe en este proyecto. `data/guests.example.json` contiene solo una persona sintética para revisar el flujo. El archivo del ejemplo es público y la página cliente no es un sistema de autorización real; no añadas nombres ni cantidades reales a él.

**A. Enlaces estáticos y validación manual:** preparar un enlace por invitado desde una tabla privada y validar el folio manualmente en la entrada. Es una opción simple, pero GitHub Pages expone el código y los IDs distribuidos pueden reenviarse o reutilizarse. No impide duplicados.

**B. Validación privada con un servicio externo:** una función o API valida un ID aleatorio, administra el estado de uso y limita la respuesta a los datos de ese pase. Requiere proveedor, controles y costos/operación; no se creó ni contrató un servicio. Además, QR e identificadores en sí no sustituyen la verificación en puerta.

GitHub Pages aloja contenido público y estático. No se incluye una lista real en JSON ni se presenta el pase de ejemplo como acceso válido. `.gitignore` excluye rutas destinadas a registros reales.

## Preparación y despliegue a GitHub Pages

El sitio fuente vive en la raíz. `docs/` es un paquete copiado sin compilación, listo para GitHub Pages desde una rama; el empaquetador incluye únicamente HTML, CSS, JS, el evento y los artes optimizados necesarios. **No copia los PDF fuente, la invitación JPEG, ni los 80 QR secuenciales.**

```bash
python tools/package_site.py
python tools/check_static.py
```

En el repositorio `JZ-inv`, elige **Settings → Pages → Build and deployment → Source: GitHub Actions**. El workflow prepara y valida `docs/` antes de publicar. Repite el empaquetado después de modificar archivos fuente. El nombre del usuario/repo para el QR de prueba se cambia con `--base-url` si el destino aprobado es distinto.

El workflow de GitHub Actions está preparado para validar y publicar el paquete estático de `docs/` desde `main`. Activa GitHub Pages con Source **GitHub Actions** en Settings → Pages para iniciar la publicación. Destino: <https://jcarmona-sys.github.io/JZ-inv/>.

## Validación y pendientes visuales

Comandos de validación estática:

```bash
python tools/check_static.py
node --check js/app.js
node --check js/animations.js
node --check js/countdown.js
node --check js/invitations.js
```

Para revisión manual en navegador, usa el servidor HTTP local indicado arriba. Comprueba cortinas, saltar intro, tarjeta y control de reverso, movimiento reducido, navegación por teclado, cuenta regresiva, Maps, QR, archivo ICS, estado general sin ID, el pase sintético, ID inválido e impresión.

Con el servidor en marcha, verifica recursos y ruta de prueba por HTTP con:

```bash
python tools/smoke_http.py
```

Para comprobar la carpeta ya empaquetada, sirve `docs/` en otro puerto y pasa su URL a `--base-url`.

La inspección visual de los PDF/JPEG sí se realizó. Las comprobaciones estáticas y HTTP locales se completaron. La revisión visual completa en distintos dispositivos/navegadores y las capturas de evidencia quedan como validación manual pendiente; no se declaran como realizadas.
