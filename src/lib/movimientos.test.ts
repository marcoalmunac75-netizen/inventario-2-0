import { describe, expect, it } from "vitest";
import type { Evento } from "@/lib/eventos";
import {
  clasificar,
  idsMasivos,
  mesAnterior,
  mesSiguiente,
  nombreMes,
  rangoMes,
  resumir,
} from "@/lib/movimientos";

let n = 0;
const ev = (p: Partial<Evento>): Evento => ({
  id: ++n,
  activo_id: "ACT-0001",
  tipo_evento: "cambio",
  campo: "",
  valor_anterior: "",
  valor_nuevo: "",
  usuario_email: "marco.almuna@grupocabal.cl",
  creado_at: "2026-12-10T14:00:00Z",
  ...p,
});

describe("clasificar", () => {
  it("reconoce cada tipo de movimiento", () => {
    expect(clasificar(ev({ tipo_evento: "alta" }))).toBe("alta");
    expect(clasificar(ev({ tipo_evento: "baja" }))).toBe("baja");
    expect(
      clasificar(ev({ campo: "estado", valor_anterior: "OPERATIVO", valor_nuevo: "BAJA" })),
    ).toBe("baja");
    expect(
      clasificar(ev({ campo: "estado", valor_anterior: "EN BODEGA", valor_nuevo: "PRÉSTAMO" })),
    ).toBe("prestamo");
    expect(
      clasificar(ev({ campo: "estado", valor_anterior: "PRESTAMO", valor_nuevo: "EN BODEGA" })),
    ).toBe("fin-prestamo");
    expect(
      clasificar(ev({ campo: "estado", valor_anterior: "OPERATIVO", valor_nuevo: "DAÑADO" })),
    ).toBe("danado");
    expect(
      clasificar(ev({ campo: "estado", valor_anterior: "EN BODEGA", valor_nuevo: "OPERATIVO" })),
    ).toBe("otro");
    expect(clasificar(ev({ campo: "usuario", valor_anterior: "ANA", valor_nuevo: "PEDRO" }))).toBe(
      "usuario",
    );
    expect(clasificar(ev({ campo: "ubicacion" }))).toBe("traslado");
    expect(clasificar(ev({ campo: "area" }))).toBe("otro");
  });
});

describe("cargas masivas", () => {
  it("separa las altas hechas de a muchas en el mismo minuto", () => {
    const carga = Array.from({ length: 25 }, (_, i) =>
      ev({
        tipo_evento: "alta",
        activo_id: `ACT-${i}`,
        creado_at: `2026-12-01T10:15:${String(i).padStart(2, "0")}Z`,
      }),
    );
    const sueltas = [ev({ tipo_evento: "alta", creado_at: "2026-12-05T09:00:00Z" })];
    expect(idsMasivos([...carga, ...sueltas]).size).toBe(25);
    const r = resumir([...carga, ...sueltas, ev({ campo: "usuario", activo_id: "ACT-0001" })]);
    expect(r.masivas).toEqual({ altas: 25, bajas: 0 });
    expect(r.porCategoria.alta).toBe(1);
    expect(r.porCategoria.usuario).toBe(1);
    expect(r.total).toBe(2);
    expect(r.equipos).toBe(1);
    expect(r.porPersona).toEqual([["marco.almuna@grupocabal.cl", 2]]);
  });
});

describe("meses", () => {
  it("calcula rangos y meses vecinos", () => {
    const r = rangoMes("2026-12");
    expect(new Date(r.desde).getDate()).toBe(1);
    expect(new Date(r.hasta).getMonth()).toBe(0);
    expect(mesAnterior("2026-01")).toBe("2025-12");
    expect(mesSiguiente("2026-12")).toBe("2027-01");
    expect(nombreMes("2026-12")).toBe("diciembre 2026");
    expect(nombreMes("2026-11", false)).toBe("noviembre");
  });
});
