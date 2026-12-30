import { describe, expect, it } from "vitest";
import {
  buscarContratos,
  calendarioCuotas,
  costoMensual,
  cuotaPesos,
  cuotasPorAnio,
  errorArchivo,
  formatPeso,
  formatValorUf,
  rutaArchivo,
  textoCuotas,
  estadoCuotas,
  estadoLeasing,
  formatMonto,
  hojasLeasing,
  leerMonto,
  montoCuotas,
  type Contrato,
} from "@/lib/leasing";

const HOY = "2026-12-23";
const c = (x: Partial<Contrato>): Contrato => ({
  id: 1,
  proveedor: "BANCO X",
  numero: "1",
  empresa: "",
  inicio: "2025-01-01",
  termino: "2028-01-01",
  cuota: 100,
  moneda: "CLP",
  valor_uf: null,
  cuotas: null,
  primera_cuota: null,
  opcion: "POR DEFINIR",
  observaciones: "",
  equipos: [],
  archivos: [],
  ...x,
});

it.each([
  ["2025-01-01", "2026-12-22", "vencido"],
  ["2025-01-01", "2026-12-23", "por-vencer"],
  ["2025-01-01", "2027-03-23", "por-vencer"],
  ["2025-01-01", "2027-03-24", "vigente"],
  ["2027-01-01", "2027-02-01", "por-iniciar"],
])("estado %s a %s: %s", (inicio, termino, e) => {
  expect(estadoLeasing({ inicio, termino }, HOY)).toBe(e);
});

it("suma por moneda solo lo que está en curso", () => {
  const list = [
    c({ cuota: 1000 }),
    c({ cuota: 500 }),
    c({ cuota: 0.1, moneda: "UF" }),
    c({ cuota: 0.2, moneda: "UF" }),
    c({ cuota: 9999, termino: "2026-01-01" }),
    c({ cuota: 9999, inicio: "2027-06-01" }),
  ];
  expect(costoMensual(list, HOY)).toEqual([
    { moneda: "CLP", total: 1500 },
    { moneda: "UF", total: 0.3 },
  ]);
});

it("la UF fija deja la cuota constante en pesos y la suma con los pesos", () => {
  const u = c({ cuota: 45.5, moneda: "UF", valor_uf: 39500.25 });
  expect(cuotaPesos(u)).toBe(1797261);
  expect(formatValorUf(39500.25)).toBe("$39.500,25");
  expect(cuotaPesos(c({ cuota: 10, moneda: "UF" }))).toBeNull();
  expect(cuotaPesos(c({ cuota: 10, moneda: "USD" }))).toBeNull();
  expect(costoMensual([u, c({ cuota: 1000 }), c({ cuota: 2, moneda: "UF" })], HOY)).toEqual([
    { moneda: "CLP", total: 1798261 },
    { moneda: "UF", total: 2 },
  ]);
});

describe("cuotas", () => {
  const p = (hoy: string, x: Partial<Contrato> = {}) =>
    estadoCuotas(c({ inicio: "2026-12-23", termino: "2030-12-31", cuotas: 48, ...x }), hoy);
  it.each([
    ["2026-12-23", "Cuota 1 de 48"],
    ["2026-12-31", "Cuota 1 de 48"],
    ["2027-01-01", "Cuota 2 de 48"],
    ["2030-11-30", "Cuota 48 de 48"],
    ["2030-12-01", "48 cuotas completas"],
    ["2026-11-30", "48 cuotas, desde 23-12-2026"],
  ])("%s: %s", (hoy, t) => {
    expect(textoCuotas(p(hoy)!)).toBe(t);
  });
  it("con otra fecha de primera cuota", () => {
    const e = p("2026-12-23", { primera_cuota: "2027-01-31" })!;
    expect([e.actual, e.ultima]).toEqual([0, "2030-12-31"]);
    expect(
      calendarioCuotas(e)
        .slice(0, 3)
        .map((q) => q.fecha),
    ).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(calendarioCuotas(e)).toHaveLength(48);
  });
  it("resumen por año y montos", () => {
    const e = p("2026-12-23", { primera_cuota: "2027-01-23" })!;
    expect(cuotasPorAnio(e)).toEqual([
      { anio: "2027", desde: 1, hasta: 12 },
      { anio: "2028", desde: 13, hasta: 24 },
      { anio: "2029", desde: 25, hasta: 36 },
      { anio: "2030", desde: 37, hasta: 48 },
    ]);
    expect(montoCuotas(c({ cuota: 94000 }), 48)).toBe("$4.512.000");
    expect(montoCuotas(c({ cuota: 1.5, moneda: "UF" }), 48)).toBe("UF 72,00");
  });
  it("sin número de cuotas no se muestra nada", () => {
    expect(p("2026-12-23", { cuotas: null })).toBeNull();
  });
});

describe("montos", () => {
  it.each([
    ["1.250.000", 1250000],
    ["1250000", 1250000],
    ["$ 12,5", 12.5],
    ["12.50", 12.5],
    ["1.234,56", 1234.56],
    ["0", 0],
    ["", null],
    ["abc", null],
    ["-5", null],
    ["1,2,3", null],
  ])("%s", (v, n) => {
    expect(leerMonto(v)).toBe(n);
  });
  it("formato", () => {
    expect(formatMonto(1250000, "CLP")).toBe("$1.250.000");
    expect(formatMonto(1234.5, "UF")).toBe("UF 1.234,50");
    expect(formatMonto(99, "USD")).toBe("US$ 99,00");
  });
});

it("archivos: ruta segura, límite de tamaño y peso legible", () => {
  expect(rutaArchivo(7, "Contrato Año 2026 (firmado).PDF", "u")).toBe("7/u.pdf");
  expect(rutaArchivo(7, "../sin extensión", "u")).toBe("7/u");
  expect(errorArchivo({ name: "a.pdf", size: 20 * 1024 * 1024 })).toBeNull();
  expect(errorArchivo({ name: "a.pdf", size: 20 * 1024 * 1024 + 1 })).toContain("máximo es 20 MB");
  expect(errorArchivo({ name: "a.pdf", size: 0 })).toContain("vacío");
  expect([formatPeso(300), formatPeso(1.5 * 1024 * 1024)]).toEqual(["1 KB", "1,5 MB"]);
});

it("busca en los equipos y arma el Excel con fechas reales", () => {
  const eq = {
    tipo: "NOTEBOOK",
    marca: "DELL",
    modelo: "PRO",
    serie: "ABC1",
    empresa: "VIS SPA",
    garantia: "2029-12-31",
    usuario: "ROCÍO",
    area: "TI",
    ubicacion: "SANTIAGO",
  };
  const list = [c({ equipos: [eq] }), c({ id: 2, proveedor: "OTRO" })];
  expect(buscarContratos(list, "rocio").map((x) => x.id)).toEqual([1]);
  const h = hojasLeasing(list, HOY);
  expect(h.Contratos[1]![3]).toEqual({ fecha: 45658 });
  expect(h.Equipos).toHaveLength(2);
});
