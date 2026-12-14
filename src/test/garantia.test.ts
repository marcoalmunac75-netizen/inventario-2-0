import { describe, expect, it } from "vitest";
import {
  diasHasta,
  estadoGarantia,
  leerTerminoGarantia,
  proponerGarantias,
  serieNormal,
  terminoGarantia,
} from "@/lib/garantia";

describe("leerTerminoGarantia", () => {
  it.each([
    ["VIGENTE ENERO 29, 2027", "2027-01-29"],
    ["EXPIRÓ AGOSTO 01, 2018", "2018-08-01"],
    ["EXPIRÓ ENERO 15,2022", "2022-01-15"],
    ["VIGENTE DICIEMBRE  6 , 2026", "2026-12-06"],
    // Errores reales de la planilla
    ["EXPIRÓ JULIO 23 . 2026", "2026-07-23"],
    ["VIGENTE 29 ENERO, 2027", "2027-01-29"],
    ["VIGENTE FENRERO 13, 2027", "2027-02-13"],
    ["VIGENTE DIEMBRE 2 , 2028", "2028-12-02"],
    ["EXPIRO  JUILIO 13. 2017", "2017-07-13"],
    ["EXPIRO NOVIEMBRE, 2024", "2024-11-30"],
    ["EXPIRO DICEMBRE ,2022", "2022-12-31"],
    ["2027-03-27", "2027-03-27"],
    ["27/03/2027", "2027-03-27"],
  ])("%s → %s", (texto, esperado) => {
    expect(leerTerminoGarantia(texto)).toBe(esperado);
  });

  it.each([
    "SIN INFORMACIÓN",
    "SIN INFORMACION",
    "BAJA",
    "",
    null,
    "NO TIENE GARANTIA",
    "SI",
    "FEBRERO 30, 2027",
  ])("sin fecha válida: %s", (texto) => {
    expect(leerTerminoGarantia(texto)).toBeNull();
  });
});

describe("estadoGarantia", () => {
  const hoy = "2026-12-14";
  it("clasifica por días restantes", () => {
    expect(estadoGarantia("2026-12-06", hoy)).toBe("vencida");
    expect(estadoGarantia("2026-12-14", hoy)).toBe("por-vencer");
    expect(estadoGarantia("2027-03-14", hoy)).toBe("por-vencer");
    expect(estadoGarantia("2027-03-15", hoy)).toBe("vigente");
    expect(estadoGarantia("SI", hoy)).toBe("sin-fecha");
  });
  it("cuenta días", () => {
    expect(diasHasta("2027-01-29", hoy)).toBe(46);
  });
});

describe("helpers", () => {
  it("solo acepta fechas AAAA-MM-DD como término", () => {
    expect(terminoGarantia(" 2027-01-29 ")).toBe("2027-01-29");
    expect(terminoGarantia("SI TIENE GARANTIA")).toBeNull();
  });
  it("normaliza series", () => {
    expect(serieNormal(" 9km3-l73")).toBe("9KM3L73");
  });
});

describe("proponerGarantias", () => {
  const grid = [
    ["INVENTARIO", "", "", ""],
    ["ID ACTIVO", "N° DE SERIE", "GARANTÍA", "TERMINO DE GARANTIA"],
    ["ACT-0005", "7F4NNB4", "SI TIENE GARANTIA", "VIGENTE ENERO 29, 2027"],
    ["ACT-0006", " 9KM3L73", "NO TIENE GARANTIA", "EXPIRÓ ENERO 15,2022"],
    ["ACT-0007", "SJX3244", "", "SIN INFORMACIÓN"],
    ["ACT-0008", "OTRASERIE", "", "EXPIRÓ MARZO 01, 2022"],
    ["ACT-0999", "X", "", "VIGENTE ENERO 1, 2030"],
    ["ACT-0998", "Y", "", "SIN INFORMACIÓN"],
    ["ACT-0010", "9F5RL94", "", "EXPIRÓ JUNIO 16, 2026"],
  ];
  const activos = [
    { id: "ACT-0005", serie: "7F4NNB4", garantia: "SI" },
    { id: "ACT-0006", serie: "9KM3L73", garantia: "NO" },
    { id: "ACT-0007", serie: "SJX3244", garantia: "" },
    { id: "ACT-0008", serie: "5CG923BW22", garantia: "" },
    { id: "ACT-0010", serie: "9F5RL94", garantia: "2026-06-16" },
  ];
  it("clasifica cada fila", () => {
    const r = proponerGarantias(
      [
        { nombre: "Resumen", grid: [["TOTAL"]] },
        { nombre: "Inventario TI", grid },
      ],
      activos,
    );
    expect(r?.hoja).toBe("Inventario TI");
    expect(Object.fromEntries(r!.propuestas.map((p) => [p.id, p.motivo]))).toEqual({
      "ACT-0005": "actualizar",
      "ACT-0006": "actualizar",
      "ACT-0007": "sin-fecha",
      "ACT-0008": "serie-distinta",
      "ACT-0999": "no-existe",
      "ACT-0998": "no-existe",
      "ACT-0010": "igual",
    });
    expect(r!.propuestas[0]!.fecha).toBe("2027-01-29");
    expect(r!.propuestas.find((p) => p.id === "ACT-0999")?.serieExcel).toBe("X");
  });
  it("null si ninguna hoja trae la columna", () => {
    expect(
      proponerGarantias([{ nombre: "x", grid: [["ID ACTIVO", "MARCA"]] }], activos),
    ).toBeNull();
  });
});
