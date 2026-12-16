-- Monitoreo de impresoras en vivo: un agente en la red de la empresa lee las impresoras por SNMP
-- cada pocos minutos y envía las lecturas con su clave. Solo los usuarios de la empresa las leen.

CREATE TABLE public.impresora_lecturas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  leido_at timestamptz NOT NULL DEFAULT now(),
  agente text NOT NULL DEFAULT '',
  ip text NOT NULL,
  nombre text NOT NULL DEFAULT '',
  serie text NOT NULL DEFAULT '',
  mac text NOT NULL DEFAULT '',
  modelo text NOT NULL DEFAULT '',
  responde boolean NOT NULL,
  estado text NOT NULL DEFAULT '',
  contador_total bigint,
  contadores jsonb NOT NULL DEFAULT '{}'::jsonb,
  toner jsonb NOT NULL DEFAULT '[]'::jsonb,
  errores text[] NOT NULL DEFAULT '{}'
);
CREATE INDEX impresora_lecturas_ip_fecha ON public.impresora_lecturas (ip, leido_at DESC);
CREATE INDEX impresora_lecturas_fecha ON public.impresora_lecturas (leido_at DESC);
GRANT SELECT ON public.impresora_lecturas TO authenticated;
GRANT ALL ON public.impresora_lecturas TO service_role;
ALTER TABLE public.impresora_lecturas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Company users read impresora lecturas" ON public.impresora_lecturas
  FOR SELECT TO authenticated USING (public.is_company_user());

-- Agentes autorizados. Solo se guarda el hash de la clave: la clave se muestra una vez al crearla.
CREATE TABLE public.agentes_impresoras (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre text NOT NULL DEFAULT '',
  clave_hash text NOT NULL UNIQUE,
  activo boolean NOT NULL DEFAULT true,
  creado_at timestamptz NOT NULL DEFAULT now(),
  creado_por text NOT NULL DEFAULT '',
  ultimo_contacto timestamptz
);
GRANT SELECT ON public.agentes_impresoras TO authenticated;
GRANT ALL ON public.agentes_impresoras TO service_role;
ALTER TABLE public.agentes_impresoras ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read agentes" ON public.agentes_impresoras
  FOR SELECT TO authenticated USING (public.is_company_user() AND public.has_role(auth.uid(), 'admin'));

-- Crea un agente y devuelve su clave (solo administradores). Las claves anteriores con el mismo nombre se desactivan.
CREATE OR REPLACE FUNCTION public.crear_agente_impresoras(nombre text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE clave text;
BEGIN
  IF NOT (public.is_company_user() AND public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Solo administradores pueden crear agentes';
  END IF;
  nombre := left(coalesce(nullif(trim(nombre), ''), 'Agente'), 80);
  UPDATE public.agentes_impresoras a SET activo = false WHERE a.nombre = crear_agente_impresoras.nombre;
  clave := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  INSERT INTO public.agentes_impresoras (nombre, clave_hash, creado_por)
  VALUES (nombre, encode(sha256(convert_to(clave, 'UTF8')), 'hex'), coalesce(auth.jwt() ->> 'email', ''));
  RETURN clave;
END $$;
REVOKE ALL ON FUNCTION public.crear_agente_impresoras(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_agente_impresoras(text) TO authenticated;

-- Recibe las lecturas del agente. Lo llama el agente con la clave publicable y su propia clave.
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
  -- Se guardan 13 meses de lecturas.
  DELETE FROM public.impresora_lecturas WHERE leido_at < now() - interval '13 months';
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.registrar_lecturas_impresoras(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_lecturas_impresoras(text, jsonb) TO anon, authenticated;

-- Última lectura de cada impresora (últimos 7 días). Respeta los permisos de quien consulta.
CREATE OR REPLACE FUNCTION public.ultimas_lecturas_impresoras()
RETURNS SETOF public.impresora_lecturas LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT DISTINCT ON (ip) * FROM public.impresora_lecturas
  WHERE leido_at > now() - interval '7 days'
  ORDER BY ip, leido_at DESC
$$;
GRANT EXECUTE ON FUNCTION public.ultimas_lecturas_impresoras() TO authenticated;

-- Páginas por día de cada impresora (diferencia del contador total dentro del día, hora de Chile).
CREATE OR REPLACE FUNCTION public.paginas_diarias_impresoras(dias integer DEFAULT 31)
RETURNS TABLE (ip text, dia date, paginas bigint, contador_final bigint)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT l.ip, (l.leido_at AT TIME ZONE 'America/Santiago')::date AS dia,
         max(l.contador_total) - min(l.contador_total) AS paginas, max(l.contador_total) AS contador_final
  FROM public.impresora_lecturas l
  WHERE l.leido_at > now() - make_interval(days => least(greatest(coalesce(dias, 31), 1), 400))
    AND l.contador_total IS NOT NULL
  GROUP BY 1, 2
  ORDER BY 1, 2
$$;
GRANT EXECUTE ON FUNCTION public.paginas_diarias_impresoras(integer) TO authenticated;
