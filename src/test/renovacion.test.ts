import { describe, expect, it } from "vitest";
import { evaluar, planRenovacion, ramGb, soEstandar, versionWindows } from "@/lib/renovacion";
import type { Activo } from "@/lib/inventory";

const base: Activo = {
  id: "ACT-0001",
  tipo: "NOTEBOOK",
  marca: "DELL",
  modelo: "X",
  serie: "S",
  nInventario: "1",
  usuario: "ANA",
  area: "TI",
  ubicacion: "SANTIAGO",
  estado: "OPERATIVO",
  fechaEntrega: "",
  garantia: "2027-06-01",
  so: "WINDOWS 11",
  ram: "16",
  disco: "500",
  ip: "",
  mac: "",
  responsable: "",
  observaciones: "",
  empresa: "",
};
const act = (x: Partial<Activo>): Activo => ({ ...base, ...x });
const HOY = "2026-12-15";

describe("sistema operativo", () => {
  it.each([
    ["WINDOWS 11", "WINDOWS 11"],
    ["WINDOWS  11", "WINDOWS 11"],
    ["WINDOWS11", "WINDOWS 11"],
    ["WINSOWS 11", "WINDOWS 11"],
    ["WIDOWS 11", "WINDOWS 11"],
    ["windows  10", "WINDOWS 10"],
    ["WINDOWS SERVER 016", "WINDOWS SERVER 2016"],
    ["WINDOWS SERVER 2019", "WINDOWS SERVER 2019"],
  ])("%s → %s", (v, e) => expect(soEstandar(v)).toBe(e));
  it.each(["SIN INFORMACIÓN", "DMS 7.1", "SUSE LINUX ENTERPRISE", ""])("no es Windows: %s", (v) =>
    expect(versionWindows(v)).toBeNull(),
  );
});

it("lee la RAM", () => {
  expect(ramGb("16")).toBe(16);
  expect(ramGb("8 GB")).toBe(8);
  expect(ramGb("SIN INFORMACIÓN")).toBeNull();
  expect(ramGb("256")).toBeNull();
});

describe("evaluar", () => {
  it("equipo al día", () => {
    const e = evaluar(base, HOY);
    expect(e.prioridad).toBe("al-dia");
    expect(e.motivos).toEqual([]);
  });
  it("Windows 10 + garantía vencida hace años = urgente", () => {
    const e = evaluar(act({ so: "WINDOWS 10", garantia: "2020-03-01" }), HOY);
    expect(e.prioridad).toBe("urgente");
    expect(e.puntos).toBe(70);
    expect(e.motivos.map((m) => m.texto)).toEqual([
      "Windows 10 sin soporte de seguridad",
      "Garantía vencida hace 6 años",
    ]);
  });
  it("garantía vencida hace 3 años y 8 GB = planificar", () => {
    const e = evaluar(act({ garantia: "2023-10-01", ram: "8" }), HOY);
    expect(e.puntos).toBe(25);
    expect(e.prioridad).toBe("planificar");
  });
  it("marca los que ya están en cambio", () => {
    expect(evaluar(act({ estado: "GESTION CAMBIO DE EQUIPO" }), HOY).enProceso).toBe(true);
  });
  it("servidor 2012 sin soporte; 2019 no", () => {
    expect(evaluar(act({ tipo: "SERVIDOR", so: "WINDOWS SERVER 2012" }), HOY).puntos).toBe(40);
    expect(evaluar(act({ tipo: "SERVIDOR", so: "WINDOWS SERVER 2019" }), HOY).puntos).toBe(0);
  });
});

it("plan: solo computadores vigentes, ordenados por puntos", () => {
  const p = planRenovacion(
    [
      act({ id: "A" }),
      act({ id: "B", so: "WINDOWS 10" }),
      act({ id: "C", tipo: "MONITOR", so: "WINDOWS 10" }),
      act({ id: "D", estado: "BAJA", so: "WINDOWS 10" }),
      act({ id: "E", estado: "DAÑADO", so: "WINDOWS 10" }),
    ],
    HOY,
  );
  expect(p.map((e) => e.activo.id)).toEqual(["E", "B", "A"]);
});
