// Ajusta la configuración de Cloudflare que genera la compilación (.output/server/wrangler.json):
//  - nombre del sitio: inventario-ti  →  https://inventario-ti.<tu-cuenta>.workers.dev
//  - keep_vars: conserva las variables y claves configuradas en el panel de Cloudflare en cada publicación
// Se ejecuta después de "vite build" (ver "cf:build" en package.json).
import { readFileSync, writeFileSync } from "node:fs";

const ruta = ".output/server/wrangler.json";
const config = JSON.parse(readFileSync(ruta, "utf8"));
config.name = process.env.CF_NOMBRE || "inventario-ti";
config.keep_vars = true;
writeFileSync(ruta, JSON.stringify(config, null, 2));
console.log(`Cloudflare: sitio "${config.name}" listo en ${ruta}`);
