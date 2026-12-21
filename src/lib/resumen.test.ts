import { describe, expect, it } from "vitest";
import type { Evento } from "@/lib/eventos";
import type { LecturaImpresora } from "@/lib/impresoras-vivo";
import type { Activo } from "@/lib/inventory";
import { armarResumen, garantiasPorVencer, impresorasConProblemas, prestamos } from "@/lib/resumen";

const act = (id: string, p: Partial<Activo> = {}): Activo => ({
  id,
  tipo: "NOTEBOOK",
  marca: "DELL",
  modelo: "LATITUDE",
  serie: "",
  nInventario: "",
  usuario: "ANA",
  area: "",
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
  empresa: "",
  ...p,
});
let n = 0;
const ev = (p: Partial<Evento>): Evento => ({
  id: ++n,
  activo_id: "ACT-1",
  tipo_evento: "cambio",
  campo: "estado",
  valor_anterior: "",
  valor_nuevo: "",
  usuario_email: "marco.almuna@grupocabal.cl",
  creado_at: "2026-12-18T12:00:00Z",
  ...p,
});
const ahora = new Date(2026, 11, 21, 8, 30);
const lectura = (p: Partial<LecturaImpresora>): LecturaImpresora => ({
  id: 1,
  agente: "",
  leido_at: new Date(ahora.getTime() - 3 * 60_000).toISOString(),
  ip: "10.0.0.1",
  nombre: "Piso 1",
  serie: "",
  mac: "",
  modelo: "",
  responde: true,
  estado: "en-linea",
  contador_total: 1,
  contadores: {},
  toner: [],
  errores: [],
  ...p,
});

const activos = [
  act("ACT-1", { garantia: "2027-01-10" }),
  act("ACT-2", { garantia: "2026-12-16" }),
  act("ACT-3", { garantia: "2027-06-01" }),
  act("ACT-4", { garantia: "2027-01-01", estado: "BAJA" }),
  act("ACT-5", { estado: "PRÉSTAMO", usuario: "PEDRO" }),
  act("ACT-6", { estado: "PRESTAMO" }),
];

describe("secciones", () => {
  it("garantías vencidas la última semana o por vencer en 60 días, sin equipos de baja", () => {
    expect(garantiasPorVencer(activos, "2026-12-21").map((g) => [g.activo.id, g.dias])).toEqual([
      ["ACT-2", -5],
      ["ACT-1", 20],
    ]);
  });
  it("préstamos con su fecha de inicio según el historial", () => {
    const evs = [
      ev({ activo_id: "ACT-5", valor_nuevo: "PRÉSTAMO", creado_at: "2026-11-01T12:00:00Z" }),
      ev({ activo_id: "ACT-5", valor_nuevo: "EN BODEGA", creado_at: "2026-10-01T12:00:00Z" }),
    ];
    expect(
      prestamos(activos, evs, "2026-12-21").map((p) => [p.activo.id, p.desde, p.dias]),
    ).toEqual([
      ["ACT-5", "2026-11-01", 50],
      ["ACT-6", null, null],
    ]);
  });
  it("impresoras con problemas", () => {
    const ls = [lectura({}), lectura({ ip: "10.0.0.2", nombre: "Piso 2", responde: false })];
    expect(impresorasConProblemas(ls, ahora).map((x) => [x.l.ip, x.estado])).toEqual([
      ["10.0.0.2", "caida"],
    ]);
  });
});

describe("armarResumen", () => {
  const r = armarResumen({
    activos,
    eventosSemana: [
      ev({ activo_id: "ACT-1", campo: "usuario", valor_anterior: "JOSE", valor_nuevo: "ANA <b>" }),
    ],
    eventosPrestamo: [
      ev({ activo_id: "ACT-5", valor_nuevo: "PRÉSTAMO", creado_at: "2026-11-01T12:00:00Z" }),
    ],
    lecturas: [lectura({ errores: ["Atasco de papel"], estado: "advertencia" })],
    ahora,
    url: "https://inventario-2-0.lovable.app",
  });
  it("arma asunto, conteos y enlaces", () => {
    expect(r.asunto).toBe(
      "Inventario TI · Resumen semanal 14 de diciembre al 21 de diciembre · 3 temas por revisar",
    );
    expect(r.conteo).toEqual({ garantias: 2, prestamos: 2, impresoras: 1, movimientos: 1 });
    expect(r.html).toContain('href="https://inventario-2-0.lovable.app/equipo/ACT-1"');
    expect(r.html).toContain("Atasco de papel");
    expect(r.texto).toContain("ACT-5 NOTEBOOK DELL LATITUDE · PEDRO · 50 días");
  });
  it("escapa el texto que viene de los datos", () => {
    expect(r.html).toContain("ANA &lt;b&gt;");
    expect(r.html).not.toContain("ANA <b>");
  });
  it("sin novedades dice que todo está en orden", () => {
    const vacio = armarResumen({
      activos: [act("ACT-9")],
      eventosSemana: [],
      eventosPrestamo: [],
      lecturas: [],
      ahora,
      url: "x",
    });
    expect(vacio.html).toContain("Todo en orden");
    expect(vacio.asunto).not.toContain("temas por revisar");
  });
});
