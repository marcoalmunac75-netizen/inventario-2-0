import { getRouteApi } from "@tanstack/react-router";
import { useIsAdmin } from "@/lib/auth";

/**
 * Única cuenta autorizada para cargar archivos (Excel/CSV) al inventario:
 * cargar fechas de garantía, agregar faltantes y reemplazar la base de datos.
 * Los demás administradores pueden editar activos uno a uno, pero no cargar archivos.
 */
export const CUENTA_CARGA_ARCHIVOS = "marco.almuna@grupocabal.cl";

export function puedeCargarArchivos(email: string | null | undefined, esAdmin: boolean): boolean {
  return esAdmin && (email ?? "").trim().toLowerCase() === CUENTA_CARGA_ARCHIVOS;
}

const authRoute = getRouteApi("/_authenticated");

/** true solo para la cuenta autorizada, y solo si además es administradora. */
export function usePuedeCargarArchivos(): boolean {
  const { user } = authRoute.useRouteContext();
  const esAdmin = useIsAdmin(user.id);
  return puedeCargarArchivos(user.email, esAdmin);
}
