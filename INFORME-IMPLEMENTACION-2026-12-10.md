# Informe técnico · JZ-inv · 10 de diciembre de 2026

## Estado

La migración y las funciones Edge están aplicadas a Supabase y sus pruebas remotas pasaron. El código se publicó en GitHub Pages desde el commit `a516982`; el workflow #8 terminó exitosamente y la invitación pública se abrió desde una sesión independiente. El inicio de sesión y la revisión del panel autenticado se dejan para la prueba manual, como se solicitó.

## Arquitectura

Se conserva el proyecto estático actual servido desde `docs/` por GitHub Pages. La interfaz usa HTML, CSS y JavaScript ES modules; las operaciones privadas continúan pasando por Supabase Edge Functions. La migración de RSVP es aditiva y preserva IDs, folios, tokens, asignaciones, mesas e historial de llegadas.

## Cambios

- Incorporadas sin recomprimir ni alterar las seis fotos WebP aprobadas en `assets/photos/`; el paquete `docs/` contiene las mismas seis imágenes byte por byte. Se excluye del repositorio la carpeta temporal `JZ-inv_fotografias/`.
- Renovada la narrativa, respetando la identidad editorial existente, ambas caras de la invitación y las fechas confirmadas.
- Retirada la generación, impresión y lectura de QR personales. Se conserva exclusivamente el QR de ubicación. Las respuestas RSVP se ligan al token existente; el enlace general y la demostración sintética no pueden guardar respuestas.
- Conservado el registro manual de llegadas autenticado. La consulta del equipo utiliza nombre o folio en el panel privado; la función acepta solo el ID de invitado validado tras comprobar sesión y administrador activo.
- Añadidos controles e indicadores de RSVP al panel, exportación de respuestas/llegadas y campo editable de lugares autorizados.
- Preparado el componente musical sin audio incluido. Requiere un archivo o proveedor autorizado; no se extrae audio de Spotify/YouTube.
- Añadida migración RLS para respuesta RSVP, cierre administrativo y límite de frecuencia por invitación.

## Recursos y límites

Las seis fotos aprobadas son WebP optimizados, conservan dimensiones originales y no contienen un chunk EXIF. Los artes impresos de origen siguen aplanados; separar siluetas u ornamentos degradaría el original, por lo que no se alteraron. No hay audio autorizado local disponible.

## Pruebas realizadas

- `tools/check_static.py`: correcto; rutas, IDs duplicados, fecha/zona horaria, ICS, QR de ubicación, fotos exactas y migración aditiva.
- `tools/smoke_http.py`: correcto; invitación, panel y recursos devuelven HTTP 200 en servidor local.
- `tools/verify_map_qr.py`: correcto; QR decodifica a la URL de Google Maps oficial.
- `node --check` para scripts de invitación, contador, animaciones, música y panel; compilación Python de herramientas y `git diff --check`: correctos.
- Supabase remoto: migración `20261210000000` aplicada y registrada. Funciones `invite-lookup`, `manage-invitations`, `check-in` y `rsvp-response` desplegadas con la verificación JWT definida en `supabase/config.toml`.
- Verificación SQL remota de solo lectura: `lookup_invitation` se ejecuta desde anon/authenticated; funciones RSVP administrativas y de check-in son solo `service_role`; RLS está activo en `guests`, `attendance`, `rsvp_settings` y `rsvp_rate_limits`; anon/authenticated no tienen SELECT directo.
- Smoke remoto: token sintético inexistente devuelve 404; RSVP mal formado devuelve 400; `check-in` y `manage-invitations` sin sesión devuelven 401; CORS permite el origen de Pages.
- Prueba RSVP de extremo a extremo: invitado sintético único, consulta inicial, confirmación, verificación persistida, cambio a declinada y segunda verificación. El script borró solo su ID/marker y comprobó que no quedaran invitado, attendance ni rate-limit residual; la verificación posterior encontró cero filas sintéticas.
- Navegador local: apertura del sobre y cambio de ambas caras verificados; seis fotos cargadas; la demostración sintética muestra RSVP deshabilitado; consola sin errores.
- Resoluciones 320, 360, 390, 430 y 1280 px: sin desbordamiento horizontal en invitación ni shell del panel.
- Publicación: GitHub Actions `Deploy wedding invitation to GitHub Pages` completó el run #8 para `a516982`; la URL pública abrió la invitación, el botón de apertura mostró la experiencia y las seis fotos cargaron con sus dimensiones esperadas. Consola pública sin errores. `admin.html#arrivals` cargó la pantalla de acceso.
- El flujo autenticado del panel no se ejecutó en esta ronda para permitir que el administrador introduzca personalmente sus credenciales en el entorno publicado.
- Supabase: proyecto `nabwuvcjsddpnougszht` activo; migraciones base y RSVP registradas. El primer `db push` sin `--yes` fue bloqueado sin cambios; después de la confirmación expresa se aplicó la nueva migración.

Las capturas visuales de la apertura, la composición fotográfica y las resoluciones se presentaron en la conversación; no se incluyen capturas dentro del repositorio para evitar añadir archivos de perfil o datos del navegador.

## Respaldo

Se descargaron exportaciones de solo lectura de invitados, mesas y administradores en el respaldo local restringido `.codex/backups/JZ-inv-2026-12-10/`, fuera del repositorio. `attendance` no contenía filas. El directorio y los CSV tienen ACL restringida al usuario local, SYSTEM y Administradores. El dump PostgreSQL integral no fue posible porque este equipo no tiene Docker/Podman; las exportaciones conservan los datos operativos actuales, pero no sustituyen un dump completo de esquema.

## Pendiente para terminar producción

1. Desde el panel publicado, iniciar sesión manualmente y validar lista, RSVP administrativo, mesas y búsqueda de llegadas sin alterar invitados reales.

## Despliegue

La preparación y publicación están documentadas en `README.md`. GitHub Actions publica `docs/` al actualizar `main`; las rutas definitivas son `/JZ-inv/`, `/JZ-inv/admin.html` y `/JZ-inv/admin.html#arrivals`.

## Revisión del reproductor · 10 de diciembre de 2026

Se sustituye el reproductor de archivo por Spotify Embed oficial para `Arrópame`, de José Madero (pista `2tw0PxSHWMSI5Syb5AnIPW`). El iframe no activa autoplay, mantiene los controles de Spotify y no recibe el token RSVP ni información de invitados; el enlace directo queda visible. No se almacena ni redistribuye audio. La disponibilidad, duración reproducible y necesidad de iniciar sesión dependen de Spotify y del entorno del invitado.

La prueba visual mostró la etiqueta «Preview» dentro del reproductor. Esto describe el modo entregado por Spotify en ese entorno; no es un error de carga de JZ-inv. El propietario y los invitados pueden abrir la canción en Spotify para comprobar la reproducción disponible en sus cuentas y dispositivos.

La revisión UX/UI del 10 de diciembre de 2026 compartió los tokens de color, tipografía, escala y movimiento entre la invitación y el panel, retiró estilos residuales del lector QR y simplificó los avisos visibles. La apertura ahora concluye en aproximadamente 1.4 s.

## Control visual final · 10 de diciembre de 2026

- Se verificó localmente la invitación y el panel de acceso en Chromium a 320, 360, 375, 390, 414, 430, 480, 768, 1024, 1280, 1366, 1440 y 1920 px. No se detectó desbordamiento horizontal en ninguno.
- La apertura del sobre dejó visible el contenido de la invitación; el arte frontal completo se comprobó después de terminar su transición. Se tomaron capturas móvil y escritorio de la composición y una captura móvil del panel sin datos de sesión. Las evidencias se mostraron en el registro de revisión; no se guardaron dentro del repositorio.
- La consola del navegador no registró errores ni advertencias durante estas comprobaciones. El panel quedó en su pantalla de acceso; no se iniciaron sesiones ni se consultaron o modificaron invitados.
- `package_site.py`, `check_static.py`, `smoke_http.py`, `node --check` de los módulos y `git diff --check` pasaron. La validación confirma las seis fotos exactas en `docs/`, rutas y anclas locales, recursos CSS, variables compartidas, artefactos estáticos disponibles y exclusión del audio no autorizado.
- No se ejecutó una prueba automatizada del RSVP contra el proyecto activo: implicaría operaciones de prueba persistentes y esta revisión preserva los registros reales. Tampoco se simularon preferencias del sistema para reduced motion ni se probaron Safari/Firefox; se revisó que el soporte `prefers-reduced-motion` existente siga en los estilos.
- No hay una fuente musical propia autorizada; la canción sigue integrada mediante el reproductor oficial de Spotify. Sus vistas previas, inicio de sesión y reproducción dependen del proveedor y del dispositivo.

La captura inicial de escritorio durante el cambio de viewport coincidió con el renderizado de la tarjeta; tras terminarlo, se confirmó que ambas caras cargan completas y no se reportó como defecto.
