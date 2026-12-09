# JZ-inv — Zeret & Javier

Invitación de boda estática en GitHub Pages. Supabase proporciona autenticación y operaciones privadas del panel; la generación gráfica de QR ocurre en el navegador con la biblioteca local `qrcode-generator`.

## URLs

- Invitación: <https://jcarmona-sys.github.io/JZ-inv/>
- Administración: <https://jcarmona-sys.github.io/JZ-inv/admin.html>
- Escáner administrativo: <https://jcarmona-sys.github.io/JZ-inv/admin.html#scanner>

## Pases y QR

- Crear un pase guarda su token aleatorio como hash y como valor cifrado recuperable. La acción **Copiar enlace** vuelve a usar ese token persistente; editar o asignar mesa no lo modifica.
- `js/qr.js` centraliza el enlace `https://jcarmona-sys.github.io/JZ-inv/?i=TOKEN`, valida su token, carga la biblioteca QR incluida localmente y genera SVG o PNG cuadrado con fondo blanco y zona silenciosa de cuatro módulos.
- El QR digital solo aparece después de que el lookup confirma un pase activo. Se puede ampliar en un diálogo accesible. Pases sin mesa muestran «Tu mesa será asignada próximamente».
- El panel ofrece abrir y copiar el enlace, mostrar el QR, descargar SVG/PNG, imprimir pases y preparar etiquetas para seleccionados o para todos los pases activos. La generación de QR no escribe en Supabase.
- Las etiquetas usan QR de 25 mm por defecto, folio visible y guía de corte para un área aproximada de 30 × 30 mm. Tamaños configurables: 18, 22, 25 o 30 mm. Imprime a escala real y valida una hoja de prueba antes del tiraje.
- Un QR personal consulta la invitación; no registra asistencia. El registro sigue protegido por autenticación administrativa y validación del backend.

No compartas enlaces personales ni QR en público: el token es una llave de consulta del pase. No guardes nombres, tokens reales, credenciales, claves secretas o `service_role` en el repositorio. RLS permanece activado; la web usa únicamente el URL de proyecto y la publishable key pública de `js/supabase-config.js`.

## Arquitectura y recursos

- `index.html`, `css/`, `js/`: invitación responsive y sus interacciones.
- `js/qr.js`: generador compartido para invitación, panel y piezas impresas.
- `admin.html`, `css/admin.css`, `js/admin.js`: panel protegido, administración de invitados/mesas y escáner.
- `assets/optimized/`: derivados web de los artes aprobados. El arte de origen está aplanado; sus siluetas, flores y anillos no se separan ni redibujan.
- `supabase/migrations/` y `supabase/functions/`: esquema con RLS y funciones limitadas.
- `docs/`: paquete estático publicado por GitHub Actions. Excluye PDFs fuente, imágenes de impresión originales y padrón real.
- `INFORME-QR-2026-12-09.md`: causa raíz, cambios y resultados de la corrección actual.

## Desarrollo y validación

Requisitos locales: Python 3 y Node.js.

```powershell
python -m http.server 8000 --bind 127.0.0.1
python tools/package_site.py
python tools/check_static.py
python tools/smoke_http.py
python tools/verify_map_qr.py
node --check js/app.js
node --check js/qr.js
node --check js/admin.js
node --check js/invitations.js
node tools/smoke_remote_functions.cjs
git diff --check
```

El smoke remoto es de solo lectura y usa un token sintético; espera 404 genérico para pase inexistente e `401` en las funciones administrativas sin sesión. La prueba del pase de demostración no escribe en la base.

## Despliegue

`.github/workflows/pages.yml` publica el contenido de `docs/` en GitHub Pages al actualizar `main`. Para preparar el paquete local:

```powershell
python tools/package_site.py
```

Comprueba el workflow en GitHub Actions y valida las tres URLs anteriores después de cada publicación. No subas `assets/` de impresión, el respaldo privado ni datos reales de invitados.

## Validaciones manuales pendientes

Desde el panel publicado, iniciar sesión y revisar un pase activo, descargar QR SVG/PNG, imprimir una etiqueta de prueba y verificar una asignación de mesa. Después, escanear el QR impreso y el QR de otro celular desde el escáner administrativo autenticado. Estas pruebas no deben registrar check-ins de invitados reales salvo al operar el control de acceso del evento.
