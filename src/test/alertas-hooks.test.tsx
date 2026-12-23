import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const avisar = vi.fn();
vi.mock("@/lib/alertas", () => ({ avisar: (...a: unknown[]) => avisar(...a) }));

// Base de datos simulada: toda escritura responde OK; el insert devuelve la fila.
const fila = {
  id: "ACT-0400",
  tipo: "NOTEBOOK",
  marca: "DELL",
  modelo: "PRO 14",
  serie: "S1",
  n_inventario: "400",
  usuario: "ANA",
  area: "TI",
  ubicacion: "SANTIAGO",
  estado: "OPERATIVO",
  fecha_entrega: "",
  garantia: "",
  so: "",
  ram: "",
  disco: "",
  ip: "",
  mac: "",
  responsable: "",
  observaciones: "",
  empresa: "",
};
const ok = { error: null };
const builder = {
  eq: () => Promise.resolve(ok),
  select: () => ({ single: () => Promise.resolve({ data: fila, error: null }) }),
};
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      update: () => builder,
      delete: () => builder,
      insert: () => ({ ...builder, then: (r: (v: unknown) => void) => r(ok) }),
    }),
    rpc: () =>
      Promise.resolve({ data: { respaldo_id: 7, anteriores: 301, nuevos: 324 }, error: null }),
  },
}));

import {
  ACTIVOS_KEY,
  useRegistrarDevolucion,
  useAgregarActivos,
  useRemoveActivo,
  useUpdateEstado,
  useUpdateUsuario,
  type Activo,
} from "@/lib/inventory";

const actual: Activo = {
  id: "ACT-0006",
  tipo: "NOTEBOOK",
  marca: "DELL",
  modelo: "VOSTRO 3401",
  serie: "9KM3L73",
  nInventario: "6",
  usuario: "YENNY SAAVEDRA",
  area: "CONTABILIDAD",
  ubicacion: "SANTIAGO",
  estado: "OPERATIVO",
  fechaEntrega: "",
  garantia: "",
  so: "",
  ram: "",
  disco: "",
  ip: "",
  mac: "",
  responsable: "MARCO",
  observaciones: "",
  empresa: "",
};

function setup() {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  qc.setQueryData(ACTIVOS_KEY, [actual]);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return wrapper;
}

describe("cada modificación avisa por correo", () => {
  beforeEach(() => avisar.mockClear());

  it("cambio de estado, con el valor anterior", async () => {
    const { result } = renderHook(() => useUpdateEstado(), { wrapper: setup() });
    await act(() => result.current.mutateAsync({ id: "ACT-0006", estado: "DAÑADO" }));
    await waitFor(() => expect(avisar).toHaveBeenCalledTimes(1));
    expect(avisar).toHaveBeenCalledWith("Cambio de estado en ACT-0006", [
      "OPERATIVO → DAÑADO",
      "ACT-0006 · NOTEBOOK DELL VOSTRO 3401",
      "Usuario: YENNY SAAVEDRA",
    ]);
  });

  it("cambio de usuario: solo los campos que cambian", async () => {
    const { result } = renderHook(() => useUpdateUsuario(), { wrapper: setup() });
    await act(() =>
      result.current.mutateAsync({
        id: "ACT-0006",
        usuario: "PEDRO SOTO",
        area: "CONTABILIDAD",
        responsable: "MARCO",
      }),
    );
    await waitFor(() => expect(avisar).toHaveBeenCalledTimes(1));
    expect(avisar.mock.calls[0]![1]).toEqual([
      "ACT-0006 · NOTEBOOK DELL VOSTRO 3401",
      "Usuario: YENNY SAAVEDRA → PEDRO SOTO",
    ]);
  });

  it("cambio de RAM y disco", async () => {
    const { result } = renderHook(() => useUpdateUsuario(), { wrapper: setup() });
    await act(() =>
      result.current.mutateAsync({
        id: "ACT-0006",
        usuario: "YENNY SAAVEDRA",
        area: "CONTABILIDAD",
        responsable: "MARCO",
        ram: "16",
        disco: "500",
      }),
    );
    await waitFor(() => expect(avisar).toHaveBeenCalledTimes(1));
    expect(avisar).toHaveBeenCalledWith("Cambio de RAM o disco en ACT-0006", [
      "ACT-0006 · NOTEBOOK DELL VOSTRO 3401",
      "RAM (GB): — → 16",
      "Disco (GB): — → 500",
    ]);
  });

  it("cambio de IP", async () => {
    const { result } = renderHook(() => useUpdateUsuario(), { wrapper: setup() });
    await act(() =>
      result.current.mutateAsync({
        id: "ACT-0006",
        usuario: "YENNY SAAVEDRA",
        area: "CONTABILIDAD",
        responsable: "MARCO",
        ip: "192.168.1.94",
      }),
    );
    await waitFor(() => expect(avisar).toHaveBeenCalledTimes(1));
    expect(avisar).toHaveBeenCalledWith("Cambio de IP en ACT-0006", [
      "ACT-0006 · NOTEBOOK DELL VOSTRO 3401",
      "IP: — → 192.168.1.94",
    ]);
  });

  it("eliminación, con los datos del equipo", async () => {
    const { result } = renderHook(() => useRemoveActivo(), { wrapper: setup() });
    await act(() => result.current.mutateAsync("ACT-0006"));
    await waitFor(() => expect(avisar).toHaveBeenCalledTimes(1));
    expect(avisar.mock.calls[0]![0]).toBe("Activo eliminado: ACT-0006");
  });

  it("carga masiva: un solo correo", async () => {
    const { result } = renderHook(() => useAgregarActivos(), { wrapper: setup() });
    await act(() =>
      result.current.mutateAsync([
        { id: "ACT-0400", tipo: "NOTEBOOK", marca: "DELL", modelo: "PRO 14" },
        { id: "ACT-0401", tipo: "PC", marca: "HP", modelo: "280" },
      ]),
    );
    expect(avisar).toHaveBeenCalledTimes(1);
    expect(avisar.mock.calls[0]![0]).toBe("2 equipos agregados al inventario");
  });

  it("devolución: un solo correo con el destino y estado de cada equipo", async () => {
    const { result } = renderHook(() => useRegistrarDevolucion(), { wrapper: setup() });
    await act(() =>
      result.current.mutateAsync({
        persona: "YENNY SAAVEDRA",
        cambios: [
          { id: "ACT-0006", usuario: "BACKUP INFORMATICA", area: "INFORMATICA", estado: "DAÑADO" },
        ],
      }),
    );
    expect(avisar).toHaveBeenCalledTimes(1);
    expect(avisar).toHaveBeenCalledWith("Devolución de YENNY SAAVEDRA: 1 equipo", [
      "ACT-0006 · NOTEBOOK DELL VOSTRO 3401 → BACKUP INFORMATICA · DAÑADO",
    ]);
  });
});
