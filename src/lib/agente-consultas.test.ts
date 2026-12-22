import { describe, expect, it } from "vitest";
import {
  buscar,
  contar,
  filtrar,
  garantias,
  movimientos,
  renovacion,
  revisarDatos,
} from "@/lib/agente-consultas";
import type { Evento } from "@/lib/eventos";
import type { Activo } from "@/lib/inventory";

const HOY = "2026-12-22";
const base: Activo = {
  id: "",
  tipo: "NOTEBOOK",
  marca: "DELL",
  modelo: "X",
  serie: "",
  nInventario: "",
  usuario: "ANA",
  area: "TI",
  ubicacion: "SANTIAGO",
  estado: "OPERATIVO",
  fechaEntrega: "",
  garantia: "",
  so: "WINDOWS 11",
  ram: "16",
  disco: "500",
  ip: "",
  mac: "",
  responsable: "MARCO",
  observaciones: "",
  empresa: "",
};
const a = (id: string, x: Partial<Activo> = {}): Activo => ({ ...base, id, serie: `S${id}`, ...x });
const ids = (l: { id: string }[]) => l.map((x) => x.id);

const list = [
  a("1", { usuario: "JUAN PEDRO SOTO", estado: "DAÑADO", garantia: "2027-01-10" }),
  a("2", { estado: "EN BODEGA", ram: "8", so: "WINDOWS 10", garantia: "2020-01-01" }),
  a("3", { estado: "EN BODEGA", ram: "32", serie: "S-1", ubicacion: "BODEGA SANTIAGO" }),
  a("4", { tipo: "MINI PC", ram: "SIN INFORMACIÓN", garantia: "2026-12-22" }),
  a("5", { tipo: "PC", disco: "1 TB", usuario: "" }),
  a("6", { tipo: "MONITOR", ram: "", disco: "", so: "", garantia: "2027-01-05", estado: "BAJA" }),
];

describe("filtros", () => {
  it("palabras en cualquier orden, sin tildes ni mayúsculas", () => {
    expect(ids(filtrar(list, { usuario: "soto juan" }))).toEqual(["1"]);
    expect(ids(filtrar(list, { estado: "danado", tipo: "notebooks" }))).toEqual(["1"]);
  });
  it("PC no trae MINI PC y COMPUTADOR los reúne", () => {
    expect(ids(filtrar(list, { tipo: "PC" }))).toEqual(["5"]);
    expect(filtrar(list, { tipo: "computadores" })).toHaveLength(5);
  });
  it("stock con RAM mínima, y sin dato nunca cumple", () => {
    expect(ids(filtrar(list, { estado: "EN BODEGA", ram_min: 16 }))).toEqual(["3"]);
    expect(ids(filtrar(list, { ram_max: 8 }))).toEqual(["2"]);
    expect(ids(filtrar(list, { disco_min: 1000 }))).toEqual(["5"]);
  });
  it("los filtros nulos no filtran", () => {
    expect(filtrar(list, { tipo: null, ram_min: null })).toHaveLength(6);
  });
});

it("cuenta combinando filtros y dos campos", () => {
  expect(contar(list, { tipo: "NOTEBOOK", agrupar_por: "estado" })).toEqual({
    total: 3,
    conteo: { "EN BODEGA": 2, DAÑADO: 1 },
  });
  expect(contar(list, { agrupar_por: "tipo", y_por: "estado", ram_min: 32 })).toMatchObject({
    conteo: { "NOTEBOOK | EN BODEGA": 1 },
  });
});

it("el total es exacto aunque la lista venga recortada", () => {
  const r = buscar(
    Array.from({ length: 150 }, (_, i) => a(String(i))),
    {},
  );
  expect([r.total, r.mostrados]).toEqual([150, 40]);
  expect(r.nota).toContain("40 de 150");
});

it("garantías por vencer y vencidas, sin los dados de baja", () => {
  const r = garantias(list, { situacion: "por_vencer", dias: 60 }, HOY);
  expect(ids(r.activos)).toEqual(["4", "1"]);
  expect(r.activos[1]!.dias_restantes).toBe(19);
  expect(r.sin_fecha_de_garantia).toBe(2);
  expect(ids(garantias(list, { situacion: "vencidas" }, HOY).activos)).toEqual(["2"]);
});

it("plan de renovación con motivos", () => {
  const r = renovacion(list, { limite: 1 }, HOY);
  expect(r.primeros).toHaveLength(1);
  expect(r.primeros[0]).toMatchObject({ id: "2", prioridad: "urgente" });
  expect(r.primeros[0]!.motivos[0]).toContain("Windows 10");
});

it("series repetidas y datos faltantes", () => {
  expect(revisarDatos(list, {}).resumen).toEqual({
    series_repetidas: 1,
    sin_usuario: 1,
    sin_serie: 0,
    sin_ram: 1,
    sin_disco: 0,
    sin_sistema_operativo: 0,
  });
  const r = revisarDatos(list, { problema: "series_repetidas" });
  expect("series" in r && ids(r.series![0]!.activos)).toEqual(["1", "3"]);
});

it("movimientos: separa la carga masiva y filtra por persona", () => {
  const ev = (id: number, x: Partial<Evento>): Evento => ({
    id,
    activo_id: "ACT-0001",
    tipo_evento: "cambio",
    campo: "usuario",
    valor_anterior: "ANA",
    valor_nuevo: "LUIS",
    usuario_email: "marco@x.cl",
    creado_at: "2026-12-21T15:00:00Z",
    ...x,
  });
  const masiva = Array.from({ length: 25 }, (_, i) =>
    ev(100 + i, { tipo_evento: "alta", campo: "" }),
  );
  const r = movimientos(
    [ev(1, {}), ev(2, { usuario_email: "otra@x.cl" }), ...masiva],
    { persona: "marco" },
    7,
  );
  expect(r.total).toBe(1);
  expect(r.carga_masiva_aparte).toEqual({ altas: 25, bajas: 0 });
  expect(r.detalle[0]).toMatchObject({ cambio: "Usuario: ANA → LUIS", por: "marco@x.cl" });
});
