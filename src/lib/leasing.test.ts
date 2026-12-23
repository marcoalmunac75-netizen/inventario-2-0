import { describe, expect, it } from "vitest";
import {
  buscarContratos,
  costoMensual,
  cuotaPesos,
  errorArchivo,
  formatPeso,
  formatValorUf,
  rutaArchivo,
  estadoLeasing,
  formatMonto,
  hojasLeasing,
  leerMonto,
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
