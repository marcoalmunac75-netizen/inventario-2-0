import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MODELO_POR_DEFECTO,
  TOOLS_CLAUDE,
  ejecutarConClaude,
  prepararConversacion,
} from "@/lib/agente-claude.server";
import { ejecutarAgente } from "@/lib/agente-inventario.server";
import type { Db } from "@/lib/agente-herramientas.server";

// Base de datos simulada: dos notebooks dañados y un monitor.
function dbFalsa() {
  const filas = [
    { id: "ACT-0006", tipo: "NOTEBOOK", marca: "DELL", modelo: "VOSTRO 3401", estado: "DAÑADO" },
    { id: "ACT-0010", tipo: "NOTEBOOK", marca: "DELL", modelo: "INSPIRON 14", estado: "DAÑADO" },
    { id: "ACT-0011", tipo: "MONITOR", marca: "LG", modelo: "24", estado: "DAÑADO" },
  ].map((f) => ({
    serie: "", n_inventario: "", usuario: "", area: "", ubicacion: "", fecha_entrega: "", garantia: "", so: "",
    ram: "", disco: "", ip: "", mac: "", responsable: "", observaciones: "", empresa: "", ...f,
  }));
  const q: Record<string, unknown> = {
    select: () => q,
    order: () => q,
    range: () => q,
    then: (r: (x: unknown) => void) => r({ data: filas, error: null }),
  };
  return { db: { from: () => q } as unknown as Db };
}

const ok = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

describe("conversación", () => {
  it("empieza con el usuario, alterna turnos y termina en el usuario", () => {
    expect(
      prepararConversacion([
        { rol: "assistant", texto: "¡Hola! ¿En qué te ayudo?" },
        { rol: "user", texto: "hola" },
        { rol: "user", texto: "¿cuántos notebooks hay?" },
        { rol: "assistant", texto: "Hay 154." },
        { rol: "assistant", texto: "Error" },
        { rol: "user", texto: "¿y dañados?" },
      ]),
    ).toEqual([
      { role: "user", content: "hola\n\n¿cuántos notebooks hay?" },
      { role: "assistant", content: "Hay 154.\n\nError" },
      { role: "user", content: "¿y dañados?" },
    ]);
  });

  it("herramientas en formato de Claude", () => {
    expect(TOOLS_CLAUDE.map((t) => t.name)).toEqual([
      "buscar_activos",
      "contar_activos",
      "ver_garantias",
      "plan_renovacion",
      "revisar_datos",
      "ver_movimientos",
      "ver_historial",
    ]);
    const contar = TOOLS_CLAUDE[1]!.input_schema;
    expect(contar.required).toEqual(["agrupar_por"]);
    expect(contar.properties["agrupar_por"]).toMatchObject({ type: "string" });
    expect(contar.properties["usuario"]).toEqual({ type: "string" });
    expect(contar.properties["ram_min"]).toEqual({ type: "number" });
    expect(TOOLS_CLAUDE[0]!.input_schema.required).toEqual([]);
  });
});

describe("ciclo con herramientas", () => {
  it("usa la herramienta, devuelve el resultado y entrega la respuesta final", async () => {
    const { db } = dbFalsa();
    const pedidos: { headers: Headers; body: Record<string, unknown> }[] = [];
    const respuestas = [
      ok({
        stop_reason: "tool_use",
        content: [
          { type: "text", text: "Busco los dañados." },
          {
            type: "tool_use",
            id: "toolu_1",
            name: "buscar_activos",
            input: { tipo: "NOTEBOOK", estado: "DAÑADO" },
          },
        ],
      }),
      ok({
        stop_reason: "end_turn",
        content: [{ type: "text", text: "Hay 2 notebooks dañados: ACT-0006 y ACT-0010." }],
      }),
    ];
    const fetchFalso = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      pedidos.push({
        headers: new Headers(init?.headers),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      });
      return respuestas.shift()!;
    });

    const r = await ejecutarConClaude(
      db,
      [{ rol: "user", texto: "notebooks dañados" }],
      "sk-ant-prueba",
      undefined,
      fetchFalso as typeof fetch,
    );

    expect(r).toEqual({ texto: "Hay 2 notebooks dañados: ACT-0006 y ACT-0010." });
    expect(fetchFalso).toHaveBeenCalledTimes(2);
    expect(fetchFalso.mock.calls[0]![0]).toBe("https://api.anthropic.com/v1/messages");
    const h = pedidos[0]!.headers;
    expect(h.get("x-api-key")).toBe("sk-ant-prueba");
    expect(h.get("anthropic-version")).toBe("2026-10-21");
    expect(pedidos[0]!.body["model"]).toBe(MODELO_POR_DEFECTO);
    expect(pedidos[0]!.body["temperature"]).toBeUndefined();
    expect(String(pedidos[0]!.body["system"])).toContain("Hoy es ");

    // Segundo pedido: turno del asistente tal cual + tool_result con el mismo id, primero en el turno del usuario.
    const msgs = pedidos[1]!.body["messages"] as { role: string; content: unknown }[];
    expect(msgs.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    const resultado = (
      msgs[2]!.content as {
        type: string;
        tool_use_id: string;
        content: string;
        is_error?: boolean;
      }[]
    )[0]!;
    expect(resultado.type).toBe("tool_result");
    expect(resultado.tool_use_id).toBe("toolu_1");
    expect(resultado.is_error).toBeUndefined();
    expect(JSON.parse(resultado.content).mostrados).toBe(2);
  });

  it("marca como error una herramienta que falla", async () => {
    const { db } = dbFalsa();
    const cuerpos: Record<string, unknown>[] = [];
    const respuestas = [
      ok({
        stop_reason: "tool_use",
        content: [{ type: "tool_use", id: "t9", name: "no_existe", input: {} }],
      }),
      ok({ stop_reason: "end_turn", content: [{ type: "text", text: "No pude." }] }),
    ];
    const f = async (_u: unknown, init?: RequestInit) => (
      cuerpos.push(JSON.parse(String(init?.body))),
      respuestas.shift()!
    );
    await ejecutarConClaude(
      db,
      [{ rol: "user", texto: "x" }],
      "k",
      "claude-sonnet-5-5",
      f as typeof fetch,
    );
    expect(cuerpos[0]!["model"]).toBe("claude-sonnet-5-5");
    const tr = (
      (cuerpos[1]!["messages"] as { content: unknown }[])[2]!.content as { is_error?: boolean }[]
    )[0]!;
    expect(tr.is_error).toBe(true);
  });
});

describe("errores claros", () => {
  const conStatus = (status: number, error: unknown) =>
    (async () =>
      new Response(JSON.stringify({ type: "error", error }), {
        status,
      })) as unknown as typeof fetch;
  it.each([
    [
      401,
      { type: "authentication_error", message: "invalid x-api-key" },
      "La clave de Claude no es válida",
    ],
    [
      400,
      { type: "invalid_request_error", message: "Your credit balance is too low" },
      "no tiene saldo",
    ],
    [429, { type: "rate_limit_error", message: "" }, "Demasiadas consultas"],
    [529, { type: "overloaded_error", message: "" }, "alta demanda"],
  ])("HTTP %s", async (status, error, esperado) => {
    const r = await ejecutarConClaude(
      dbFalsa().db,
      [{ rol: "user", texto: "x" }],
      "k",
      undefined,
      conStatus(status, error),
    );
    expect(r.error).toContain(esperado);
  });
  it("sin conexión", async () => {
    const f = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const r = await ejecutarConClaude(
      dbFalsa().db,
      [{ rol: "user", texto: "x" }],
      "k",
      undefined,
      f,
    );
    expect(r.error).toContain("No se pudo conectar");
  });
});

describe("elección de motor", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("con ANTHROPIC_API_KEY usa Claude (y el modelo de ANTHROPIC_MODEL)", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-x");
    vi.stubEnv("ANTHROPIC_MODEL", "claude-sonnet-5-5");
    const f = vi.fn(async () =>
      ok({ stop_reason: "end_turn", content: [{ type: "text", text: "Hola" }] }),
    );
    vi.stubGlobal("fetch", f);
    const r = await ejecutarAgente(dbFalsa().db, [{ rol: "user", texto: "hola" }]);
    expect(r.texto).toBe("Hola");
    expect(
      JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body)).model,
    ).toBe("claude-sonnet-5-5");
  });
});
