# JZ-inv — Zeret & Javier

Invitación estática en GitHub Pages y panel privado de organización. La invitación mantiene los artes impresos aprobados; administración, invitaciones personalizadas y asistencia usarán Supabase. El padrón real no se guarda ni se publica en este repositorio.

## URLs

- Invitación: <https://jcarmona-sys.github.io/JZ-inv/>
- Administración: <https://jcarmona-sys.github.io/JZ-inv/admin.html>
- Escáner: <https://jcarmona-sys.github.io/JZ-inv/admin.html#scanner>
- Pase sintético: <https://jcarmona-sys.github.io/JZ-inv/?i=xW7HbMTJRznVVdK6q5xUWM-CZ5dURXST>

El panel y el escáner muestran acceso no disponible hasta conectar un proyecto Supabase. El pase sintético solo sirve para revisar el diseño y no permite ingresar.

## Crear el proyecto Supabase gratuito

Se necesita una cuenta Supabase. Crea un proyecto **Free** en [database.new](https://database.new) y elige la región disponible más cercana a Zitácuaro. Guarda el nombre, contraseña de base de datos y Project Reference en un gestor privado; no los agregues al repositorio.

Después de crear el proyecto:

1. En **Project Settings → API**, copia el **Project URL** y la **publishable key**. No copies la `secret` ni `service_role` key.
2. Desde una terminal en la raíz del repositorio, enlaza el proyecto y aplica la migración incluida. La CLI solicitará la contraseña de base de datos; introdúcela directamente en la terminal y no la compartas:

   ```powershell
   npx supabase login
   npx supabase link --project-ref TU_PROJECT_REFERENCE
   npx supabase db push
   ```

3. En **Authentication → Users**, desactiva el registro público y crea la cuenta del personal. Copia su UUID. En SQL Editor, autorízala:

   ```sql
   insert into public.admin_users (user_id)
   values ('UUID-DE-LA-CUENTA-ADMIN')
   on conflict (user_id) do update set active = true;
   ```

4. Genera una clave AES privada de 32 bytes, súbela solo como secreto de Functions y despliega las funciones. En Windows PowerShell:

   ```powershell
   $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
   $bytes = New-Object byte[] 32
   $rng.GetBytes($bytes)
   $key = [Convert]::ToBase64String($bytes)
   npx supabase secrets set "GUEST_TOKEN_ENCRYPTION_KEY=$key"
   [Array]::Clear($bytes, 0, $bytes.Length)
   Remove-Variable key, bytes, rng
   npx supabase functions deploy --use-api
   ```

5. Comparte únicamente el Project URL y la **publishable key** para configurarlos en `js/supabase-config.js`; son valores públicos. Nunca pongas claves `secret` o `service_role` ahí. Después se publica el paquete y se valida el flujo con invitados sintéticos antes de registrar nombres reales.

Para confirmar el `Project Reference`, usa el identificador que aparece en la URL del Dashboard del proyecto. La contraseña principal de Postgres no se necesita para estas instrucciones y no debe compartirse.

### Seguridad aplicada

- RLS está habilitado en `admin_users`, `event_tables`, `guests` y `attendance`; no se conceden permisos directos de tabla a `anon` ni `authenticated`.
- La función pública `invite-lookup` recibe un token aleatorio de 256 bits y devuelve únicamente nombre, folio, lugares y mesa de ese pase activo. La vista pública nunca registra asistencia.
- Las funciones administrativas verifican el JWT de Supabase y la lista privada `admin_users` antes de usar el cliente de servidor.
- El hash SHA-256 del token permite encontrar un pase; su token recuperable se cifra AES-GCM en la base. La clave de cifrado y la `service_role` key solo viven en el entorno privado de Supabase Functions.
- El navegador conserva la sesión solo en memoria; al recargar hay que volver a iniciar sesión. No guarda credenciales en `localStorage`.
- El escáner valida pases activos y crea como máximo un ingreso por folio. Los accesos desconocidos y revocados no se registran.
- La base no incluye invitados reales. La lista de ejemplo es un único registro sintético y se marca como tal.

La Free Plan sirve para pruebas y el padrón de esta escala, pero pausa proyectos con poca actividad por una semana y no incluye copias de seguridad automáticas. Antes de depender del escáner el día del evento, revisa que el proyecto esté activo y considera un plan con respaldos; no se ha contratado ningún plan pagado.

## Operación del panel

- **Invitados:** crear, editar, buscar por nombre o folio, importar CSV, exportar CSV, revocar o restaurar pases.
- **Pases:** cada alta crea un folio `JZ-###` y un token aleatorio. Editar el nombre o la mesa no cambia ese token. El panel puede copiar el enlace, descargar el QR SVG o imprimir el pase con el arte original.
- **Mesas:** crear, cambiar nombre/capacidad, asignar invitados individualmente o en grupo, ver lugares asignados y dejar invitados sin mesa. La base valida la capacidad durante cada asignación.
- **Asistencia:** escanear el QR con la cámara cuando el navegador ofrezca `BarcodeDetector`, o buscar manualmente por nombre/folio. Si un navegador móvil no admite lectura QR, usa la búsqueda manual. No se registra nada al abrir el pase público.
- **Etiquetas:** selecciona uno o varios invitados y pulsa “Etiquetas QR · imprimir / PDF”. Cada hoja tamaño carta tiene hasta 20 etiquetas de 36 × 42 mm, con QR vectorial de 25 mm y folio. La medida propuesta de 30 × 30 mm no permite incluir un QR de 25 mm y el folio; por eso se usa una etiqueta un poco más alta.
- **Mesa de Zeret y Javier:** créala como cualquier otra mesa con capacidad 2; número y capacidad no están fijados en el código.

El CSV usa encabezados `nombre,apellido,personas,notas`; `nombre` es obligatorio. La importación procesa una fila por invitado. Si una solicitud falla, verifica el resultado en la lista antes de volver a importar para evitar crear registros duplicados.

## Arquitectura

- `index.html`, `css/`, `js/`: invitación pública HTML/CSS/JavaScript, responsive y sin framework.
- `assets/optimized/`: versiones web derivadas de la invitación y el pase aprobados. Los PDF originales y las siluetas fuente no se modifican. Las artes impresas están aplanadas, por lo que sus flores, anillos y siluetas no se separan ni animan individualmente.
- `admin.html`, `css/admin.css`, `js/admin.js`: administración y escáner privados; la cámara solo se solicita al pulsar “Abrir cámara”.
- `supabase/migrations/`: tablas, índices, folios, control transaccional de capacidad, asistencia e `lookup_invitation`.
- `supabase/functions/`: consulta pública mínima, gestión administrativa cifrada y registro de asistencia.
- `docs/`: paquete estático que publica GitHub Pages. El empaquetador no copia los PDF, las fotos fuente, la lista real ni los 80 QR secuenciales.

El QR generador local `qrcode-generator` está fijado y conserva su licencia MIT en `js/vendor/QR-LICENSE.md`. La invitación no lo descarga hasta que se abre un pase personalizado; administración lo carga localmente para generar e imprimir QR sin enviar enlaces a terceros.

## Desarrollo y comprobaciones

```powershell
python -m http.server 8000 --bind 127.0.0.1
python tools/package_site.py
python tools/check_static.py
node --check js/app.js
node --check js/animations.js
node --check js/countdown.js
node --check js/invitations.js
node --check js/admin.js
python tools/smoke_http.py
```

Abre `http://127.0.0.1:8000/` para revisar la invitación y `http://127.0.0.1:8000/admin.html` para el panel. El inicio de sesión y las operaciones que dependen de Supabase no funcionarán hasta configurar un proyecto, desplegar las funciones y poner su Project URL y publishable key en el archivo de configuración.

El workflow de GitHub Pages despliega el paquete `docs/` en pushes a `main`. No se suben PDF fuente, invitaciones JPEG, QR secuenciales ni padrones reales.

## Pruebas realizadas y pendientes

Antes de conectar Supabase se pueden verificar estructura, referencias, permisos/grants de la migración, ausencia de claves privadas en archivos de navegador, la ruta estática y el QR sintético. La validación real de autenticación, RLS contra un proyecto, persistencia multi-dispositivo, alta de invitados, asignación concurrente, check-in duplicado y exportación requiere completar el setup anterior. No se han cargado invitados reales.

Pendiente tras crear el proyecto: prueba de extremo a extremo con datos sintéticos, verificación de una cámara Android/iOS real, confirmar el QR impreso con escáner físico y generar capturas de evidencia. En etiquetas, el QR se imprime como SVG vectorial a 25 mm para evitar rasterización; aun así, hacer una prueba de lectura antes de imprimir el lote.
