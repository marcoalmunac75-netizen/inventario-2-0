import { describe, expect, it } from "vitest";
import { armarCorreo } from "@/lib/alertas.server";

describe("correo de alerta", () => {
  const cuando = new Date("2026-12-15T12:30:00Z");
  it("arma asunto, autor, fecha y detalle", () => {
    const c = armarCorreo(
      { accion: "Cambio de estado en ACT-0006", lineas: ["OPERATIVO → DAÑADO"] },
      "MARCO ALMUNA",
      cuando,
    );
    expect(c.asunto).toBe("Inventario TI: Cambio de estado en ACT-0006");
    expect(c.html).toContain("<b>MARCO ALMUNA</b>");
    expect(c.html).toContain("OPERATIVO → DAÑADO");
    expect(c.texto).toContain("15 de diciembre de 2026");
    expect(c.texto).toContain("9:30");
  });
  it("escapa el texto para que no se pueda inyectar HTML", () => {
    const c = armarCorreo(
      { accion: "x", lineas: ['<img src=x onerror="alert(1)">'] },
      "<b>yo</b>",
      cuando,
    );
    expect(c.html).not.toContain("<img");
    expect(c.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(c.html).toContain("&lt;b&gt;yo&lt;/b&gt;");
  });
  it("resume cuando hay más líneas de las enviadas", () => {
    const c = armarCorreo({ accion: "Garantías", lineas: ["a", "b"], total: 149 }, "X", cuando);
    expect(c.html).toContain("… y 147 más.");
  });
});
