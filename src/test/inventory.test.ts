import { describe, expect, it } from "vitest";
import { isCompanyEmail } from "@/lib/auth";
import { parseFecha, toInsert } from "@/lib/inventory";
import { slugEmpresa } from "@/routes/_authenticated/reportes";
import { formatFechaHora } from "@/routes/_authenticated/historial";

describe("fechas de la planilla", () => {
  it("mantiene las fechas AAAA-MM-DD", () => {
    expect(parseFecha("2026-11-02")).toBe("2026-11-02");
  });
  it("ordena bien las escritas mes-día-año", () => {
    expect(parseFecha("02-20-2025")).toBe("2025-02-20");
  });
  it("rechaza un día que no existe", () => {
    expect(parseFecha("31/06/2025")).toBeNull();
  });
  it("rechaza fechas mal escritas y vacías", () => {
    expect(parseFecha("02--07-025")).toBeNull();
    expect(parseFecha("")).toBeNull();
  });
  it("muestra fecha y hora del cambio", () => {
    expect(formatFechaHora("2026-11-20T16:41:00Z")).toMatch(/^\d{2}-\d{2}-2026 \d{2}:\d{2}$/);
    expect(formatFechaHora("sin fecha")).toBe("sin fecha");
  });
});

describe("acceso solo para correos de la empresa", () => {
  it("acepta @grupocabal.cl", () =>
    expect(isCompanyEmail("marco.almuna@grupocabal.cl")).toBe(true));
  it("rechaza otros dominios", () => expect(isCompanyEmail("alguien@gmail.com")).toBe(false));
  it("rechaza subdominios falsos", () =>
    expect(isCompanyEmail("x@grupocabal.cl.evil.com")).toBe(false));
});

describe("exportar por empresa", () => {
  it("genera un nombre de archivo seguro desde el nombre de la empresa", () => {
    expect(slugEmpresa("COMPAÑÍA DE COMBUSTIBLE CABAL S.A.")).toBe(
      "compania-de-combustible-cabal-s-a",
    );
    expect(slugEmpresa("VIS SPA")).toBe("vis-spa");
  });
});

describe("nuevo activo", () => {
  it("deja el ID vacío para que la base asigne el siguiente", () => {
    const r = toInsert({ fechaEntrega: "2026-01-02" } as never);
    expect(r.id).toBe("");
    expect(r.fecha_entrega).toBe("2026-01-02");
  });
});

import { prepararReemplazo, construirHoja } from "@/lib/importar";
describe("reemplazo de inventario", () => {
  it("conserva IDs y descarta duplicados", () => {
    const hoja = construirHoja(
      "x",
      [
        ["ID ACTIVO", "TIPO", "N° DE SERIE"],
        ["ACT-0001", "notebook", "A1"],
        ["ACT-0001", "monitor", "B2"],
        ["", "monitor", "A1"],
        ["", "monitor", "C3"],
      ],
      1,
    );
    const r = prepararReemplazo(hoja, { id: 0, tipo: 1, serie: 2 });
    expect(r.filas.map((f) => f.id)).toEqual(["ACT-0001", ""]);
    expect(r.duplicados).toBe(2);
  });
});

import { claveSerie, prepararFaltantes } from "@/lib/importar";
import type { Activo } from "@/lib/inventory";
describe("agregar faltantes", () => {
  it("las series de relleno no identifican un equipo", () => {
    expect(claveSerie("SIN INFORMACIÓN")).toBe("");
    expect(claveSerie("N/A")).toBe("");
    expect(claveSerie(" 9km3-l73")).toBe("9KM3L73");
  });

  it("dos IDs distintos con serie de relleno son dos equipos", () => {
    const hoja = construirHoja(
      "x",
      [
        ["ID ACTIVO", "TIPO", "N° DE SERIE"],
        ["ACT-0141", "impresora", "SIN INFORMACIÓN"],
        ["ACT-0147", "impresora", "SIN INFORMACIÓN"],
        ["ACT-0075", "ups", "N/A"],
        ["ACT-0076", "ups", "N/A"],
      ],
      1,
    );
    expect(prepararReemplazo(hoja, { id: 0, tipo: 1, serie: 2 }).filas.map((f) => f.id)).toEqual([
      "ACT-0141",
      "ACT-0147",
      "ACT-0075",
      "ACT-0076",
    ]);
  });

  it("devuelve solo los que faltan, con su ID, y avisa series repetidas", () => {
    const hoja = construirHoja(
      "x",
      [
        ["ID ACTIVO", "TIPO", "N° DE SERIE", "GARANTÍA"],
        ["ACT-0005", "notebook", "7F4NNB4", "SI"],
        ["ACT-0026", "notebook", "7F4NNB4", "SI"],
        ["ACT-0147", "impresora", "SIN INFORMACIÓN", ""],
        ["ACT-0200", "monitor", "ZZ9", ""],
      ],
      1,
    );
    const existentes = [
      { id: "ACT-0005", serie: "7F4NNB4" },
      { id: "ACT-0200", serie: "ZZ9" },
      { id: "ACT-0400", serie: "Q" },
    ].map((a) => ({ ...a, nInventario: "" }) as Activo);
    const r = prepararFaltantes(hoja, { id: 0, tipo: 1, serie: 2, garantia: 3 }, existentes, {
      "ACT-0026": "2027-01-29",
    });
    expect(r.filas.map((f) => f.id)).toEqual(["ACT-0026", "ACT-0147"]);
    expect(r.filas[0]!.garantia).toBe("2027-01-29");
    expect(r.filas[0]!.n_inventario).toBe("26");
    expect(r.serieRepetida).toEqual({ "ACT-0026": "ACT-0005" });
    expect(r.soloEnSistema).toEqual(["ACT-0400"]);
  });
});
