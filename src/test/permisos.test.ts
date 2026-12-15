import { describe, expect, it } from "vitest";
import { CUENTA_CARGA_ARCHIVOS, puedeCargarArchivos } from "@/lib/permisos";

describe("carga de archivos", () => {
  it("solo la cuenta autorizada y siendo administradora", () => {
    expect(CUENTA_CARGA_ARCHIVOS).toBe("marco.almuna@grupocabal.cl");
    expect(puedeCargarArchivos("marco.almuna@grupocabal.cl", true)).toBe(true);
    expect(puedeCargarArchivos(" Marco.Almuna@GrupoCabal.cl ", true)).toBe(true);
  });
  it("otros administradores no pueden", () => {
    expect(puedeCargarArchivos("otro.admin@grupocabal.cl", true)).toBe(false);
  });
  it("la cuenta autorizada sin rol de administrador tampoco", () => {
    expect(puedeCargarArchivos("marco.almuna@grupocabal.cl", false)).toBe(false);
  });
  it("sin correo, no", () => {
    expect(puedeCargarArchivos(undefined, true)).toBe(false);
  });
});
