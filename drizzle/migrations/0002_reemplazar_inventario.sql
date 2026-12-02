CREATE TABLE public.activos_respaldos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  creado_at timestamptz NOT NULL DEFAULT now(),
  usuario uuid,
  usuario_email text NOT NULL DEFAULT '',
  total integer NOT NULL DEFAULT 0,
  datos jsonb NOT NULL DEFAULT '[]'::jsonb
);
GRANT SELECT ON public.activos_respaldos TO authenticated;
GRANT ALL ON public.activos_respaldos TO service_role;
ALTER TABLE public.activos_respaldos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read respaldos" ON public.activos_respaldos FOR SELECT TO authenticated
  USING (public.is_company_user() AND public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.reemplazar_inventario(nuevos jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r_id bigint; n_ant integer; n_new integer;
BEGIN
  IF NOT (public.is_company_user() AND public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Solo administradores pueden reemplazar el inventario';
  END IF;
  IF jsonb_typeof(nuevos) <> 'array' OR jsonb_array_length(nuevos) = 0 THEN
    RAISE EXCEPTION 'El archivo no trae activos';
  END IF;
  SELECT count(*) INTO n_ant FROM public.activos;
  INSERT INTO public.activos_respaldos (usuario, usuario_email, total, datos)
  SELECT auth.uid(), coalesce(auth.jwt() ->> 'email', ''), n_ant, coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb)
  FROM public.activos a RETURNING id INTO r_id;
  DELETE FROM public.activos WHERE true;
  INSERT INTO public.activos (id, tipo, marca, modelo, serie, n_inventario, usuario, area, ubicacion, estado,
    fecha_entrega, garantia, so, ram, disco, ip, mac, responsable, observaciones, empresa)
  SELECT coalesce(x.id,''), coalesce(x.tipo,''), coalesce(x.marca,''), coalesce(x.modelo,''), coalesce(x.serie,''),
    coalesce(x.n_inventario,''), coalesce(x.usuario,''), coalesce(x.area,''), coalesce(x.ubicacion,''), coalesce(x.estado,''),
    coalesce(x.fecha_entrega,''), coalesce(x.garantia,''), coalesce(x.so,''), coalesce(x.ram,''), coalesce(x.disco,''),
    coalesce(x.ip,''), coalesce(x.mac,''), coalesce(x.responsable,''), coalesce(x.observaciones,''), coalesce(x.empresa,'')
  FROM jsonb_populate_recordset(NULL::public.activos, nuevos) x
  ORDER BY (coalesce(x.id,'') = ''), x.id;
  GET DIAGNOSTICS n_new = ROW_COUNT;
  RETURN jsonb_build_object('respaldo_id', r_id, 'anteriores', n_ant, 'nuevos', n_new);
END $$;
REVOKE ALL ON FUNCTION public.reemplazar_inventario(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reemplazar_inventario(jsonb) TO authenticated;