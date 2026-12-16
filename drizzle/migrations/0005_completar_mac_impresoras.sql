ALTER TABLE public.impresora_lecturas ADD COLUMN IF NOT EXISTS mac text NOT NULL DEFAULT '';
CREATE OR REPLACE FUNCTION public.registrar_lecturas_impresoras(clave text, lecturas jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ag public.agentes_impresoras; n integer;
BEGIN
  SELECT * INTO ag FROM public.agentes_impresoras
  WHERE clave_hash = encode(sha256(convert_to(coalesce(clave, ''), 'UTF8')), 'hex') AND activo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Clave de agente no valida' USING ERRCODE = '28000';
  END IF;
  IF jsonb_typeof(lecturas) <> 'array' OR jsonb_array_length(lecturas) = 0 OR jsonb_array_length(lecturas) > 500 THEN
    RAISE EXCEPTION 'Las lecturas deben ser una lista de 1 a 500 elementos';
  END IF;
  INSERT INTO public.impresora_lecturas
    (leido_at, agente, ip, nombre, serie, mac, modelo, responde, estado, contador_total, contadores, toner, errores)
  SELECT
    CASE WHEN x.leido_at BETWEEN now() - interval '2 days' AND now() + interval '10 minutes' THEN x.leido_at ELSE now() END,
    left(ag.nombre, 80), left(coalesce(x.ip, ''), 45), left(coalesce(x.nombre, ''), 120), left(coalesce(x.serie, ''), 60), left(upper(coalesce(x.mac, '')), 17),
    left(coalesce(x.modelo, ''), 120), coalesce(x.responde, false), left(coalesce(x.estado, ''), 40), x.contador_total,
    CASE WHEN jsonb_typeof(x.contadores) = 'object' THEN x.contadores ELSE '{}'::jsonb END,
    CASE WHEN jsonb_typeof(x.toner) = 'array' THEN x.toner ELSE '[]'::jsonb END,
    coalesce(x.errores, '{}')
  FROM jsonb_to_recordset(lecturas) AS x(
    leido_at timestamptz, ip text, nombre text, serie text, mac text, modelo text, responde boolean, estado text,
    contador_total bigint, contadores jsonb, toner jsonb, errores text[])
  WHERE coalesce(x.ip, '') <> '';
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE public.agentes_impresoras SET ultimo_contacto = now() WHERE id = ag.id;
  DELETE FROM public.impresora_lecturas WHERE leido_at < now() - interval '13 months';
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.registrar_lecturas_impresoras(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_lecturas_impresoras(text, jsonb) TO anon, authenticated;