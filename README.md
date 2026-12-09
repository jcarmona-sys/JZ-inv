# JZ-inv — Zeret & Javier

Invitación digital estática en GitHub Pages con una zona de administración privada. La invitación usa los artes impresos aprobados; el registro de invitados permanece en Supabase y no se guarda en este repositorio.

## URLs

- Invitación: <https://jcarmona-sys.github.io/JZ-inv/>
- Administración: <https://jcarmona-sys.github.io/JZ-inv/admin.html>
- Escáner: <https://jcarmona-sys.github.io/JZ-inv/admin.html#scanner>
- Revisión local: `http://127.0.0.1:8000/`
- Panel local: `http://127.0.0.1:8000/admin.html`

El proyecto Supabase Free `JZ-inv` está enlazado y configurado. La cuenta administrativa autorizada ya está activa y hay invitados reales con asignaciones de mesas. Este repositorio nunca contiene esa lista; todas las pruebas de este refinamiento son de solo lectura.

## Supabase: estado y configuración

Proyecto: `nabwuvcjsddpnougszht` (Oregon, Free). La URL y publishable key públicas están en `js/supabase-config.js`. No poner ahí una clave `secret` ni `service_role`.

La migración `supabase/migrations/20261208000000_invitation_admin.sql` ya se aplicó. El acceso remoto se restringió a este proyecto: RLS está habilitado en las cuatro tablas, no hay lectura directa para `anon` o `authenticated`, y solo la consulta pública de pase admite ejecución anónima. Las operaciones administrativas verifican JWT y pertenencia a `admin_users`. La clave AES para cifrar los tokens está guardada como secreto de Supabase Functions.

Para habilitar la cuenta de administración:

1. En Supabase **Authentication → Users**, crea el usuario de la persona administradora. No compartas ni guardes su contraseña en el repositorio.
2. Copia su UUID y ejecútalo en **SQL Editor**:

   ```sql
   insert into public.admin_users (user_id)
   values ('UUID-DE-LA-CUENTA-ADMIN')
   on conflict (user_id) do update set active = true;
   ```

La CLI 3.5.0 está enlazada a este proyecto. Desde la raíz, los comandos remotos explícitos son:

```powershell
CALL C:\PROGRA~1\nodejs\npx.cmd --yes supabase@3.5.0 db push --remote=nabwuvcjsddpnougszht
CALL C:\PROGRA~1\nodejs\npx.cmd --yes supabase@3.5.0 functions deploy invite-lookup --use-api --remote=nabwuvcjsddpnougszht
CALL C:\PROGRA~1\nodejs\npx.cmd --yes supabase@3.5.0 functions deploy manage-invitations --use-api --remote=nabwuvcjsddpnougszht
CALL C:\PROGRA~1\nodejs\npx.cmd --yes supabase@3.5.0 functions deploy check-in --use-api --remote=nabwuvcjsddpnougszht
```

No se requiere Docker. El secreto `GUEST_TOKEN_ENCRYPTION_KEY` ya está configurado en Functions; no lo imprimas ni lo agregues a archivos versionados. En el futuro, aplica cambios remotos solo después de revisar el SQL y el destino del proyecto.

### Seguridad y operación

- RLS está habilitado en `admin_users`, `event_tables`, `guests` y `attendance`; no hay permisos directos de lectura para los roles de navegador.
- La búsqueda pública usa un token aleatorio de 256 bits y devuelve solo datos del pase activo. Abrir el pase no registra asistencia.
- La base conserva un hash de búsqueda y el token recuperable cifrado con AES-GCM. La clave AES y la clave `service_role` residen en el entorno privado de Functions.
- La sesión del panel vive en memoria y debe iniciarse de nuevo al recargar.
- `invite-lookup`, `manage-invitations` y `check-in` permiten CORS solo desde GitHub Pages y desde `http://127.0.0.1:8000` / `http://localhost:8000` para desarrollo local. No usan `*`; orígenes no permitidos no reciben `Access-Control-Allow-Origin`.
- El check-in rechaza folios inválidos, revocados o ya registrados.
- No se reinició ni modificó la lista existente. No se hicieron pruebas que escriban asistencias.
- El plan Free pausa proyectos con poca actividad y no incluye copias de seguridad automáticas. Verifica que el proyecto esté activo antes del evento y considera respaldos adecuados.

## Operación del panel

- **Invitados:** alta con nombre requerido, apellido opcional y mesa opcional; un pase autoriza a una persona. Permite búsqueda, CSV, revocación y restauración.
- **Pases:** el folio y QR se generan automáticamente. Editar nombre o mesa conserva el token. Hay acciones para copiar enlace, descargar QR SVG, imprimir pase, imprimir etiqueta y editar.
- **Etiquetas:** tamaño 30 × 30 mm, QR SVG de 24.6 mm y folio; guías de corte discontinuas. Se acomodan 48 por hoja carta (6 columnas × 8 filas), así que 80 pases requieren dos hojas. Validar impresión a escala 100 % y lectura con el QR final.
- **Mesas:** el personal define nombre y capacidad, asigna invitados individualmente o en grupo, revisa ocupación, identifica pases sin mesa y exporta CSV. No hay aforo precargado.
- **Asistencia:** cámara cuando el navegador ofrece `BarcodeDetector`, o búsqueda manual por nombre/folio. La cámara solo se solicita al pulsar “Abrir cámara”.

La importación CSV admite `nombre,apellido,personas,notas`; para nuevos pases, cada fila representa una persona. Verifica la lista si una importación falla antes de repetirla.

## Arquitectura

- `index.html`, `css/`, `js/`: invitación pública estática, responsive, sin framework.
- `assets/optimized/`: recursos web derivados de los artes aprobados. Las artes fuente están aplanadas, por lo que siluetas, flores y anillos no pueden animarse por separado sin degradar o redibujar los originales. Se conservan las siluetas sin alteración.
- `admin.html`, `css/admin.css`, `js/admin.js`: administración y check-in.
- `supabase/migrations/`: esquema, folios, capacidad, asistencia y función de consulta.
- `supabase/functions/`: búsqueda pública mínima, administración cifrada y asistencia.
- `docs/`: paquete estático para GitHub Pages. No incluye PDF fuente, fotos originales, QR secuenciales ni padrón real.
- `tools/`: empaquetado, comprobaciones estáticas y auditoría remota/smoke tests sintéticos.

## Auditoría de experiencia — 8 de diciembre de 2026

### Causas confirmadas

- La versión de GitHub Pages servida durante la revisión es anterior a la configuración pública actual: al abrir un parámetro `?i=` sintético válido por formato, muestra “Los pases personalizados estarán disponibles después de configurar la base privada”. La versión publicada no consulta el endpoint. El workflow publica `docs/` desde `main`; las modificaciones locales actuales aún no se han integrado ni publicado. Es un artefacto remoto obsoleto, no una contraseña incorrecta ni una falla demostrada de la cuenta.
- El fondo verde olivo descrito en Brave Android no se pudo reproducir en el navegador de esta revisión: el fondo calculado del sitio público era marfil (`rgb(250, 242, 231)`), `color-scheme` estaba en `light` y no había filtros CSS activos en la página. Un tema forzado del navegador es una explicación posible, pero no queda probado sin reproducir en ese dispositivo. El CSS ahora solicita `only light`; Brave puede ignorar esa preferencia si fuerza colores oscuros.
- En la página pública examinada, la ilustración cuadrada original de 495 × 495 px se mostraba como 480 × 495 px por los atributos de altura del HTML y la máscara circular. `mix-blend-mode: multiply` oscurecía la composición. El QR de ubicación de 410 × 410 px se mostraba como 176 × 410 px por el mismo conflicto entre la anchura CSS y la altura HTML.
- El marco alrededor del título se originaba en `.hero__copy h2:focus`: el flujo de apertura enfoca el título después de cerrar el sobre. El estilo se aplicaba a cualquier foco, incluso cuando no venía de navegación por teclado.
- Los enlaces del encabezado se comprimían en la misma fila en móvil. El refinamiento local reserva una barra fija inferior para historia, evento y pase, con el área segura del dispositivo.

### Cambios locales preparados

- `css/style.css` define `color-scheme: only light` donde el navegador lo respeta, usa el marfil aprobado como `theme-color`, corrige proporciones de imágenes y QR, elimina la mezcla oscurecedora, condiciona el contorno a `:focus-visible` y agrega el diálogo accesible de ampliación.
- `css/responsive.css` reduce la escala de los nombres, compacta espacios en móvil y mantiene una navegación inferior con soporte de `safe-area-inset-bottom`.
- `js/invitations.js` consulta la configuración actual, muestra errores públicos comprensibles con reintento, saluda al invitado cuando el token resuelve, presenta mesa pendiente, produce un QR canónico y permite descargar un PNG del pase.
- `tools/check_static.py` detecta configuración Supabase vacía y compara copias clave con el artefacto `docs/` para impedir publicar una copia desactualizada.

La imagen descargada es una representación de los datos actuales; el enlace personal y Supabase siguen siendo la fuente de verdad. La consulta pública vigente no diferencia un token revocado de uno inexistente: ambos se devuelven como no encontrado para no exponer más información. Un estado `410` futuro se mostraría como revocado sin incluir datos del invitado.

### Estado de validación

- Se verificó visualmente el enlace público general y la versión local. El sitio público todavía no refleja los cambios locales y no se publicó nada.
- Un token de prueba sintético produjo el error de configuración en Pages y la respuesta de pase inválido en local; no se leyó ningún registro real.
- La identidad de los artes aprobados se conserva. La ilustración entregada es un raster cuadrado de 495 × 495 px que ya tiene algunos motivos florales al borde del lienzo; se elimina el recorte CSS adicional, pero no se reconstruye la zona ausente.
- No se puede declarar validado el pase personalizado real hasta revisar un token autorizado de prueba después de integrar el artefacto, ni afirmar que el QR de la localización decodifica correctamente hasta completar la comprobación de lectura.
- No se realizó push ni se activó una nueva publicación. Primero se entregarán las capturas y URLs locales para revisión.

El generador local `qrcode-generator` conserva su licencia MIT en `js/vendor/QR-LICENSE.md`; no envía enlaces a terceros.

## Desarrollo, validación y compilación

Requisito: Python 3 para servir localmente; Node.js solo para las comprobaciones de sintaxis JavaScript.

```powershell
python -m http.server 8000 --bind 127.0.0.1
python tools/package_site.py
python tools/check_static.py
python tools/smoke_http.py
node --check js/app.js
node --check js/admin.js
node --check js/invitations.js
```

El workflow `.github/workflows/pages.yml` publica `docs/` en GitHub Pages al actualizar `main`. La ruta base se adapta al repositorio `/JZ-inv/`. No hay `package.json` ni compilación Vite en la versión actual: el sitio es estático. Antes del despliegue, regenera el paquete estático:

```powershell
python tools/package_site.py
```

Las funciones remotas requieren tener una sesión de administración autorizada para probar alta, edición, etiquetas enlazadas, asignación, check-in y exportación de extremo a extremo. Los scripts `tools/smoke_remote_functions.cjs` y `tools/verify_remote_security.sql` realizan comprobaciones sintéticas/read-only.

## Estado de validación y límites

- **Remoto:** migración aplicada; configuración de Auth revisada y con registro desactivado; tres funciones activas; RLS/grants y configuración sin diferencias confirmados; smoke tests anónimos devolvieron 404 genérico para pase no válido y 401 para administración y check-in.
- **Diagnóstico de acceso:** URL/key responden `200` en Auth Settings; cuenta confirmada y `admin_users.active=true`. Hay sesiones nuevas de Auth. Auth responde `400` con JSON cuando recibe credenciales de diagnóstico inválidas; en el flujo real el error se producía después, al cargar las funciones privadas: su CORS solo autorizaba Pages. Se añadieron orígenes locales exactos y se comprobó preflight `200`, `401` con CORS para peticiones sin sesión y ausencia de ACAO para un origen no listado.
- **Pendiente:** reintento manual de acceso tras corregir CORS, flujo E2E autenticado, pruebas visuales de escritorio/móvil con capturas, lectura del QR impreso y prueba con cámara física.
- Los artes impresos aplanados limitan las animaciones internas: la interacción se realiza alrededor del arte y con transiciones de composición, sin modificar siluetas aprobadas.
- GitHub Pages tiene que volver a compilarse y verificarse después de integrar los cambios pendientes. No subir claves privadas ni datos de invitados.
