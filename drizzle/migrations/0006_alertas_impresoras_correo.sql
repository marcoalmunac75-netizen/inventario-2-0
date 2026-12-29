CREATE TABLE public.impresora_problemas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clave text NOT NULL UNIQUE,
  tipo text NOT NULL CHECK (tipo IN ('sin-respuesta', 'alerta', 'toner', 'agente')),
  ip text NOT NULL DEFAULT '',
  impresora text NOT NULL DEFAULT '',
  detalle text NOT NULL DEFAULT '',
  codigo text NOT NULL DEFAULT '',
  activo boolean NOT NULL DEFAULT true,
  inicio timestamptz NOT NULL DEFAULT now(),
  ultima_lectura timestamptz,
  notificado_en timestamptz,
  resuelto_at timestamptz,
  creado_at timestamptz NOT NULL DEFAULT now(),
  actualizado_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX impresora_problemas_activo_ip ON public.impresora_problemas (activo, ip);
GRANT SELECT ON public.impresora_problemas TO authenticated;
GRANT ALL ON public.impresora_problemas TO service_role;
ALTER TABLE public.impresora_problemas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Company users read impresora problemas" ON public.impresora_problemas
  FOR SELECT TO authenticated USING (public.is_company_user());

CREATE TABLE public.impresora_alertas_envios (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  creado_at timestamptz NOT NULL DEFAULT now(),
  tipo text NOT NULL,
  evento text NOT NULL,
  problema_id bigint REFERENCES public.impresora_problemas(id) ON DELETE SET NULL,
  impresora text NOT NULL DEFAULT '',
  ip text NOT NULL DEFAULT '',
  detalle text NOT NULL DEFAULT '',
  codigo text NOT NULL DEFAULT '',
  porcentaje integer,
  leido_at timestamptz,
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'enviado', 'fallido')),
  intentos integer NOT NULL DEFAULT 0,
  ultimo_error text NOT NULL DEFAULT '',
  asunto text NOT NULL DEFAULT '',
  enviado_at timestamptz
);
CREATE INDEX impresora_alertas_envios_pendientes ON public.impresora_alertas_envios (estado, creado_at);
CREATE INDEX impresora_alertas_envios_fecha ON public.impresora_alertas_envios (creado_at DESC);
GRANT SELECT ON public.impresora_alertas_envios TO authenticated;
GRANT ALL ON public.impresora_alertas_envios TO service_role;
ALTER TABLE public.impresora_alertas_envios ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Company users read impresora alertas" ON public.impresora_alertas_envios
  FOR SELECT TO authenticated USING (public.is_company_user());

CREATE TABLE public.impresora_alertas_config (
  id text PRIMARY KEY,
  resumen_inicial_pendiente boolean NOT NULL DEFAULT true,
  actualizado_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.impresora_alertas_config TO service_role;
ALTER TABLE public.impresora_alertas_config ENABLE ROW LEVEL SECURITY;
INSERT INTO public.impresora_alertas_config (id) VALUES ('principal') ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.activar_problema_impresora(
  p_clave text,
  p_tipo text,
  p_ip text,
  p_impresora text,
  p_detalle text,
  p_codigo text,
  p_leido_at timestamptz,
  p_porcentaje integer DEFAULT NULL,
  p_demora_minutos integer DEFAULT 0
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cuando timestamptz := coalesce(p_leido_at, now());
  p public.impresora_problemas;
BEGIN
  INSERT INTO public.impresora_problemas
    (clave, tipo, ip, impresora, detalle, codigo, activo, inicio, ultima_lectura)
  VALUES
    (p_clave, p_tipo, p_ip, p_impresora, p_detalle, p_codigo, true, v_cuando, v_cuando)
  ON CONFLICT (clave) DO UPDATE SET
    activo = true,
    inicio = CASE WHEN public.impresora_problemas.activo
      THEN public.impresora_problemas.inicio ELSE EXCLUDED.inicio END,
    ultima_lectura = EXCLUDED.ultima_lectura,
    impresora = EXCLUDED.impresora,
    detalle = EXCLUDED.detalle,
    codigo = EXCLUDED.codigo,
    resuelto_at = NULL,
    notificado_en = CASE WHEN public.impresora_problemas.activo
      THEN public.impresora_problemas.notificado_en ELSE NULL END,
    actualizado_at = now();

  SELECT * INTO p FROM public.impresora_problemas WHERE clave = p_clave;
  IF p.notificado_en IS NULL
     AND v_cuando >= p.inicio + (greatest(coalesce(p_demora_minutos, 0), 0) || ' minutes')::interval THEN
    INSERT INTO public.impresora_alertas_envios
      (tipo, evento, problema_id, impresora, ip, detalle, codigo, porcentaje, leido_at)
    VALUES
      (p.tipo, 'inicio', p.id, p.impresora, p.ip, p.detalle, p.codigo, p_porcentaje, v_cuando);
    UPDATE public.impresora_problemas
      SET notificado_en = now(), actualizado_at = now()
      WHERE id = p.id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.activar_problema_impresora(text, text, text, text, text, text, timestamptz, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activar_problema_impresora(text, text, text, text, text, text, timestamptz, integer, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.resolver_problema_impresora(
  p_clave text,
  p_leido_at timestamptz,
  p_porcentaje integer DEFAULT NULL
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cuando timestamptz := coalesce(p_leido_at, now());
  p public.impresora_problemas;
BEGIN
  SELECT * INTO p FROM public.impresora_problemas WHERE clave = p_clave;
  IF NOT FOUND OR NOT p.activo THEN RETURN; END IF;

  UPDATE public.impresora_problemas
    SET activo = false, resuelto_at = v_cuando, actualizado_at = now()
    WHERE id = p.id;

  IF p.notificado_en IS NOT NULL THEN
    INSERT INTO public.impresora_alertas_envios
      (tipo, evento, problema_id, impresora, ip, detalle, codigo, porcentaje, leido_at)
    VALUES
      (p.tipo, 'resolucion', p.id, p.impresora, p.ip, p.detalle, p.codigo, p_porcentaje, v_cuando);
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.resolver_problema_impresora(text, timestamptz, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolver_problema_impresora(text, timestamptz, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.evaluar_alertas_impresoras(p_ips text[] DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r RECORD;
  t RECORD;
  p RECORD;
  v_caida boolean;
  v_clave text;
  v_error text;
  v_claves text[];
  v_nombre text;
  v_normal text;
  v_pct_texto text;
  v_pct integer;
  v_codigo text;
BEGIN
  FOR r IN
    SELECT DISTINCT ON (l.ip) l.*
    FROM public.impresora_lecturas l
    WHERE (p_ips IS NULL OR l.ip = ANY(p_ips))
      AND l.leido_at > now() - interval '7 days'
    ORDER BY l.ip, l.leido_at DESC
  LOOP
    v_caida := (NOT r.responde OR r.estado = 'detenida');
    v_clave := r.ip || '|sin-respuesta|';
    IF v_caida THEN
      PERFORM public.activar_problema_impresora(
        v_clave, 'sin-respuesta', r.ip, coalesce(nullif(r.nombre, ''), r.ip),
        'Sin respuesta durante 10 minutos o más', 'sin-respuesta', r.leido_at, NULL, 10
      );
    ELSE
      PERFORM public.resolver_problema_impresora(v_clave, r.leido_at, NULL);
    END IF;

    -- Sin respuesta no hay datos nuevos de causas ni de tóner: no se interpretan como cero.
    IF v_caida THEN CONTINUE; END IF;

    v_claves := ARRAY[]::text[];
    IF coalesce(array_length(r.errores, 1), 0) > 0 THEN
      FOREACH v_error IN ARRAY r.errores LOOP
        v_error := trim(coalesce(v_error, ''));
        -- El tóner se evalúa por color más abajo; no se duplica como alerta general.
        IF v_error = '' OR v_error ~* 't[oó]ner' THEN CONTINUE; END IF;
        v_clave := r.ip || '|alerta|' || lower(v_error);
        v_claves := array_append(v_claves, v_clave);
        PERFORM public.activar_problema_impresora(
          v_clave, 'alerta', r.ip, coalesce(nullif(r.nombre, ''), r.ip),
          v_error, v_error, r.leido_at, NULL, 0
        );
      END LOOP;
    END IF;

    -- Una advertencia sin texto conserva el código disponible y declara la causa desconocida.
    IF r.estado = 'advertencia' AND coalesce(array_length(r.errores, 1), 0) = 0 THEN
      v_codigo := coalesce(
        r.contadores->>'codigo', r.contadores->>'error_code', r.contadores->>'error',
        nullif(r.estado, ''), 'advertencia'
      );
      v_clave := r.ip || '|alerta|causa-no-informada|' || lower(v_codigo);
      v_claves := array_append(v_claves, v_clave);
      PERFORM public.activar_problema_impresora(
        v_clave, 'alerta', r.ip, coalesce(nullif(r.nombre, ''), r.ip),
        'causa no informada', v_codigo, r.leido_at, NULL, 0
      );
    END IF;

    -- Cualquier alerta que ya no aparece en una lectura con respuesta se resuelve.
    FOR p IN
      SELECT * FROM public.impresora_problemas
      WHERE ip = r.ip AND tipo = 'alerta' AND activo
    LOOP
      IF NOT (p.clave = ANY(v_claves)) THEN
        PERFORM public.resolver_problema_impresora(p.clave, r.leido_at, NULL);
      END IF;
    END LOOP;

    -- Cada consumible se evalúa por separado. Un dato vacío no cambia el estado anterior.
    FOR t IN
      SELECT value FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(r.toner) = 'array' THEN r.toner ELSE '[]'::jsonb END
      )
    LOOP
      v_nombre := trim(coalesce(t.value->>'nombre', ''));
      v_normal := lower(translate(v_nombre, 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU'));
      v_normal := trim(regexp_replace(v_normal, 'toner|cartucho|cartridge', '', 'gi'));
      v_normal := trim(regexp_replace(v_normal, '[[:space:]]+', ' ', 'g'));
      IF v_normal = '' THEN v_normal := 'general'; END IF;
      IF v_normal ~ 'waste|residu|desecho|drum|tambor|fuser|fusor' THEN CONTINUE; END IF;

      v_pct_texto := trim(coalesce(t.value->>'pct', ''));
      IF v_pct_texto !~ '^[0-9]+([.][0-9]+)?$' THEN CONTINUE; END IF;
      v_pct := least(100, greatest(0, round(v_pct_texto::numeric)::integer));
      v_clave := r.ip || '|toner|' || v_normal;
      IF v_pct <= 10 THEN
        PERFORM public.activar_problema_impresora(
          v_clave, 'toner', r.ip, coalesce(nullif(r.nombre, ''), r.ip),
          v_nombre, v_normal, r.leido_at, v_pct, 0
        );
      ELSIF v_pct > 20 THEN
        PERFORM public.resolver_problema_impresora(v_clave, r.leido_at, v_pct);
      END IF;
    END LOOP;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.evaluar_alertas_impresoras(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluar_alertas_impresoras(text[]) TO service_role;

CREATE OR REPLACE FUNCTION public.evaluar_agentes_impresoras()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a RECORD;
  v_clave text;
  v_desde timestamptz;
  v_detalle text;
BEGIN
  FOR a IN SELECT * FROM public.agentes_impresoras WHERE activo LOOP
    v_clave := 'agente|' || a.id::text;
    v_desde := coalesce(a.ultimo_contacto, a.creado_at);
    IF v_desde <= now() - interval '15 minutes' THEN
      v_detalle := 'Sin lecturas del agente durante 15 minutos o más. Último contacto: ' ||
        to_char(v_desde AT TIME ZONE 'America/Santiago', 'DD-MM-YYYY HH24:MI');
      PERFORM public.activar_problema_impresora(
        v_clave, 'agente', '', 'Agente: ' || a.nombre, v_detalle,
        'sin-lecturas-agente', now(), NULL, 0
      );
    ELSE
      PERFORM public.resolver_problema_impresora(v_clave, now(), NULL);
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.evaluar_agentes_impresoras() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluar_agentes_impresoras() TO service_role;

CREATE OR REPLACE FUNCTION public.marcar_envios_impresoras(
  p_ids bigint[],
  p_estado text,
  p_error text DEFAULT '',
  p_asunto text DEFAULT ''
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.impresora_alertas_envios
  SET estado = p_estado,
      intentos = intentos + 1,
      ultimo_error = left(coalesce(p_error, ''), 1000),
      asunto = left(coalesce(p_asunto, ''), 300),
      enviado_at = CASE WHEN p_estado = 'enviado' THEN now() ELSE enviado_at END
  WHERE id = ANY(p_ids);
END $$;
REVOKE ALL ON FUNCTION public.marcar_envios_impresoras(bigint[], text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.marcar_envios_impresoras(bigint[], text, text, text) TO service_role;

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
  PERFORM public.evaluar_alertas_impresoras(ARRAY(
    SELECT DISTINCT left(coalesce(x.ip, ''), 45)
    FROM jsonb_to_recordset(lecturas) AS x(ip text)
    WHERE coalesce(x.ip, '') <> ''
  ));
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.registrar_lecturas_impresoras(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_lecturas_impresoras(text, jsonb) TO anon, authenticated;