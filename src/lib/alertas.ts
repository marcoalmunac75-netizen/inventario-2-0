/** Como máximo se detallan estas líneas por correo; el resto se resume ("… y N más"). */
const MAX_LINEAS = 50;

/**
 * Avisa por correo de una modificación. Nunca bloquea ni hace fallar el guardado:
 * si el correo no sale, solo queda anotado en la consola.
 */
export function avisar(accion: string, lineas: string[]) {
  // Import diferido: la función de servidor se carga solo cuando hay algo que avisar.
  import("./alertas.functions")
    .then(({ notificarCambio }) =>
      notificarCambio({
        data: { accion, lineas: lineas.slice(0, MAX_LINEAS), total: lineas.length },
      }),
    )
    .then((r) => {
      if (!r.enviado) console.warn(`[alertas] no enviado: ${r.motivo}`);
    })
    .catch((e) => console.warn("[alertas] error", e));
}
