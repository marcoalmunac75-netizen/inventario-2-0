import { describe, expect, it } from "vitest";
import type { Activo } from "@/lib/inventory";
import { correccionesIp, cruzar, parsearTecnosop } from "@/lib/tecnosop";

// Texto como sale al copiar la tabla del panel de Tecnosop (celdas separadas por tabulador).
const COPIA = `EQUIPO\tCONEXIÓN\tÚLTIMO CONTADOR LEÍDO\tÚLTIMOS 14 DÍAS
#1 1 Piso Comercial CBBL
Cabal central · IM 550 · 192.168.1.144 · cód. 3433 · S/N 3206X466438\tOnline
revisado hace 2 min\t15/12, 12:53 p. m. (hace 3 h)\t
11/14 días con lectura\tLeer ahora\t✎ Editar
#2 1 Piso Personas SCS
Cabal central · IM 550 · 192.168.0.238 · cód. 3438 · S/N 3206X368910\tOnline
revisado hace 2 min\t15/12, 12:53 p. m. (hace 3 h)\t
3/14 días con lectura\tLeer ahora\t✎ Editar
#11 1 Piso Comercial Color CBBL
Cabal central · IM C401F · 192.168.0.42 · cód. 3413 · S/N A0D6P403191\tOffline
revisado hace 2 min\t10/12, 9:05 a. m. (hace 5 d)\t
11/14 días con lectura\tLeer ahora\t✎ Editar
#16 Zona Sur CBBL
Concepcion · IM 550 · 192.168.2.27 · cód. 3437 · S/N 3206X466456\tOnline
revisado hace 2 min\t15/12, 12:50 p. m. (hace 3 h)\t
1/14 días con lectura\tLeer ahora\t✎ Editar`;

const ahora = new Date(2026, 11, 15, 16, 0);

const activo = (id: string, serie: string, ip: string): Activo => ({
  id,
  tipo: "IMPRESORA",
  marca: "RICOH",
  modelo: "550",
  serie,
  nInventario: "",
  usuario: "",
  area: "",
  ubicacion: "SANTIAGO",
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

describe("parsearTecnosop", () => {
  const filas = parsearTecnosop(COPIA, ahora);
  it("lee todas las impresoras con sus datos", () => {
    expect(filas.map((f) => f.numero)).toEqual([1, 2, 11, 16]);
    expect(filas[0]!).toMatchObject({
      nombre: "1 Piso Comercial CBBL",
      sede: "Cabal central",
      modelo: "IM 550",
      ip: "192.168.1.144",
      codigo: "3433",
      serie: "3206X466438",
      conexion: "Online",
      revisado: "hace 2 min",
      ultimoContador: "2026-12-15T12:53",
      diasConLectura: 11,
      diasPeriodo: 14,
    });
    expect(filas[2]!).toMatchObject({
      modelo: "IM C401F",
      conexion: "Offline",
      ultimoContador: "2026-12-10T09:05",
    });
  });
  it("funciona también si el texto viene en una sola línea", () => {
    const una = parsearTecnosop(COPIA.replace(/[\n\t]/g, " "), ahora);
    expect(una).toHaveLength(4);
    expect(una[3]!).toMatchObject({ serie: "3206X466456", ip: "192.168.2.27", diasConLectura: 1 });
    expect(una[3]!.nombre).toContain("Zona Sur CBBL");
  });
  it("una lectura de diciembre pegada en enero queda en el año anterior", () => {
    expect(parsearTecnosop(COPIA, new Date(2027, 0, 3))[0]!.ultimoContador).toBe(
      "2026-12-15T12:53",
    );
  });
  it("ignora texto que no es del panel", () => {
    expect(parsearTecnosop("hola #3 nada que ver", ahora)).toEqual([]);
  });
});

describe("cruzar", () => {
  const lectura = { pegadoEn: ahora.toISOString(), impresoras: parsearTecnosop(COPIA, ahora) };
  const inv = [
    activo("ACT-0304", "3206X466438", "192.168.1.144"),
    activo("ACT-0294", "3206x368910", "192.168.0.238"),
    activo("ACT-0309", "3206X466456", "192.168.2.7"),
    activo("ACT-0299", "A0D6P602486", "192.168.0.157"),
  ];
  const { filas, faltanEnTecnosop } = cruzar(lectura, inv);
  it("une por serie y marca alertas", () => {
    expect(filas[0]!.activo?.id).toBe("ACT-0304");
    expect(filas[0]!.alertas).toEqual([]);
    expect(filas[1]!.activo?.id).toBe("ACT-0294");
    expect(filas[1]!.alertas).toEqual(["irregular"]);
    expect(filas[2]!.alertas).toEqual(["sin-conexion", "sin-lectura", "no-en-inventario"]);
    expect(filas[3]!.alertas).toEqual(["irregular", "ip-distinta"]);
  });
  it("lista las Ricoh del inventario que no aparecen en Tecnosop", () => {
    expect(faltanEnTecnosop.map((a) => a.id)).toEqual(["ACT-0299"]);
  });
  it("propone corregir la IP del inventario", () => {
    expect(correccionesIp(filas)).toEqual([{ id: "ACT-0309", cambios: { ip: "192.168.2.27" } }]);
  });
});
