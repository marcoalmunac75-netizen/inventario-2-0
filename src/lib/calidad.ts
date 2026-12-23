import { EMPRESAS, ESTADOS, TIPOS, UBICACIONES, type Activo } from "@/lib/inventory";
import { claveSerie, columnaDe, normalizarTexto, quitarAcentos } from "@/lib/importar";
import { soEstandar } from "@/lib/renovacion";

/**
 * Calidad de datos: detecta valores inconsistentes y propone correcciones campo por campo.
 * Nada se aplica sin que un administrador lo revise.
 */

/** Texto de relleno que significa "no hay dato" ("SIN INFORMACIÓN", "N/A", "-", …). */
const RELLENO =
  /^(SIN INFORMACION|SIN INFO|SIN OBSERVACION(ES)?|SIN DATO(S)?|N\/?A|S\/I|NO INFORMADO|-+|\.+)$/;

export const clave = (v: string) => quitarAcentos(v).toUpperCase().replace(/\s+/g, " ").trim();

/** true si el campo está vacío o solo trae texto de relleno. */
export function sinDato(v: string | null | undefined): boolean {
  const k = clave(v ?? "");
  return !k || RELLENO.test(k);
}

export const SIN_INFORMACION = "SIN INFORMACIÓN";

export type Regla = "espacios" | "relleno" | "ip" | "catalogo" | "mayusculas" | "marca-en-modelo";

/** Reglas que vienen marcadas para aplicar. "Marca en modelo" es opcional: "HP 240 G7" es el nombre oficial. */
export const REGLAS_POR_DEFECTO: Regla[] = ["espacios", "relleno", "ip", "catalogo", "mayusculas"];

export const REGLAS: Record<Regla, { titulo: string; detalle: string }> = {
  espacios: {
    titulo: "Espacios de más",
    detalle: 'Quita espacios al inicio, al final y dobles ("WINDOWS  11" → "WINDOWS 11").',
  },
  relleno: {
    titulo: '"Sin información" escrito de varias formas',
    detalle: `Deja una sola forma: "SIN INFORMACION", "Sin informacion" → "${SIN_INFORMACION}".`,
  },
  ip: {
    titulo: "IP mal escrita",
    detalle: 'Repone los puntos de la dirección ("192192192205" → "192.192.192.205").',
  },
  catalogo: {
    titulo: "Estado, tipo, ubicación, empresa o sistema operativo fuera de la lista",
    detalle: 'Los lleva al valor estándar ("NUEVO" → "EQUIPO NUEVO", "WINSOWS 11" → "WINDOWS 11").',
  },
  mayusculas: {
    titulo: "Minúsculas",
    detalle:
      "Pasa a MAYÚSCULAS usuario, área, responsable, marca, modelo y sistema operativo, como el resto del inventario.",
  },
  "marca-en-modelo": {
    titulo: "Marca repetida en el modelo",
    detalle:
      'Quita la marca del inicio del modelo cuando ya está en Marca ("HP" + "HP 240 G7" → "240 G7").',
  },
};

/** Campos de texto que se revisan (el ID y el N° de inventario no se tocan nunca). */
const CAMPOS: (keyof Activo)[] = [
  "tipo",
  "marca",
  "modelo",
  "serie",
  "usuario",
  "area",
  "ubicacion",
  "estado",
  "fechaEntrega",
  "garantia",
  "so",
  "ram",
  "disco",
  "ip",
  "mac",
  "responsable",
  "observaciones",
  "empresa",
];

const MAYUSCULAS: (keyof Activo)[] = ["usuario", "area", "responsable", "marca", "modelo", "so"];

/** Campos cuyo cambio queda anotado en el historial del activo. */
export const CON_HISTORIAL: (keyof Activo)[] = [
  "estado",
  "usuario",
  "area",
  "responsable",
  "ubicacion",
  "empresa",
];

function catalogo(lista: readonly string[], extra: Record<string, string> = {}) {
  const m: Record<string, string> = {};
  for (const v of lista) m[normalizarTexto(v)] = v;
  for (const [k, v] of Object.entries(extra)) m[normalizarTexto(k)] = v;
  return m;
}

const CATALOGOS: Partial<Record<keyof Activo, Record<string, string>>> = {
  estado: catalogo(ESTADOS, {
    NUEVO: "EQUIPO NUEVO",
    "EN BODEGA REPUESTOS": "EN BODEGA",
    DANADO: "DAÑADO",
    "EN PRESTAMO": "PRÉSTAMO",
    PRESTADO: "PRÉSTAMO",
  }),
  tipo: catalogo(TIPOS, {
    NOTEBOOKS: "NOTEBOOK",
    SERVIDORES: "SERVIDOR",
    SERVER: "SERVIDOR",
    MONITORES: "MONITOR",
    IMPRESORAS: "IMPRESORA",
    PCS: "PC",
  }),
  ubicacion: catalogo(UBICACIONES),
  empresa: catalogo(EMPRESAS),
};

export interface Correccion {
  id: string;
  campo: keyof Activo;
  antes: string;
  despues: string;
  regla: Regla;
}

/**
 * IP con los puntos repuestos: "192192192205", "192,192,192,205" o "192-168.1.94".
 * Devuelve null si no se puede saber con certeza o si el resultado no es una IP válida.
 */
export function ipEstandar(v: string): string | null {
  const t = v.trim();
  const partes = /^\d{12}$/.test(t) ? t.match(/\d{3}/g)! : t.split(/\s*[.,\-\s]\s*/);
  if (partes.length !== 4 || !partes.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255))
    return null;
  return partes.map(Number).join(".");
}

/** Aplica las reglas en orden a un valor y anota qué regla hizo cada cambio. */
function corregirValor(a: Activo, campo: keyof Activo): { valor: string; reglas: Regla[] } {
  const reglas: Regla[] = [];
  let v = a[campo];
  const paso = (regla: Regla, nuevo: string) => {
    if (nuevo !== v) {
      reglas.push(regla);
      v = nuevo;
    }
  };

  paso("espacios", v.replace(/\s+/g, " ").trim());
  if (v && sinDato(v) && clave(v) === "SIN INFORMACION") paso("relleno", SIN_INFORMACION);
  else if (v && !sinDato(v)) {
    const cat = CATALOGOS[campo];
    const std = campo === "so" ? soEstandar(v) : cat?.[normalizarTexto(v)];
    if (std) paso("catalogo", std);
    if (campo === "ip") paso("ip", ipEstandar(v) ?? v);
    if (MAYUSCULAS.includes(campo)) paso("mayusculas", v.toUpperCase());
  }
  return { valor: v, reglas };
}

/** Propone todas las correcciones del inventario. */
export function revisarCalidad(list: Activo[]): Correccion[] {
  const out: Correccion[] = [];
  for (const a of list) {
    const nuevos: Partial<Record<keyof Activo, string>> = {};
    for (const campo of CAMPOS) {
      const { valor, reglas } = corregirValor(a, campo);
      if (valor !== a[campo]) {
        nuevos[campo] = valor;
        // Una sola fila por campo; se atribuye a la regla más visible (la última que actuó).
        out.push({
          id: a.id,
          campo,
          antes: a[campo],
          despues: valor,
          regla: reglas[reglas.length - 1]!,
        });
      }
    }
    // Marca repetida en el modelo, sobre los valores ya corregidos.
    const marca = nuevos.marca ?? a.marca;
    const modelo = nuevos.modelo ?? a.modelo;
    if (marca && !sinDato(marca) && modelo.toUpperCase().startsWith(marca.toUpperCase() + " ")) {
      const sin = modelo.slice(marca.length).trim();
      // No deja restos que no son modelo ("HP INC" → "INC").
      if (sin && !sinDato(sin) && !/^(INC|S\.?A\.?|LTDA|SPA|CORP|CO)\.?$/i.test(sin)) {
        const previa = out.findIndex((c) => c.id === a.id && c.campo === "modelo");
        if (previa >= 0) out.splice(previa, 1);
        out.push({
          id: a.id,
          campo: "modelo",
          antes: a.modelo,
          despues: sin,
          regla: "marca-en-modelo",
        });
      }
    }
  }
  return out;
}

/** Agrupa las correcciones elegidas por activo, con el nombre de columna de la base. */
export function agruparPorActivo(
  correcciones: Correccion[],
): { id: string; cambios: Record<string, string> }[] {
  const m = new Map<string, Record<string, string>>();
  for (const c of correcciones) {
    const cambios = m.get(c.id) ?? {};
    cambios[columnaDe(c.campo as Parameters<typeof columnaDe>[0])] = c.despues;
    m.set(c.id, cambios);
  }
  return [...m].map(([id, cambios]) => ({ id, cambios }));
}

// ---------- Para revisar a mano (no se corrigen solas) ----------

/** Grupos de activos que comparten el mismo N° de serie (sin contar series de relleno). */
export function seriesRepetidas(list: Activo[]): Activo[][] {
  const m = new Map<string, Activo[]>();
  for (const a of list) {
    const k = claveSerie(a.serie);
    if (k) m.set(k, [...(m.get(k) ?? []), a]);
  }
  return [...m.values()].filter((g) => g.length > 1);
}

/** Activos donde el modelo es solo la marca repetida ("LG" / "LG"). */
export function modeloIgualMarca(list: Activo[]): Activo[] {
  return list.filter((a) => a.marca && !sinDato(a.marca) && clave(a.modelo) === clave(a.marca));
}
