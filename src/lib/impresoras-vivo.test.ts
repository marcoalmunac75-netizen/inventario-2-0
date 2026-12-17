import { describe, expect, it } from "vitest";
import type { Activo } from "@/lib/inventory";
import {
  activoDe,
  alertasDe,
  estadoVivo,
  controlSerie,
  faltaActivar,
  macDistinta,
  normMac,
  haceTexto,
  ordenar,
  paginasDe,
  toners,
  type LecturaImpresora,
} from "@/lib/impresoras-vivo";

const ahora = new Date(2026, 11, 16, 14, 0);
const hace = (min: number) => new Date(ahora.getTime() - min * 60_000).toISOString();

const lectura = (p: Partial<LecturaImpresora>): LecturaImpresora => ({
  id: 1,
  agente: "Central",
  leido_at: hace(3),
  ip: "192.168.1.144",
  nombre: "1 Piso Comercial CBBL",
  serie: "3206X466438",
  mac: "58:38:79:C5:9C:42",
  modelo: "RICOH IM 550F",
  responde: true,
  estado: "en-linea",
  contador_total: 1000,
  contadores: {},
  toner: [
    { nombre: "Black Toner", pct: 40 },
    { nombre: "Waste Toner Bottle", pct: null },
  ],
  errores: [],
  ...p,
});

const activo = (id: string, serie: string, ip: string): Activo => ({
  id,
  tipo: "IMPRESORA",
  marca: "RICOH",
  modelo: "IM 550",
  serie,
  nInventario: "",
  usuario: "",
  area: "",
  ubicacion: "",
  estado: "OPERATIVO",
  fechaEntrega: "",
  garantia: "",
  so: "",
  ram: "",
  disco: "",
  ip,
  mac: "",
  responsable: "",
  observaciones: "",
  empresa: "",
});

describe("estadoVivo", () => {
  it("clasifica según respuesta, errores, tóner y antigüedad", () => {
    expect(estadoVivo(lectura({}), ahora)).toBe("ok");
    expect(estadoVivo(lectura({ responde: false, estado: "sin-respuesta" }), ahora)).toBe("caida");
    expect(estadoVivo(lectura({ estado: "detenida" }), ahora)).toBe("caida");
    expect(
      estadoVivo(lectura({ estado: "advertencia", errores: ["Atasco de papel"] }), ahora),
    ).toBe("alerta");
    expect(estadoVivo(lectura({ toner: [{ nombre: "Black Toner", pct: 8 }] }), ahora)).toBe(
      "alerta",
    );
    expect(estadoVivo(lectura({ leido_at: hace(20) }), ahora)).toBe("sin-datos");
  });
  it("el depósito de residuos casi vacío no es alerta de tóner", () => {
    expect(alertasDe(lectura({ toner: [{ nombre: "Waste Toner Bottle", pct: 2 }] }))).toEqual([]);
  });
  it("no repite el tóner bajo si la impresora ya informa sin tóner", () => {
    expect(
      alertasDe(lectura({ errores: ["Sin tóner"], toner: [{ nombre: "Black Toner", pct: 0 }] })),
    ).toEqual(["Sin tóner"]);
    expect(
      alertasDe(lectura({ errores: ["Tóner bajo"], toner: [{ nombre: "Black Toner", pct: 5 }] })),
    ).toEqual(["Tóner bajo", "Black Toner 5%"]);
  });
  it("ordena primero las caídas y luego las alertas", () => {
    const ls = [
      lectura({ nombre: "B ok" }),
      lectura({ nombre: "A alerta", errores: ["Sin papel"] }),
      lectura({ nombre: "C caída", responde: false }),
    ];
    expect(ordenar(ls, ahora).map((l) => l.nombre)).toEqual(["C caída", "A alerta", "B ok"]);
  });
});

describe("datos auxiliares", () => {
  it("toners ignora datos mal formados", () => {
    expect(
      toners(lectura({ toner: [{ nombre: "Cyan", pct: 50 }, "x", { pct: 3 }, null] })),
    ).toEqual([{ nombre: "Cyan", pct: 50 }]);
    expect(toners(lectura({ toner: {} }))).toEqual([]);
  });
  it("une con el inventario por serie y, si no, por IP", () => {
    const inv = [
      activo("ACT-0304", "3206x466438", "10.0.0.1"),
      activo("ACT-0309", "OTRA", "192.168.2.27"),
    ];
    expect(activoDe(lectura({}), inv)?.id).toBe("ACT-0304");
    expect(activoDe(lectura({ serie: "", ip: "192.168.2.27" }), inv)?.id).toBe("ACT-0309");
    expect(activoDe(lectura({ serie: "NADA", ip: "1.1.1.1" }), inv)).toBeNull();
  });
  it("suma las páginas de hoy y del mes", () => {
    const d = [
      { ip: "a", dia: "2026-12-16", paginas: 37, contador_final: 1037 },
      { ip: "a", dia: "2026-12-15T00:00:00", paginas: 100, contador_final: 1000 },
      { ip: "a", dia: "2026-11-30", paginas: 999, contador_final: 900 },
      { ip: "b", dia: "2026-12-16", paginas: 5, contador_final: 5 },
    ];
    expect(paginasDe(d, "a", ahora)).toEqual({ hoy: 37, mes: 137 });
  });
  it("textos de tiempo y detección de base sin activar", () => {
    expect(haceTexto(0.5)).toBe("hace menos de 1 min");
    expect(haceTexto(12)).toBe("hace 12 min");
    expect(haceTexto(130)).toBe("hace 2 h");
    expect(faltaActivar({ code: "PGRST202", message: "Could not find the function" })).toBe(true);
    expect(faltaActivar({ code: "42501" })).toBe(false);
  });
});

describe("MAC", () => {
  it("normaliza formatos con guiones, dos puntos o puntos y descarta textos", () => {
    expect(normMac("58-38-79-c5-9c-42")).toBe("583879C59C42");
    expect(normMac("5838.79C5.9C42")).toBe("583879C59C42");
    expect(normMac("SIN INFORMACIÓN")).toBe("");
    expect(normMac("")).toBe("");
  });
  it("avisa cuando la impresora informa otra MAC que la del inventario", () => {
    const a = { ...activo("ACT-0304", "3206X466438", "10.0.0.1"), mac: "58-38-79-C5-9C-42" };
    expect(macDistinta(lectura({}), a)).toBe(false);
    expect(macDistinta(lectura({ mac: "58:38:79:C5:9A:F0" }), a)).toBe(true);
    expect(macDistinta(lectura({ mac: "" }), a)).toBe(false);
    expect(macDistinta(lectura({}), { ...a, mac: "SIN INFORMACIÓN" })).toBe(false);
  });
  it("une con el inventario por MAC si la serie no está", () => {
    const inv = [{ ...activo("ACT-0297", "", "192.168.0.114"), mac: "58:38:79:c5:9c:42" }];
    expect(activoDe(lectura({ serie: "", ip: "1.1.1.1" }), inv)?.id).toBe("ACT-0297");
  });
});

describe("controlSerie", () => {
  const inv = [
    activo("ACT-0304", "3206X466438", "192.168.1.144"),
    activo("ACT-0309", "3206X466456", "192.168.2.7"),
    activo("ACT-0297", "OTRA-SERIE", "192.168.0.133"),
  ];
  it("ok cuando la serie y la IP coinciden con el inventario", () => {
    expect(controlSerie(lectura({}), inv)).toMatchObject({
      tipo: "ok",
      activo: { id: "ACT-0304" },
    });
  });
  it("avisa si la serie está registrada con otra IP", () => {
    expect(controlSerie(lectura({ serie: "3206X466456", ip: "192.168.2.27" }), inv)).toMatchObject({
      tipo: "ip-distinta",
      activo: { id: "ACT-0309" },
    });
  });
  it("avisa si en esa IP el inventario tiene otra impresora", () => {
    expect(controlSerie(lectura({ serie: "3205XC62387", ip: "192.168.0.133" }), inv)).toMatchObject(
      {
        tipo: "distinta",
        activo: { id: "ACT-0297" },
      },
    );
  });
  it("avisa si la serie no está en el inventario", () => {
    expect(controlSerie(lectura({ serie: "NUEVA123", ip: "10.9.9.9" }), inv)).toEqual({
      tipo: "no-registrada",
    });
  });
  it("no revisa si la impresora no responde o no informa serie", () => {
    expect(controlSerie(lectura({ responde: false }), inv)).toBeNull();
    expect(controlSerie(lectura({ serie: "" }), inv)).toBeNull();
  });
});
