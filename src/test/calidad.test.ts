import { describe, expect, it } from "vitest";
import {
  agruparPorActivo,
  ipEstandar,
  modeloIgualMarca,
  revisarCalidad,
  seriesRepetidas,
  sinDato,
} from "@/lib/calidad";
import type { Activo } from "@/lib/inventory";

const base: Activo = {
  id: "ACT-0001",
  tipo: "NOTEBOOK",
  marca: "DELL",
  modelo: "LATITUDE 3440",
  serie: "ABC",
  nInventario: "1",
  usuario: "ANA",
  area: "TI",
  ubicacion: "SANTIAGO",
  estado: "OPERATIVO",
  fechaEntrega: "2025-01-01",
  garantia: "2027-01-01",
  so: "WINDOWS 11",
  ram: "16",
  disco: "500",
  ip: "10.0.0.1",
  mac: "AA",
  responsable: "ANA",
  observaciones: "",
  empresa: "CABAL SERVICIOS SPA",
};
const act = (x: Partial<Activo>): Activo => ({ ...base, ...x });

describe("sinDato", () => {
  it.each(["", "  ", "SIN INFORMACIÓN", "sin informacion", "SIN OBSERVACIONES", "N/A", "-"])(
    "vacío: %s",
    (v) => {
      expect(sinDato(v)).toBe(true);
    },
  );
  it.each(["WINDOWS 11", "NO TIENE GARANTIA", "SI", "0"])("con dato: %s", (v) => {
    expect(sinDato(v)).toBe(false);
  });
});

describe("IP mal escrita", () => {
  it.each([
    ["192192192205", "192.192.192.205"],
    ["192,192,192,205", "192.192.192.205"],
    ["192-168.1.94", "192.168.1.94"],
    ["10.0.0.1", "10.0.0.1"],
    ["192,168.0.333", null],
    ["1.92192E+11", null],
    ["19216801", null],
    ["10.0.0.1 / 10.0.0.2", null],
  ])("%s", (v, esperado) => {
    expect(ipEstandar(v)).toBe(esperado);
  });
  it("se propone como corrección del campo ip y viene marcada", () => {
    expect(revisarCalidad([act({ ip: "192192192205" })])).toEqual([
      {
        id: "ACT-0001",
        campo: "ip",
        antes: "192192192205",
        despues: "192.192.192.205",
        regla: "ip",
      },
    ]);
  });
});

describe("revisarCalidad", () => {
  it("un activo limpio no propone nada", () => {
    expect(revisarCalidad([base])).toEqual([]);
  });

  it("corrige espacios, relleno, catálogo, mayúsculas y marca en modelo", () => {
    const r = revisarCalidad([
      act({
        so: "WINDOWS  11",
        ip: "SIN INFORMACION",
        estado: "NUEVO",
        empresa: "COMPAÑÍA  DE COMBUSTIBLE  CABAL S.A.",
        area: " contabilidad",
        marca: "HP",
        modelo: "HP 240 G7 ",
      }),
    ]);
    const por = Object.fromEntries(r.map((c) => [c.campo, [c.despues, c.regla]]));
    expect(por).toEqual({
      so: ["WINDOWS 11", "espacios"],
      ip: ["SIN INFORMACIÓN", "relleno"],
      estado: ["EQUIPO NUEVO", "catalogo"],
      empresa: ["COMPAÑÍA DE COMBUSTIBLE CABAL S.A.", "espacios"],
      area: ["CONTABILIDAD", "mayusculas"],
      modelo: ["240 G7", "marca-en-modelo"],
    });
  });

  it("corrige el sistema operativo mal escrito", () => {
    const r = revisarCalidad([
      act({ so: "WINSOWS 11" }),
      act({ id: "B", so: "WINDOWS SERVER 016" }),
      act({ id: "C", so: "DMS 7.1" }),
    ]);
    expect(r.map((c) => [c.id, c.despues, c.regla])).toEqual([
      ["ACT-0001", "WINDOWS 11", "catalogo"],
      ["B", "WINDOWS SERVER 2016", "catalogo"],
    ]);
  });

  it("no toca el ID, ni N/A, ni el relleno ya correcto", () => {
    expect(revisarCalidad([act({ id: "ACT-0132 ", serie: "N/A", ip: "SIN INFORMACIÓN" })])).toEqual(
      [],
    );
  });

  it("no deja restos de razón social como modelo", () => {
    expect(revisarCalidad([act({ marca: "HP", modelo: "HP INC" })])).toEqual([]);
  });

  it("no deja el modelo vacío si es igual a la marca", () => {
    expect(revisarCalidad([act({ marca: "LG", modelo: "LG" })])).toEqual([]);
  });
});

describe("para revisar a mano", () => {
  it("series repetidas ignoran el relleno", () => {
    const g = seriesRepetidas([
      act({ id: "A", serie: "7F4NNB4" }),
      act({ id: "B", serie: " 7f4-nnb4" }),
      act({ id: "C", serie: "SIN INFORMACIÓN" }),
      act({ id: "D", serie: "SIN INFORMACIÓN" }),
    ]);
    expect(g.map((x) => x.map((a) => a.id))).toEqual([["A", "B"]]);
  });
  it("modelo igual a la marca", () => {
    expect(modeloIgualMarca([act({ marca: "LG", modelo: "lg" }), base]).map((a) => a.id)).toEqual([
      "ACT-0001",
    ]);
  });
  it("agrupa por activo con nombres de columna", () => {
    expect(
      agruparPorActivo([
        { id: "A", campo: "fechaEntrega", antes: "", despues: "x", regla: "espacios" },
        { id: "A", campo: "so", antes: "", despues: "y", regla: "espacios" },
      ]),
    ).toEqual([{ id: "A", cambios: { fecha_entrega: "x", so: "y" } }]);
  });
});

describe("estado PRÉSTAMO", () => {
  it("lleva las variantes escritas a mano al valor estándar", () => {
    for (const v of ["prestamo", "EN PRESTAMO", "Prestado"]) {
      const r = revisarCalidad([act({ estado: v })]);
      expect(r.find((c) => c.campo === "estado")?.despues).toBe("PRÉSTAMO");
    }
    expect(revisarCalidad([act({ estado: "PRÉSTAMO" })])).toEqual([]);
  });
});

describe("tipo SERVIDOR", () => {
  it("lleva SERVER y SERVIDORES al valor estándar", () => {
    for (const v of ["server", "Servidores"]) {
      const r = revisarCalidad([act({ tipo: v })]);
      expect(r.find((c) => c.campo === "tipo")?.despues).toBe("SERVIDOR");
    }
  });
});
