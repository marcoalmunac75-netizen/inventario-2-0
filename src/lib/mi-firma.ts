import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { faltaTabla } from "@/lib/actas";

const KEY = "mi-firma";

/** Firma guardada del usuario que tiene la sesión abierta. La base no entrega la de otra persona. */
export function useMiFirma(userId: string) {
  return useQuery({
    queryKey: [KEY, userId],
    retry: (n, e) => !faltaTabla(e) && n < 2,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("firmas_usuarios")
        .select("firma")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data?.firma ?? null;
    },
  });
}

/** Guarda la firma, o la quita si recibe null. */
export function useGuardarMiFirma(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (firma: string | null) => {
      const t = supabase.from("firmas_usuarios");
      const { error } = firma
        ? await t.upsert({ user_id: userId, firma, actualizado_at: new Date().toISOString() })
        : await t.delete().eq("user_id", userId);
      if (error) throw error;
      return firma;
    },
    onSuccess: (firma) => qc.setQueryData([KEY, userId], firma),
  });
}

/** Tinta de un píxel: 0 = papel, 255 = trazo. Tolera sombras suaves de una foto. */
export const tinta = (r: number, g: number, b: number, a = 255) => {
  const claridad = 0.3 * r + 0.59 * g + 0.11 * b;
  return Math.round(Math.max(0, Math.min(1, (190 - claridad) / 80)) * a);
};

/** Convierte la foto o escaneo de una firma en un PNG sin fondo y recortado al trazo. */
export async function firmaDesdeImagen(f: File): Promise<string> {
  const img = await createImageBitmap(f);
  const k = Math.min(1, 1200 / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * k));
  const h = Math.max(1, Math.round(img.height * k));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h);
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let i = 0; i < px.data.length; i += 4) {
    const t = tinta(px.data[i]!, px.data[i + 1]!, px.data[i + 2]!, px.data[i + 3]!);
    px.data.set([15, 23, 42, t], i);
    if (t > 127) {
      const n = i / 4;
      const x = n % w;
      const y = Math.floor(n / w);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  if (x1 < 0) throw new Error("No se distingue la firma. Usa una foto clara sobre papel blanco.");
  ctx.putImageData(px, 0, 0);
  const [cw, ch] = [x1 - x0 + 1, y1 - y0 + 1];
  const z = Math.min(1, 660 / cw, 224 / ch);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(cw * z));
  out.height = Math.max(1, Math.round(ch * z));
  out.getContext("2d")!.drawImage(c, x0, y0, cw, ch, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}
