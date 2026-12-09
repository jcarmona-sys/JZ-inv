# JZ-inv — Corrección del pase y QR personal

**Fecha:** 9 de diciembre de 2026
**Repositorio:** `jcarmona-sys/JZ-inv`

## Causa raíz

Los registros de Supabase mostraban `POST 200`: el lookup del pase sí encontraba una invitación activa. Después, la página intentaba llamar `window.qrcode` antes de cargar la biblioteca local. La invitación no incluía un `<script>` para esa biblioteca y la carga diferida solo ocurría al guardar el pase como PNG. El error de JavaScript sucedía después de la respuesta exitosa y el manejador lo presentaba como un problema de conexión.

## Cambios

- `js/qr.js` centraliza el dominio definitivo, la normalización de enlaces y la generación local en SVG/PNG con `qrcode-generator` empaquetado en el repositorio.
- Los QR se generan con SVG cuadrado, fondo blanco, módulos negros y quiet zone de cuatro módulos. PNG se rasteriza a 1200 × 1200.
- Invitación digital carga la biblioteca antes de pintar el pase, presenta el mismo enlace persistente y ofrece ampliar el QR en un diálogo accesible por teclado.
- El panel permite abrir/copiar el enlace, mostrar QR, descargar SVG/PNG y preparar etiquetas para seleccionados o para todos los pases activos.
- El tamaño inicial de etiqueta es QR de 25 mm dentro de una guía de corte de 30 mm; se puede elegir 18, 22, 25 o 30 mm. El nombre queda opcional y desactivado por defecto.
- Asignar mesa sigue siendo opcional. Los pases sin mesa muestran «Tu mesa será asignada próximamente»; ninguna acción gráfica escribe en Supabase.

## Validaciones

- Syntax check de los módulos JavaScript y checks estáticos: aprobados.
- Empaquetado `docs/` y smoke HTTP local, incluyendo `js/qr.js`: aprobados.
- Pase sintético DEMO-001: tarjeta visible, QR SVG cuadrado cargado desde la biblioteca local y URL de producción canónica.
- PNG del pase sintético: 1200 × 1600; OpenCV decodificó su QR y coincidió con el enlace canónico de Pages con token sintético.
- Token sintético inválido: respuesta 404 y sin tarjeta ni QR personal.
- Anchos móviles 320, 360, 390 y 430 px: sin desbordamiento horizontal.
- Ampliación de QR y cierre con Escape: aprobados; el foco volvió al botón de apertura.
- Smoke remoto de seguridad: funciones administrativas requieren sesión; token sintético inexistente retorna 404. No se hicieron escrituras de prueba en datos reales.
- El QR físico de ubicación continúa decodificando a la URL oficial de Google Maps.

## Pendiente de validación manual

Por seguridad, no se usaron credenciales ni tokens reales en pruebas automatizadas. Desde el panel publicado, confirmar después de iniciar sesión: descarga individual SVG/PNG, impresión de etiquetas físicas, y una asignación/cambio de mesa con un invitado seleccionado. Para la lectura física, imprimir una etiqueta de prueba y escanearla con el escáner autenticado; el acceso público solo consulta la invitación y no registra asistencia.

## Datos y seguridad

No se reinició Supabase ni se modificaron invitados, folios, tokens, mesas, capacidades o asistencias. Los QR se calculan localmente y no se envían a un servicio externo. La URL solo contiene el token persistente; no incluye nombre, folio ni mesa. El token de demostración es sintético y no autoriza el ingreso.
