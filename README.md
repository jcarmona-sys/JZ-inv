# JZ-inv · Zeret & Javier

Invitación digital estática, privada para administración y conectada a Supabase mediante funciones Edge. GitHub Pages publica solo la invitación, el panel vacío y los recursos estáticos; el padrón, los tokens cifrados y las asignaciones permanecen en Supabase.

## Accesos

- Invitación: <https://jcarmona-sys.github.io/JZ-inv/>
- Invitación de demostración sintética: <https://jcarmona-sys.github.io/JZ-inv/?i=xW7HbMTJRznVVdK6q5xUWM-CZ5dURXST>
- Administración: <https://jcarmona-sys.github.io/JZ-inv/admin.html>
- Llegadas manuales: <https://jcarmona-sys.github.io/JZ-inv/admin.html#arrivals>

La demostración no consulta datos reales ni habilita confirmaciones. Los enlaces personales existentes se conservan; el token de cada URL sigue siendo privado. Ya no se generan, imprimen ni escanean QR personales. El QR impreso de ubicación permanece.

## Experiencia

- Sobre animado, invitación editorial, florales aprobados, siluetas originales y QR del mapa.
- Fotografías seleccionadas distribuidas por la narrativa; únicamente los seis WebP aprobados en `assets/photos/` se publican. Los originales optimizados se copian sin recomprimir ni alterar.
- Historia con las seis fechas confirmadas y RSVP individual desde el enlace del invitado. El enlace general no permite responder por terceros.
- «Nuestra canción» utiliza el Spotify Embed oficial de «Arrópame», de José Madero. No se aloja ni transmite audio desde JZ-inv; los controles oficiales y el enlace directo permiten escuchar según la disponibilidad de Spotify. La reproducción completa puede requerir una cuenta o la aplicación de Spotify; el proveedor puede limitar el embed a una vista previa.
- RSVP y check-in son operaciones distintas. El equipo registra llegadas desde una búsqueda privada por nombre o folio en el panel autenticado.

## Estructura

- `index.html`, `css/tokens.css`, `css/`, `js/`: invitación, interacciones, RSVP y estilos mobile-first con variables visuales compartidas.
- `admin.html`, `css/admin.css`, `js/admin.js`: gestión autenticada de invitados, mesas, confirmaciones y llegadas manuales.
- `assets/photos/`: seis fotografías seleccionadas. La música se integra mediante iframe oficial de Spotify, sin almacenar el audio.
- `assets/optimized/`: artes aprobados ya disponibles. Los originales impresos están aplanados; sus siluetas y ornamentos no pueden aislarse sin degradar el arte.
- `supabase/migrations/`: migración aditiva de RSVP. `supabase/functions/`: validación de tokens, respuesta privada y operaciones administrativas.
- `docs/`: artefacto estático que publica GitHub Actions. Se excluyen fuente temporal de fotografías y archivos con datos personales.
- `tools/`: empaquetado y validaciones automáticas.

## Requisitos locales

Python 3, Node.js y Supabase CLI autenticado para mantenimiento del backend. El sitio no requiere build con Node: se sirve directamente y `docs/` se prepara con Python.

```powershell
cd C:\Users\Sistemas_02\Documents\vsCode\JZ-inv
python -m http.server 8000 --bind 127.0.0.1
```

En otra terminal:

```powershell
python tools/package_site.py
python tools/check_static.py
python tools/smoke_http.py
python tools/verify_map_qr.py
node --check js/app.js
node --check js/animations.js
node --check js/countdown.js
node --check js/invitations.js
node --check js/music.js
node --check js/admin.js
node tools/smoke_remote_functions.cjs
node tools/smoke_remote_functions.cjs --rsvp
npx supabase db query --remote --read-only --file tools/verify_remote_security.sql
npx supabase db query --remote --read-only --file tools/verify_remote_rsvp.sql
git diff --check
```

`smoke_remote_functions.cjs` prueba un token sintético inválido y respuestas sin sesión administrativa; no crea ni edita invitados. `test_rsvp_e2e.cjs` es una prueba aparte que requiere autorización explícita: crea una invitación sintética temporal, prueba consulta/confirmación/cambio y elimina solo su UUID y marcador únicos. Verifica que no queden filas de prueba ni rastros de rate-limit o llegada. La revisión visual y el inicio de sesión del administrador requieren navegador.

## Supabase y seguridad

1. Respaldar fuera del repositorio `guests`, `event_tables`, `attendance` y `admin_users` antes de migrar.
2. Revisar `npx supabase migration list --linked` y `npx supabase db push --dry-run --linked`.
3. Aplicar solo `20261210000000_rsvp_redesign.sql` al proyecto `nabwuvcjsddpnougszht` y desplegar las funciones modificadas con la CLI autenticada.
4. Ejecutar pruebas remotas negativas y, tras autorización expresa, `node tools/test_rsvp_e2e.cjs`. Esta prueba inserta un invitado sintético temporal y elimina únicamente su propio ID y marcador después de verificar la respuesta.

La migración conserva los guest IDs, folios, hashes y cifrado de tokens, asignaciones, tablas y el historial de llegadas. Las funciones verifican el token o sesión; la administración valida la lista activa `admin_users`. RLS permanece habilitado. El navegador contiene únicamente URL y publishable key; las claves de servicio se mantienen en secretos Edge de Supabase.

No introducir tokens ni credenciales reales en ejemplos, capturas o Git. El respaldo contiene datos privados y debe permanecer en almacenamiento local de acceso restringido.

## Publicación en GitHub Pages

`.github/workflows/pages.yml` despliega `docs/` desde `main`. Cuando las comprobaciones locales y de Supabase terminen correctamente:

```powershell
python tools/package_site.py
git diff --check
git status --short
git add .
git commit -m "Personalize invitation and add private RSVP"
git push origin main
```

Verificar la ejecución de GitHub Actions y abrir las URL listadas arriba. Los archivos fuente de invitados, exportaciones y respaldos no forman parte de `docs/`.
