import { describe, expect, it } from "vitest";
import { buscarContratos, costoMensual, estadoLeasing, formatMonto, hojasLeasing, leerMonto, type Contrato } from "@/lib/leasing";

const HOY = "2026-12-23";
const c = (x: Partial<Contrato>): Contrato => ({
  id: 1, proveedor: "BANCO X", numero: "1", empresa: "", inicio: "2025-01-01", termino: "2028-01-01", cuota: 100, moneda: "CLP",
  opcion: "POR DEFINIR", observaciones: "", equipos: [], ...x,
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
    c({ cuota: 1000 }), c({ cuota: 500 }), c({ cuota: 0.1, moneda: "UF" }), c({ cuota: 0.2, moneda: "UF" }),
    c({ cuota: 9999, termino: "2026-01-01" }), c({ cuota: 9999, inicio: "2027-06-01" }),
  ];
  expect(costoMensual(list, HOY)).toEqual([{ moneda: "CLP", total: 1500 }, { moneda: "UF", total: 0.3 }]);
});

describe("montos", () => {
  it.each([["1.250.000", 1250000], ["1250000", 1250000], ["$ 12,5", 12.5], ["12.50", 12.5], ["1.234,56", 1234.56], ["0", 0], ["", null], ["abc", null], ["-5", null], ["1,2,3", null]])("%s", (v, n) => {
    expect(leerMonto(v)).toBe(n);
  });
  it("formato", () => {
    expect(formatMonto(1250000, "CLP")).toBe("$1.250.000");
    expect(formatMonto(1234.5, "UF")).toBe("UF 1.234,50");
    expect(formatMonto(99, "USD")).toBe("US$ 99,00");
  });
});

it("busca en los equipos y arma el Excel con fechas reales", () => {
  const eq = { tipo: "NOTEBOOK", marca: "DELL", modelo: "PRO", serie: "ABC1", usuario: "ROCÍO", area: "TI", ubicacion: "SANTIAGO" };
  const list = [c({ equipos: [eq] }), c({ id: 2, proveedor: "OTRO" })];
  expect(buscarContratos(list, "rocio").map((x) => x.id)).toEqual([1]);
  const h = hojasLeasing(list, HOY);
  expect(h.Contratos[1]![3]).toEqual({ fecha: 45658 });
  expect(h.Equipos).toHaveLength(2);
});
