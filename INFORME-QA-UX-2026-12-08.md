# JZ-inv — Informe de auditoría UX/UI y QA

**Fecha:** 8 de diciembre de 2026
**Estado:** refinamiento local preparado para revisión; no publicado.

## Resumen

Se mantuvieron las artes originales de invitación y se corrigieron detalles de proporción, contraste, foco, zoom y presentación responsive. La versión desplegada en GitHub Pages continúa desactualizada y no debe considerarse lista para distribuir pases hasta publicar el build aprobado y probar un pase real autorizado.

## Diagnóstico y correcciones

| Hallazgo | Evidencia y causa | Corrección local |
|---|---|---|
| Pase público informa que la base privada no está conectada | La versión pública observada no contenía la configuración Supabase del build actual y no llamaba la función de consulta. El mismo enlace sintético inválido en local sí alcanzó la función y mostró el estado inválido esperado. No se usó ningún token de invitado real. | El artefacto local se empaqueta desde los archivos raíz y ya incluye la configuración pública existente. La URL y la publishable key son públicas; no se agregó una clave service-role. Queda pendiente publicar tras aprobación y confirmar un pase real. |
| Marco dorado alrededor del nombre | Al abrir, el foco se mueve programáticamente a `#hero-title` para dar contexto accesible. Chromium lo trata como `:focus-visible`. | Se quitó el contorno solo al encabezado no interactivo. El foco visible de enlaces y botones sigue activo: comprobado con Tab. |
| Proporción de imágenes y QR | El recurso narrativo es cuadrado; el QR de ubicación original es 410 × 410 px. Reglas previas producían tamaños inconsistentes. | Ilustración de historia y tarjeta usan `object-fit: contain`; el QR mantiene aspecto 1:1 y margen blanco. |
| Modo oscuro | El navegador integrado bajo `prefers-color-scheme: dark` conservó el fondo marfil. | Se declara `color-scheme: only light`, con paleta marfil/vino. Un navegador o sistema con inversión forzada todavía podría transformar el sitio por fuera del control de CSS. |
| Visor de invitación | El botón Ampliar ahora sincroniza la cara actual y abre un `<dialog>` con la imagen completa; Escape lo cierra. | Se corrigió el versionado del módulo de animación para evitar caché antigua. El frente conserva 724 × 1086 px. |
| Frase principal | El formato dinámico colocaba el punto dentro de las comillas. | Se conserva el punto después de la comilla de cierre, como en el texto oficial. |

## Recursos gráficos

- `assets/optimized/tarjeta-frente.webp` y `tarjeta-reverso.webp`: 724 × 1086 px; las siluetas y ornamentación permanecen dentro de las artes aprobadas.
- `assets/optimized/ilustracion.webp`: 495 × 495 px; no se editó ni redibujó.
- `assets/optimized/pase-impreso.webp`: 1024 × 1536 px; permanece como referencia visual del pase.
- `assets/mapa.png`: 410 × 410 px; decodificado con OpenCV. Destino exacto: `https://maps.app.goo.gl/6LgXZxjmRDWWbkSc6?g_st=aw`.

Las artes de invitación son composiciones rasterizadas. Sus siluetas, flores, anillos y caligrafía no se pueden separar individualmente sin degradar o reconstruir píxeles; por eso se reutilizaron completas. El sitio puede cambiar su presentación alrededor de las artes, pero no reacomodar capas internas del impreso.

## Pruebas ejecutadas

- `python tools/package_site.py`: preparado el artefacto estático de 23 archivos en `docs/`; excluye PDFs fuente, imágenes no optimizadas y QR secuenciales.
- `python tools/check_static.py`: pasó referencias e IDs, CSS, datos oficiales, ICS, arte gráfico, configuración pública y verificaciones de RLS/secretos.
- `python tools/verify_map_qr.py`: pasó, QR de 410 × 410 px decodifica al enlace oficial de Maps. Requiere OpenCV instalado en el entorno de QA.
- `python tools/smoke_http.py`: pasó al final de esta edición; las rutas principales, módulos, artes, ICS, configuración y shell del panel devolvieron HTTP 200.
- `node --check` para `js/app.js`, `js/animations.js`, `js/invitations.js` y `js/admin.js`: pasó en la ronda anterior de QA.
- Navegador local: apertura y omisión del sobre, giro de frente/reverso, ampliación, cierre con Escape, carga de QR y foco por teclado comprobados. Consola sin errores ni advertencias en la vista pública.
- `prefers-reduced-motion: reduce`: la consulta de preferencia activa y reduce animación/transición a 0.01 ms. En prueba simultánea con preferencia oscura, el fondo permaneció `rgb(250, 242, 231)` y `color-scheme` reportó `light only`.
- Fecha y hora: cuenta regresiva usa `2026-12-28T14:00:00-06:00`; el ICS inicia `20261228T200000Z`, equivalente a las 14:00 en `America/Mexico_City` en la fecha del evento.
- Se capturaron vistas de portada, apertura del sobre y sección de ubicación durante la revisión local; se muestran en el hilo de revisión.

## Pendientes que impiden declarar la entrega completa

1. La automatización de viewport del navegador integrado no cambió el ancho CSS efectivo (permaneció en 1280 px). No se atribuyen resultados falsos a 320, 360, 390, 430, 768, 1024, 1366 o 1920 px; se necesita validar esos tamaños con emulación real o dispositivo.
2. El reporte móvil de Brave/Android no se pudo reproducir en el dispositivo de QA disponible.
3. No se consultó un pase real porque sus enlaces contienen tokens personales que habilitan una consulta a Supabase. Se preservaron invitados, asistencias, folios, QR y asignaciones sin leer ni modificar esos datos.
4. Las rutas de GitHub Pages aún no se han validado después de subir el nuevo artefacto. No se realizó commit, push ni publicación. La URL pública actual puede seguir mostrando la compilación anterior.
5. No se pudo certificar refresco de mesa con el mismo QR sin un pase real de prueba autorizado.
6. El modo oscuro forzado del navegador puede alterar colores pese a la preferencia CSS de luz; requiere validación específica en Brave Android.

## Publicación

Después de revisar la versión local, la publicación requiere autorización expresa. El flujo de GitHub Actions empaqueta el contenido de `docs/` para Pages. Tras autorizar, se debe verificar la ejecución del workflow y abrir la URL pública desde una sesión independiente, además de validar un pase real de prueba y su asignación de mesa.

## Revisión local

- Invitación: <http://127.0.0.1:8000/>
- Panel administrativo: <http://127.0.0.1:8000/admin.html>

El servidor local se mantiene activo para revisión. No se almacenaron credenciales ni sesiones administrativas en el repositorio.
