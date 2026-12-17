import { describe, expect, it } from "vitest";
import { edadDe, grupo, resumir, tramoDe } from "@/lib/antiguedad";
import type { Activo } from "@/lib/inventory";

const act = (p: Partial<Activo>): Activo => ({
  id: "ACT-0001",
  tipo: "NOTEBOOK",
  marca: "DELL",
  modelo: "",
  serie: "",
  nInventario: "",
  usuario: "",
  area: "TI",
  ubicacion: "",
  estado: "OPERATIVO",
  fechaEntrega: "",
  garantia: "",
  so: "",
  ram: "",
  disco: "",
  ip: "",
  mac: "",
  responsable: "",
  observaciones: "",
  empresa: "VIS SPA",
  ...p,
});
const HOY = "2026-12-17";

describe("edadDe", () => {
  it("estima la compra con el término de garantía menos los años de garantía", () => {
    expect(edadDe(act({ garantia: "2024-06-30" }), 3, HOY)).toMatchObject({
      compra: "2021-06-30",
      base: "garantia",
      anios: 5.5,
    });
    expect(edadDe(act({ garantia: "2024-06-30" }), 1, HOY)).toMatchObject({
      compra: "2023-06-30",
      anios: 3.5,
    });
  });
  it("lee garantías escritas como en la planilla", () => {
    expect(edadDe(act({ garantia: "VIGENTE ENERO 29, 2027" }), 3, HOY)).toMatchObject({
      compra: "2024-01-29",
      anios: 2.9,
    });
  });
  it("una compra estimada en el futuro cuenta como 0 años", () => {
    expect(edadDe(act({ garantia: "2030-05-01" }), 3, HOY).anios).toBe(0);
  });
  it("sin garantía usa la fecha de entrega, aun en formato dd/mm/aaaa", () => {
    expect(edadDe(act({ fechaEntrega: "2025-01-10" }), 3, HOY)).toMatchObject({
      base: "entrega",
      anios: 1.9,
    });
    expect(edadDe(act({ fechaEntrega: "15/03/2022" }), 3, HOY)).toMatchObject({
      compra: "2022-03-15",
      base: "entrega",
    });
  });
  it("sin fechas o con textos queda sin fecha", () => {
    expect(edadDe(act({ garantia: "SI", fechaEntrega: "SIN INFORMACIÓN" }), 3, HOY)).toMatchObject({
      compra: null,
      anios: null,
    });
    expect(edadDe(act({ fechaEntrega: "2027-01-01" }), 3, HOY).anios).toBeNull();
  });
  it("29 de febrero no rompe la resta de años", () => {
    expect(edadDe(act({ garantia: "2028-02-29" }), 3, HOY).compra).toBe("2025-02-28");
  });
});

describe("tramos y grupos", () => {
  it("clasifica por tramos", () => {
    expect([1.9, 2, 3.9, 4, 6, null].map(tramoDe)).toEqual([
      "0-2",
      "2-4",
      "2-4",
      "4-6",
      "6+",
      "sin-fecha",
    ]);
  });
  it("resume por empresa con promedio y equipos que cumplieron vida útil", () => {
    const es = [
      edadDe(act({ empresa: "VIS SPA", garantia: "2020-01-01" }), 3, HOY),
      edadDe(act({ empresa: "VIS SPA", fechaEntrega: "2026-01-01" }), 3, HOY),
      edadDe(act({ empresa: "VIS SPA" }), 3, HOY),
      edadDe(act({ empresa: "", garantia: "2027-01-01" }), 3, HOY),
    ];
    const r = resumir(es, (e) => e.activo.empresa);
    expect(r[0]).toMatchObject({
      nombre: "VIS SPA",
      total: 3,
      conFecha: 2,
      cumplidos: 1,
      promedio: 5.5,
    });
    expect(r[0]!.tramos).toEqual({ "0-2": 1, "2-4": 0, "4-6": 0, "6+": 1, "sin-fecha": 1 });
    expect(r[1]).toMatchObject({ nombre: "SIN INFORMACIÓN", total: 1 });
    expect(grupo("x", []).promedio).toBeNull();
  });
});
