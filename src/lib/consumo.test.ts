import { describe, expect, it } from "vitest";
import { consumoMes, diasDesde, paginasHastaDia, porDia, variacion } from "@/lib/consumo";

const d = (ip: string, dia: string, paginas: number, contador_final: number) => ({
  ip,
  dia,
  paginas,
  contador_final,
});

const DIARIAS = [
  d("a", "2026-10-30", 50, 1000),
  d("a", "2026-10-31", 40, 1040),
  d("a", "2026-11-03", 100, 1150),
  d("a", "2026-11-28", 80, 1600),
  d("a", "2026-12-01", 30, 1640),
  d("a", "2026-12-16", 60, 1900),
  d("b", "2026-12-10", 25, 525),
  d("b", "2026-12-11", 35, 560),
];

describe("consumoMes", () => {
  it("usa la diferencia de contadores con el último dato del mes anterior", () => {
    expect(consumoMes(DIARIAS, "a", "2026-11")).toEqual({
      ip: "a",
      paginas: 560,
      parcial: false,
      diasConDatos: 2,
    });
    expect(consumoMes(DIARIAS, "a", "2026-12")).toEqual({
      ip: "a",
      paginas: 300,
      parcial: false,
      diasConDatos: 2,
    });
  });
  it("si el monitoreo empezó en el mes, suma lo registrado y lo marca parcial", () => {
    expect(consumoMes(DIARIAS, "b", "2026-12")).toEqual({
      ip: "b",
      paginas: 60,
      parcial: true,
      diasConDatos: 2,
    });
    expect(consumoMes(DIARIAS, "a", "2026-10")).toMatchObject({ paginas: 90, parcial: true });
  });
  it("si el contador bajó (impresora reemplazada) no da negativo", () => {
    const r = consumoMes(
      [d("c", "2026-11-30", 10, 9000), d("c", "2026-12-05", 20, 120)],
      "c",
      "2026-12",
    );
    expect(r).toMatchObject({ paginas: 20, parcial: true });
  });
  it("sin datos en el mes devuelve null", () => {
    expect(consumoMes(DIARIAS, "b", "2026-11")).toBeNull();
  });
});

describe("auxiliares", () => {
  it("suma por día todas las impresoras", () => {
    expect(porDia([...DIARIAS, d("b", "2026-12-16", 5, 565)], "2026-12")).toEqual([
      { dia: "2026-12-01", paginas: 30 },
      { dia: "2026-12-10", paginas: 25 },
      { dia: "2026-12-11", paginas: 35 },
      { dia: "2026-12-16", paginas: 65 },
    ]);
  });
  it("variación porcentual y días a pedir", () => {
    expect(variacion(120, 100)).toBe(20);
    expect(variacion(50, 0)).toBeNull();
    expect(variacion(50, null)).toBeNull();
    expect(diasDesde("2026-12", new Date(2026, 11, 17, 12))).toBe(18);
    expect(diasDesde("2020-01", new Date(2026, 11, 17))).toBe(400);
  });
});

describe("mes en curso", () => {
  it("suma el mes anterior solo hasta el mismo día", () => {
    expect(paginasHastaDia(DIARIAS, "a", "2026-11", 16)).toBe(100);
    expect(paginasHastaDia(DIARIAS, "a", "2026-11", 30)).toBe(180);
  });
});
