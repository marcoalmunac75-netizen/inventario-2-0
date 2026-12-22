import { describe, expect, it } from "vitest";
import type { Activo } from "@/lib/inventory";
import { compararRam, fechaOcs, filasOcs, leerCsv } from "@/lib/ram-ocs";

const CSV = `Información de cuenta: TAG;Último inventario;Dispositivo;Nombre usuario;Sistema Operativo;RAM (MB);CPU (MHz)
NA;04-12-2026 8:25;NB-AAA1111;x;Windows 11;16384;1
NA;01-02-2026 8:25;NB-BBB2222;x;Windows 11;8192;1
NA;01-12-2025 8:25;NB-CCC3333;x;Windows 11;8192;1
NA;15-12-2026 8:25;NB-CCC3333;x;Windows 11;32768;1
NA;20-12-2026 8:25;PC-DDD4444;x;Windows 11;14205;1
NA;20-12-2026 8:25;NB-EEE5555;x;Windows 11;8192;1
NA;20-12-2026 8:25;zabbix;;Rocky;7605;1`;
const hoy = new Date(2026, 11, 22);
const a = (id: string, serie: string, ram: string, tipo = "NOTEBOOK") =>
  ({ id, serie, ram, tipo, marca: "DELL", modelo: "X", usuario: "ANA" }) as Activo;

describe("RAM desde OCS", () => {
  const ocs = filasOcs(leerCsv(CSV));

  it("lee las fechas como día-mes-año", () => {
    expect(fechaOcs("04-12-2026 8:25")).toEqual(new Date(2026, 11, 4));
    expect(ocs).toHaveLength(7);
  });
  it("propone solo lo que cambia y marca lo reciente y exacto", () => {
    const r = compararRam(
      ocs,
      [
        a("1", " AAA1111", "8"),
        a("2", "BBB2222", "16"),
        a("3", "CCC3333", "SIN INFORMACIÓN"),
        a("4", "DDD4444", "16", "PC"),
        a("5", "EEE5555", "8 GB"),
        a("6", "AAA1111", "", "MONITOR"),
        a("7", "SIN INFORMACIÓN", "8"),
      ],
      hoy,
    );
    expect(r.encontrados).toBe(5);
    expect(r.diferencias.map((d) => [d.id, d.despues, d.sugerida])).toEqual([
      ["1", "16", true],
      ["3", "32", true],
      ["2", "8", false],
      ["4", "14", false],
    ]);
  });
  it("avisa si la serie está en dos activos", () => {
    const r = compararRam(ocs, [a("1", "AAA1111", "8"), a("2", "AAA1111", "8")], hoy);
    expect(r.diferencias[0]!.avisos).toContain("misma serie que 2");
  });
  it("rechaza un archivo que no es de OCS", () => {
    expect(() => filasOcs(leerCsv("ID;Nombre\n1;x"))).toThrow(/OCS/);
  });
});
