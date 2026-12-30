export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      actas: {
        Row: {
          activo_id: string
          creado_at: string
          creado_email: string
          creado_por: string | null
          datos: Json
          fecha: string
          firma_entrega: string | null
          firma_recibe: string | null
          id: string
          numero: string
          recibe: string
          rut: string
          version: number
        }
        Insert: {
          activo_id: string
          creado_at?: string
          creado_email?: string
          creado_por?: string | null
          datos: Json
          fecha: string
          firma_entrega?: string | null
          firma_recibe?: string | null
          id?: string
          numero: string
          recibe: string
          rut?: string
          version?: number
        }
        Update: {
          activo_id?: string
          creado_at?: string
          creado_email?: string
          creado_por?: string | null
          datos?: Json
          fecha?: string
          firma_entrega?: string | null
          firma_recibe?: string | null
          id?: string
          numero?: string
          recibe?: string
          rut?: string
          version?: number
        }
        Relationships: []
      }
      activo_eventos: {
        Row: {
          activo_id: string
          campo: string
          creado_at: string
          id: number
          tipo_evento: string
          usuario: string | null
          usuario_email: string
          valor_anterior: string
          valor_nuevo: string
        }
        ComputedFields: never
        Insert: {
          activo_id: string
          campo?: string
          creado_at?: string
          id?: never
          tipo_evento: string
          usuario?: string | null
          usuario_email?: string
          valor_anterior?: string
          valor_nuevo?: string
        }
        Update: {
          activo_id?: string
          campo?: string
          creado_at?: string
          id?: never
          tipo_evento?: string
          usuario?: string | null
          usuario_email?: string
          valor_anterior?: string
          valor_nuevo?: string
        }
        Relationships: []
      }
      activos: {
        Row: {
          area: string
          created_at: string
          disco: string
          empresa: string
          estado: string
          fecha_entrega: string
          garantia: string
          id: string
          ip: string
          mac: string
          marca: string
          modelo: string
          n_inventario: string
          observaciones: string
          ram: string
          responsable: string
          serie: string
          so: string
          tipo: string
          ubicacion: string
          updated_at: string
          usuario: string
        }
        ComputedFields: never
        Insert: {
          area?: string
          created_at?: string
          disco?: string
          empresa?: string
          estado?: string
          fecha_entrega?: string
          garantia?: string
          id: string
          ip?: string
          mac?: string
          marca?: string
          modelo?: string
          n_inventario?: string
          observaciones?: string
          ram?: string
          responsable?: string
          serie?: string
          so?: string
          tipo?: string
          ubicacion?: string
          updated_at?: string
          usuario?: string
        }
        Update: {
          area?: string
          created_at?: string
          disco?: string
          empresa?: string
          estado?: string
          fecha_entrega?: string
          garantia?: string
          id?: string
          ip?: string
          mac?: string
          marca?: string
          modelo?: string
          n_inventario?: string
          observaciones?: string
          ram?: string
          responsable?: string
          serie?: string
          so?: string
          tipo?: string
          ubicacion?: string
          updated_at?: string
          usuario?: string
        }
        Relationships: []
      }
      activos_respaldos: {
        Row: {
          creado_at: string
          datos: NonNullable<Json>
          id: number
          total: number
          usuario: string | null
          usuario_email: string
        }
        ComputedFields: never
        Insert: {
          creado_at?: string
          datos?: NonNullable<Json>
          id?: never
          total?: number
          usuario?: string | null
          usuario_email?: string
        }
        Update: {
          creado_at?: string
          datos?: NonNullable<Json>
          id?: never
          total?: number
          usuario?: string | null
          usuario_email?: string
        }
        Relationships: []
      }
      agentes_impresoras: {
        Row: {
          activo: boolean
          clave_hash: string
          creado_at: string
          creado_por: string
          id: number
          nombre: string
          ultimo_contacto: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          clave_hash: string
          creado_at?: string
          creado_por?: string
          id?: never
          nombre?: string
          ultimo_contacto?: string | null
        }
        Update: {
          activo?: boolean
          clave_hash?: string
          creado_at?: string
          creado_por?: string
          id?: never
          nombre?: string
          ultimo_contacto?: string | null
        }
        Relationships: []
      }
      impresora_alertas_config: {
        Row: {
          actualizado_at: string
          id: string
          resumen_inicial_pendiente: boolean
        }
        ComputedFields: never
        Insert: {
          actualizado_at?: string
          id: string
          resumen_inicial_pendiente?: boolean
        }
        Update: {
          actualizado_at?: string
          id?: string
          resumen_inicial_pendiente?: boolean
        }
        Relationships: []
      }
      impresora_alertas_envios: {
        Row: {
          asunto: string
          codigo: string
          creado_at: string
          detalle: string
          enviado_at: string | null
          estado: string
          evento: string
          id: number
          impresora: string
          intentos: number
          ip: string
          leido_at: string | null
          porcentaje: number | null
          problema_id: number | null
          tipo: string
          ultimo_error: string
        }
        ComputedFields: never
        Insert: {
          asunto?: string
          codigo?: string
          creado_at?: string
          detalle?: string
          enviado_at?: string | null
          estado?: string
          evento: string
          id?: never
          impresora?: string
          intentos?: number
          ip?: string
          leido_at?: string | null
          porcentaje?: number | null
          problema_id?: number | null
          tipo: string
          ultimo_error?: string
        }
        Update: {
          asunto?: string
          codigo?: string
          creado_at?: string
          detalle?: string
          enviado_at?: string | null
          estado?: string
          evento?: string
          id?: never
          impresora?: string
          intentos?: number
          ip?: string
          leido_at?: string | null
          porcentaje?: number | null
          problema_id?: number | null
          tipo?: string
          ultimo_error?: string
        }
        Relationships: [
          {
            foreignKeyName: "impresora_alertas_envios_problema_id_fkey"
            columns: ["problema_id"]
            isOneToOne: false
            referencedRelation: "impresora_problemas"
            referencedColumns: ["id"]
          },
        ]
      }
      impresora_lecturas: {
        Row: {
          agente: string
          contador_total: number | null
          contadores: NonNullable<Json>
          errores: string[]
          estado: string
          id: number
          ip: string
          leido_at: string
          mac: string
          modelo: string
          nombre: string
          responde: boolean
          serie: string
          toner: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          agente?: string
          contador_total?: number | null
          contadores?: NonNullable<Json>
          errores?: string[]
          estado?: string
          id?: never
          ip: string
          leido_at?: string
          mac?: string
          modelo?: string
          nombre?: string
          responde: boolean
          serie?: string
          toner?: NonNullable<Json>
        }
        Update: {
          agente?: string
          contador_total?: number | null
          contadores?: NonNullable<Json>
          errores?: string[]
          estado?: string
          id?: never
          ip?: string
          leido_at?: string
          mac?: string
          modelo?: string
          nombre?: string
          responde?: boolean
          serie?: string
          toner?: NonNullable<Json>
        }
        Relationships: []
      }
      impresora_problemas: {
        Row: {
          activo: boolean
          actualizado_at: string
          clave: string
          codigo: string
          creado_at: string
          detalle: string
          id: number
          impresora: string
          inicio: string
          ip: string
          notificado_en: string | null
          resuelto_at: string | null
          tipo: string
          ultima_lectura: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          actualizado_at?: string
          clave: string
          codigo?: string
          creado_at?: string
          detalle?: string
          id?: never
          impresora?: string
          inicio?: string
          ip?: string
          notificado_en?: string | null
          resuelto_at?: string | null
          tipo: string
          ultima_lectura?: string | null
        }
        Update: {
          activo?: boolean
          actualizado_at?: string
          clave?: string
          codigo?: string
          creado_at?: string
          detalle?: string
          id?: never
          impresora?: string
          inicio?: string
          ip?: string
          notificado_en?: string | null
          resuelto_at?: string | null
          tipo?: string
          ultima_lectura?: string | null
        }
        Relationships: []
      }
      firmas_usuarios: {
        Row: {
          actualizado_at: string
          firma: string
          user_id: string
        }
        Insert: {
          actualizado_at?: string
          firma: string
          user_id?: string
        }
        Update: {
          actualizado_at?: string
          firma?: string
          user_id?: string
        }
        Relationships: []
      }
      leasing_archivos: {
        Row: {
          contrato_id: number
          creado_at: string
          id: number
          nombre: string
          ruta: string
          tamano: number
        }
        ComputedFields: never
        Insert: {
          contrato_id: number
          creado_at?: string
          id?: never
          nombre: string
          ruta: string
          tamano?: number
        }
        Update: {
          contrato_id?: number
          creado_at?: string
          id?: never
          nombre?: string
          ruta?: string
          tamano?: number
        }
        Relationships: [
          {
            foreignKeyName: "leasing_archivos_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "leasing_contratos"
            referencedColumns: ["id"]
          },
        ]
      }
      leasing_contratos: {
        Row: {
          creado_at: string
          cuota: number
          cuotas: number | null
          empresa: string
          id: number
          inicio: string
          moneda: string
          numero: string
          observaciones: string
          opcion: string
          primera_cuota: string | null
          proveedor: string
          termino: string
          valor_uf: number | null
        }
        ComputedFields: never
        Insert: {
          creado_at?: string
          cuota?: number
          cuotas?: number | null
          empresa?: string
          id?: never
          inicio: string
          moneda?: string
          numero?: string
          observaciones?: string
          opcion?: string
          primera_cuota?: string | null
          proveedor: string
          termino: string
          valor_uf?: number | null
        }
        Update: {
          creado_at?: string
          cuota?: number
          cuotas?: number | null
          empresa?: string
          id?: never
          inicio?: string
          moneda?: string
          numero?: string
          observaciones?: string
          opcion?: string
          primera_cuota?: string | null
          proveedor?: string
          termino?: string
          valor_uf?: number | null
        }
        Relationships: []
      }
      leasing_equipos: {
        Row: {
          area: string
          contrato_id: number
          empresa: string
          garantia: string | null
          id: number
          marca: string
          modelo: string
          serie: string
          tipo: string
          ubicacion: string
          usuario: string
        }
        ComputedFields: never
        Insert: {
          area?: string
          contrato_id: number
          empresa?: string
          garantia?: string | null
          id?: never
          marca?: string
          modelo?: string
          serie?: string
          tipo?: string
          ubicacion?: string
          usuario?: string
        }
        Update: {
          area?: string
          contrato_id?: number
          empresa?: string
          garantia?: string | null
          id?: never
          marca?: string
          modelo?: string
          serie?: string
          tipo?: string
          ubicacion?: string
          usuario?: string
        }
        Relationships: [
          {
            foreignKeyName: "leasing_equipos_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "leasing_contratos"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string
          full_name?: string
          id: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string
          id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      activar_problema_impresora: {
        Args: {
          p_clave: string
          p_codigo: string
          p_demora_minutos?: number
          p_detalle: string
          p_impresora: string
          p_ip: string
          p_leido_at: string
          p_porcentaje?: number
          p_tipo: string
        }
        Returns: undefined
      }
      crear_agente_impresoras: { Args: { nombre: string }; Returns: string }
      evaluar_agentes_impresoras: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      evaluar_alertas_impresoras: {
        Args: { p_ips?: string[] }
        Returns: undefined
      }
      guardar_leasing: {
        Args: { contrato: Json; equipos: Json }
        Returns: number
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_company_user: { Args: Record<PropertyKey, never>; Returns: boolean }
      marcar_envios_impresoras: {
        Args: {
          p_asunto?: string
          p_error?: string
          p_estado: string
          p_ids: number[]
        }
        Returns: undefined
      }
      paginas_diarias_impresoras: {
        Args: { dias?: number }
        Returns: {
          contador_final: number
          dia: string
          ip: string
          paginas: number
        }[]
      }
      reemplazar_inventario: { Args: { nuevos: Json }; Returns: Json }
      registrar_lecturas_impresoras: {
        Args: { clave: string; lecturas: Json }
        Returns: number
      }
      resolver_problema_impresora: {
        Args: { p_clave: string; p_leido_at: string; p_porcentaje?: number }
        Returns: undefined
      }
      ultimas_lecturas_impresoras: {
        Args: Record<PropertyKey, never>
        Returns: {
          agente: string
          contador_total: number | null
          contadores: NonNullable<Json>
          errores: string[]
          estado: string
          id: number
          ip: string
          leido_at: string
          mac: string
          modelo: string
          nombre: string
          responde: boolean
          serie: string
          toner: NonNullable<Json>
        }[]
        SetofOptions: {
          from: "*"
          to: "impresora_lecturas"
          isOneToOne: false
          isSetofReturn: true
        }
      }
    }
    Enums: {
      app_role: "admin" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
