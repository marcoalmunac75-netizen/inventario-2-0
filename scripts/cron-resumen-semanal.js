// Worker de Cloudflare con cron: cada lunes pide al Inventario TI que envíe el resumen semanal.
// Variables: URL_INVENTARIO (ej. https://inventario-2-0.lovable.app) y RESUMEN_CLAVE (secreto).
async function enviar(env) {
  const url = String(env.URL_INVENTARIO || "").replace(/\/+$/, "") + "/api/public/resumen-semanal";
  const r = await fetch(url, {
    method: "POST",
    headers: { "x-resumen-clave": env.RESUMEN_CLAVE || "" },
  });
  const texto = await r.text();
  console.log(`Inventario respondió ${r.status}: ${texto.slice(0, 300)}`);
  return new Response(texto, { status: r.status, headers: { "content-type": "application/json" } });
}

export default {
  async scheduled(_evento, env, ctx) {
    ctx.waitUntil(enviar(env));
  },
  async fetch() {
    return new Response(
      "Worker del resumen semanal del Inventario TI. Se ejecuta solo cada lunes.",
    );
  },
};
