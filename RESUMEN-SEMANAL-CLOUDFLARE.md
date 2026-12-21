# Resumen semanal con un cron de Cloudflare (alternativa a Lovable)

El inventario envía el resumen cuando alguien llama a `POST /api/public/resumen-semanal`
con la clave secreta `RESUMEN_CLAVE`. Este Worker de Cloudflare lo hace cada lunes, gratis.

## 1. Crear la clave (una vez)

Inventa una clave larga (40 letras y números al azar; por ejemplo, genérala con un gestor de contraseñas).

- En **Lovable Cloud → Secrets** agrega `RESUMEN_CLAVE` con esa clave.
- Guárdala también para el paso 2.

## 2. Crear el Worker

1. En Cloudflare: **Workers y Pages → Crear → Worker** → nombre `inventario-resumen-semanal` → Implementar.
2. **Editar código**: borra lo que trae y pega el contenido de `scripts/cron-resumen-semanal.js`. Implementar.
3. **Configuración → Variables y secretos**:
   - `URL_INVENTARIO` = `https://inventario-2-0.lovable.app` (o tu dirección propia)
   - `RESUMEN_CLAVE` = la clave del paso 1 (tipo **Secreto**)
4. **Configuración → Activadores → Eventos cron → Agregar**: `30 11 * * 1`
   (lunes 11:30 UTC = 8:30 en Chile en horario de verano; en invierno llega a las 7:30).

## 3. Probar

En el Worker, pestaña **Eventos cron**, presiona **Activar evento programado** (o "Trigger").
En **Registros** debe aparecer `{"enviado":true,...}` y el correo debe llegar en un minuto.
