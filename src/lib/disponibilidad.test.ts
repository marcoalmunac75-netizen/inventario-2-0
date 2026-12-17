import { describe, expect, it } from "vitest";
import {
  calcular,
  episodios,
  motivos,
  tipoAlerta,
  type LecturaProblema,
} from "@/lib/disponibilidad";

const t = (dia: number, h: number, m: number) =>
  new Date(Date.UTC(2026, 11, dia, h, m)).toISOString();
const p = (leido_at: string, x: Partial<LecturaProblema> = {}): LecturaProblema => ({
  leido_at,
  ip: "a",
  nombre: "Piso 1",
  responde: true,
  estado: "advertencia",
  errores: [],
  ...x,
});

describe("episodios", () => {
  it("une lecturas seguidas y separa cuando hay un hueco", () => {
    const e = episodios([t(1, 10, 0), t(1, 10, 5), t(1, 10, 10), t(1, 12, 0), t(1, 12, 5)]);
    expect(e).toEqual([
      { inicio: t(1, 10, 0), fin: t(1, 10, 10), minutos: 15 },
      { inicio: t(1, 12, 0), fin: t(1, 12, 5), minutos: 10 },
    ]);
    expect(episodios([])).toEqual([]);
  });
});

describe("tipoAlerta", () => {
  it("clasifica los errores del agente", () => {
    expect(tipoAlerta("Atasco de papel")).toBe("atasco");
    expect(tipoAlerta("Sin papel")).toBe("papel");
    expect(tipoAlerta("Bandeja de entrada vacía")).toBe("papel");
    expect(tipoAlerta("Tóner bajo")).toBe("toner");
    expect(tipoAlerta("Puerta abierta")).toBe("puerta");
    expect(tipoAlerta("Requiere servicio técnico")).toBe("servicio");
    expect(tipoAlerta("Mantención preventiva vencida")).toBe("servicio");
    expect(tipoAlerta("Bandeja de salida llena")).toBe("otro");
  });
});

describe("calcular", () => {
  it("suma horas caídas, cuenta incidentes y calcula la disponibilidad", () => {
    const caida = Array.from({ length: 24 }, (_, i) =>
      p(t(2, 8, 0 + i * 5 - (i >= 12 ? 60 : 0)).replace(/T08/, i >= 12 ? "T09" : "T08"), {
        responde: false,
        estado: "sin-respuesta",
      }),
    );
    const atascos = [
      p(t(3, 10, 0), { errores: ["Atasco de papel"] }),
      p(t(3, 10, 5), { errores: ["Atasco de papel", "Tóner bajo"] }),
      p(t(4, 15, 0), { errores: ["Atasco de papel"] }),
      p(t(4, 15, 0), { ip: "otra", errores: ["Atasco de papel"] }),
    ];
    // 2 horas de caída sobre 100 horas monitoreadas (1200 lecturas de 5 min)
    const d = calcular("a", "Piso 1", 1200, [...caida, ...atascos]);
    expect(d.horasCaida).toBe(2);
    expect(d.caidas).toHaveLength(1);
    expect(d.disponibilidad).toBe(98);
    expect(d.incidentes.atasco).toBe(2);
    expect(d.incidentes.toner).toBe(1);
    expect(d.revisar).toBe(false);
  });
  it("recomienda revisión por baja disponibilidad, caídas, atascos o servicio técnico", () => {
    const d = calcular("a", "x", 100, [
      ...[1, 2, 3, 4, 5].map((dia) => p(t(dia, 9, 0), { responde: false })),
      p(t(9, 9, 0), { errores: ["Requiere servicio técnico"] }),
    ]);
    expect(d.revisar).toBe(true);
    expect(motivos(d)).toEqual(["disponibilidad 95%", "5 caídas", "pidió servicio técnico"]);
    expect(calcular("b", "y", 0, []).disponibilidad).toBeNull();
  });
});
