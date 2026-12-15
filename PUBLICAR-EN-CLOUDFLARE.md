# Publicar el inventario en Cloudflare (gratis)

Dirección final: `https://inventario-ti.<tu-subdominio>.workers.dev`

La compilación de Lovable ya genera un sitio para Cloudflare Workers. Cloudflare se conecta a
este repositorio de GitHub y publica solo cada vez que se suben cambios.

## 1. Crear el sitio en Cloudflare

1. Crea una cuenta gratis en https://dash.cloudflare.com (sirve el correo de la empresa).
2. Menú **Workers & Pages** → **Create** → **Import a repository** (o "Connect to Git").
3. Autoriza a Cloudflare en GitHub y elige el repositorio **inventario-2-0**.
4. Configura:

| Campo | Valor |
|---|---|
| Project name | `inventario-ti` (debe ser exactamente este nombre) |
| Build command | `bun run cf:build` |
| Deploy command | `npx wrangler deploy --config .output/server/wrangler.json` |

   Si la compilación falla con "bun: not found", usa como Build command:
   `npm install && npm run cf:build`

5. Guarda y espera la primera publicación. Cloudflare muestra la dirección
   `https://inventario-ti.<tu-subdominio>.workers.dev`.

## 2. Configurar las claves (una sola vez)

En el sitio **inventario-ti** → **Settings** → **Variables and Secrets** → **Add**.
Usa el tipo **Secret** para todas:

| Nombre | Valor |
|---|---|
| `SUPABASE_URL` | el valor de `SUPABASE_URL` del archivo `.env` del repositorio |
| `SUPABASE_PUBLISHABLE_KEY` | el valor de `SUPABASE_PUBLISHABLE_KEY` del archivo `.env` |
| `RESEND_API_KEY` | la clave de Resend (la misma que en Lovable Cloud), para las alertas por correo |
| `ANTHROPIC_API_KEY` | la clave de Claude (console.anthropic.com), para el Asistente |

Y en **Settings** → **Build** → **Variables**, una variable de compilación:

| Nombre | Valor |
|---|---|
| `VITE_URL_PUBLICA` | `https://inventario-ti.<tu-subdominio>.workers.dev` (sin `/` al final) |

Esta última hace que las **etiquetas QR** apunten a la nueva dirección.
Después de agregarlas: **Deployments** → **Retry deployment** (o sube cualquier cambio a GitHub).

## 3. Revisión después de publicar (2 minutos)

1. **Iniciar sesión** en la nueva dirección.
   - Si aparece un error de conexión ("Failed to fetch" o similar), Lovable Cloud no acepta
     sitios fuera de Lovable: detente aquí y sigue usando inventario-2-0.lovable.app.
2. **Ver el inventario y el Dashboard** con los datos.
3. **Cambiar el estado de un equipo de prueba** y volver a dejarlo como estaba:
   debe quedar en el Historial y debe llegar el correo de alerta (prueba el servidor).
4. **Asistente**: pregúntale "¿cuántos activos hay por estado?". Debe responder con cifras.
   Si dice que falta ANTHROPIC_API_KEY, agrega esa clave (paso 2) y vuelve a publicar.
5. **Etiquetas QR**: imprime una de prueba y escanéala: debe abrir la nueva dirección.
6. **"Olvidé mi contraseña"**: el enlace del correo podría llevar a la dirección de Lovable o
   no funcionar, porque la base de datos solo acepta direcciones autorizadas.

## Notas

- El sitio de Lovable (inventario-2-0.lovable.app) sigue funcionando con la misma base de datos.
- `scripts/cloudflare.mjs` fija el nombre del sitio y `keep_vars` para que Cloudflare no borre
  las claves al publicar.
- Plan gratuito de Workers: el sitio pesa ~750 KB comprimido (límite 3 MB).
