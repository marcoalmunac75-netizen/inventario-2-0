import { useMemo } from "react";
import { getRouteApi, Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  LayoutGrid,
  List,
  Plus,
  Columns3,
  Users,
  LogOut,
  Briefcase,
  ChevronDown,
  ShieldAlert,
  RefreshCcw,
  Sparkles,
  FileSignature,
  History,
  Printer,
  QrCode,
  PackageCheck,
  FileDown,
  Download,
  Hourglass,
  ArrowLeftRight,
  Activity,
  Mail,
  Handshake,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut, useIsAdmin, useProfile } from "@/lib/auth";
import { estadoGarantia, hoyISO } from "@/lib/garantia";
import { exportarCsv, hoyArchivo } from "@/lib/exportar";
import { useInventory } from "@/lib/inventory";
import { DIAS_AVISO_LEASING, estadoLeasing, useLeasing } from "@/lib/leasing";

const items = [
  { to: "/", label: "Dashboard", icon: LayoutGrid, admin: false },
  { to: "/inventario", label: "Inventario", icon: List, admin: false },
  { to: "/leasing", label: "Leasing Activos", icon: Handshake, admin: false },
  { to: "/nuevo", label: "Nuevo activo", icon: Plus, admin: true },
] as const;

const itemsFinal = [{ to: "/usuarios", label: "Usuarios", icon: Users, admin: false }] as const;

/** Herramientas agrupadas bajo "Gestión". */
const gestion = [
  { to: "/garantias", label: "Garantías", detalle: "Por vencer y vencidas", icon: ShieldAlert },
  {
    to: "/renovacion",
    label: "Plan de renovación",
    detalle: "Qué equipos cambiar primero",
    icon: RefreshCcw,
  },
  {
    to: "/calidad",
    label: "Calidad de datos",
    detalle: "Corregir valores inconsistentes",
    icon: Sparkles,
  },
  {
    to: "/acta",
    label: "Acta de entrega",
    detalle: "PDF con firma del usuario",
    icon: FileSignature,
  },
  {
    to: "/devolucion",
    label: "Acta de devolución",
    detalle: "Equipos que devuelve una persona",
    icon: PackageCheck,
  },
  {
    to: "/historial",
    label: "Historial de activos",
    detalle: "Cambios de cada equipo",
    icon: History,
  },
  {
    to: "/etiquetas",
    label: "Etiquetas QR",
    detalle: "Imprimir etiquetas para los equipos",
    icon: QrCode,
  },
  {
    to: "/impresoras",
    label: "Impresoras",
    detalle: "Monitoreo de las Ricoh (Tecnosop)",
    icon: Printer,
  },
] as const;

const authRoute = getRouteApi("/_authenticated");

export function AppHeader() {
  const { user } = authRoute.useRouteContext();
  const isAdmin = useIsAdmin(user.id);
  const profile = useProfile(user.id);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const visible = items.filter((it) => !it.admin || isAdmin);
  const { pathname } = useLocation();
  const enGestion = gestion.some((g) => pathname === g.to || pathname.startsWith(`${g.to}/`));
  const enReportes = ["/reportes", "/antiguedad", "/movimientos", "/consumo-impresion"].includes(
    pathname,
  );
  const list = useInventory();
  const porVencer = useMemo(() => {
    const hoy = hoyISO();
    return list.filter((a) => estadoGarantia(a.garantia, hoy) === "por-vencer").length;
  }, [list]);

  const { data: contratos } = useLeasing();
  const leasingPorVencer = useMemo(
    () => (contratos ?? []).filter((c) => estadoLeasing(c) === "por-vencer").length,
    [contratos],
  );

  return (
    <header className="rounded-b-2xl bg-shell px-4 pb-4 pt-5 text-shell-foreground sm:rounded-2xl sm:mx-4 sm:mt-4">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-lg font-bold leading-tight">Inventario TI</div>
            <div className="text-xs text-shell-muted">Gerencia de Informática</div>
          </div>
          <div className="flex items-center gap-3 text-right">
            <div className="hidden sm:block">
              <div className="text-sm font-medium leading-tight">
                {profile?.full_name || user.email}
              </div>
              <div className="text-xs text-shell-muted">
                {isAdmin ? "Administrador" : "Solo lectura"}
              </div>
            </div>
            <button
              type="button"
              className="nav-pill"
              onClick={async () => {
                await signOut(queryClient);
                navigate({ to: "/auth", replace: true });
              }}
            >
              <LogOut className="h-4 w-4" />
              Salir
            </button>
          </div>
        </div>
        <nav
          className={`mt-4 grid grid-cols-2 gap-2 ${visible.length === 4 ? "md:grid-cols-4 lg:grid-cols-[repeat(7,auto)]" : "md:grid-cols-3 lg:grid-cols-[repeat(6,auto)]"}`}
        >
          {visible.map((it) => (
            <Link
              key={it.to}
              to={it.to}
              className="nav-pill"
              activeProps={{ className: "nav-pill-active" }}
              activeOptions={{ exact: it.to === "/" }}
            >
              <it.icon className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">{it.label}</span>
              {it.to === "/leasing" && leasingPorVencer > 0 && (
                <span
                  className="rounded-full bg-warning px-1.5 text-[10px] font-semibold leading-4 text-warning-foreground"
                  title={`${leasingPorVencer} contratos vencen en los próximos ${DIAS_AVISO_LEASING} días`}
                >
                  {leasingPorVencer}
                </span>
              )}
            </Link>
          ))}

          <DropdownMenu>
            <DropdownMenuTrigger
              className={`nav-pill ${enGestion ? "nav-pill-active" : ""}`}
              aria-current={enGestion ? "page" : undefined}
            >
              <Briefcase className="h-4 w-4" />
              Gestión
              {porVencer > 0 && (
                <span
                  className="rounded-full bg-warning px-1.5 text-[10px] font-semibold leading-4 text-warning-foreground"
                  title={`${porVencer} garantías por vencer`}
                >
                  {porVencer}
                </span>
              )}
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                Herramientas de gestión
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {gestion.map((g) => (
                <DropdownMenuItem key={g.to} asChild>
                  <Link to={g.to} className="flex cursor-pointer items-start gap-2.5 py-2">
                    <g.icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2 font-medium">
                        {g.label}
                        {g.to === "/garantias" && porVencer > 0 && (
                          <span className="rounded-full bg-warning/15 px-1.5 text-xs text-warning">
                            {porVencer} por vencer
                          </span>
                        )}
                      </span>
                      <span className="block text-xs text-muted-foreground">{g.detalle}</span>
                    </span>
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger
              className={`nav-pill ${enReportes ? "nav-pill-active" : ""}`}
              aria-current={enReportes ? "page" : undefined}
            >
              <Columns3 className="h-4 w-4" />
              Reportes
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                Reportes e informes
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to="/reportes" className="flex cursor-pointer items-start gap-2.5 py-2">
                  <Columns3 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Ver reportes</span>
                    <span className="block text-xs text-muted-foreground">
                      Indicadores por tipo, estado, empresa y área
                    </span>
                  </span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/antiguedad" className="flex cursor-pointer items-start gap-2.5 py-2">
                  <Hourglass className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Antigüedad del parque</span>
                    <span className="block text-xs text-muted-foreground">
                      Edad de los equipos por empresa, área y tipo
                    </span>
                  </span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/movimientos" className="flex cursor-pointer items-start gap-2.5 py-2">
                  <ArrowLeftRight className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Movimientos del mes</span>
                    <span className="block text-xs text-muted-foreground">
                      Altas, bajas, entregas, préstamos y traslados
                    </span>
                  </span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link
                  to="/consumo-impresion"
                  className="flex cursor-pointer items-start gap-2.5 py-2"
                >
                  <Printer className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Consumo de impresión</span>
                    <span className="block text-xs text-muted-foreground">
                      Páginas por impresora y ubicación, mes a mes
                    </span>
                  </span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link
                  to="/disponibilidad-impresoras"
                  className="flex cursor-pointer items-start gap-2.5 py-2"
                >
                  <Activity className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Disponibilidad de impresoras</span>
                    <span className="block text-xs text-muted-foreground">
                      Horas caídas, atascos y alertas del mes
                    </span>
                  </span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link
                  to="/resumen-semanal"
                  className="flex cursor-pointer items-start gap-2.5 py-2"
                >
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Resumen semanal</span>
                    <span className="block text-xs text-muted-foreground">
                      Correo de cada lunes: vista previa y envío
                    </span>
                  </span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link
                  to="/reportes"
                  search={{ imprimir: true }}
                  className="flex cursor-pointer items-start gap-2.5 py-2"
                >
                  <FileDown className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Exportar a PDF</span>
                    <span className="block text-xs text-muted-foreground">
                      Reporte de indicadores para imprimir o guardar
                    </span>
                  </span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                className="flex cursor-pointer items-start gap-2.5 py-2"
                disabled={list.length === 0}
                onSelect={() => exportarCsv(list, `inventario-ti-${hoyArchivo()}.csv`)}
              >
                <Download className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">Exportar a Excel (CSV)</span>
                  <span className="block text-xs text-muted-foreground">
                    Todo el inventario ({list.length} activos)
                  </span>
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {itemsFinal.map((it) => (
            <Link
              key={it.to}
              to={it.to}
              className="nav-pill"
              activeProps={{ className: "nav-pill-active" }}
            >
              <it.icon className="h-4 w-4" />
              {it.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

export function PageTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: number | string;
  hint: string;
  tone?: "default" | "success" | "warning" | "destructive";
}) {
  const toneClass = {
    default: "text-foreground",
    success: "text-success",
    warning: "text-warning",
    destructive: "text-destructive",
  }[tone];
  return (
    <div className="panel">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={`mt-1 text-3xl font-bold tabular-nums ${toneClass}`}>{value}</div>
      <div className="mt-2 text-xs">{hint}</div>
    </div>
  );
}

export const estadoTone = (e: string): "default" | "success" | "warning" | "destructive" =>
  e === "OPERATIVO" || e === "EQUIPO NUEVO"
    ? "success"
    : e === "GESTION CAMBIO DE EQUIPO" || e === "PENDIENTE DE VALIDAR"
      ? "warning"
      : e === "DAÑADO" || e === "BAJA"
        ? "destructive"
        : "default";

const PLURAL: Record<string, string> = {
  NOTEBOOK: "Notebooks",
  MONITOR: "Monitores",
  IMPRESORA: "Impresoras",
  PC: "PCs",
  UPS: "UPS",
  SWITCH: "Switches",
  "IMPRESORA DE CHEQUES": "Impresoras de cheques",
  NVR: "NVR",
  "MINI PC": "Mini PC",
  SERVIDOR: "Servidores",
  "FIREWALL / SEGURIDAD DE RED": "Firewall / Seg. de red",
  OPERATIVO: "Operativos",
  "EQUIPO NUEVO": "Equipos nuevos",
  REACONDICIONADO: "Reacondicionados",
  "GESTION CAMBIO DE EQUIPO": "Gestión cambio de equipo",
  "EN BODEGA": "En bodega",
  PRÉSTAMO: "En préstamo",
  "PENDIENTE DE VALIDAR": "Pendientes de validar",
  DAÑADO: "Dañados",
  BAJA: "De baja",
};
export const pretty = (v: string) => PLURAL[v] ?? v.charAt(0) + v.slice(1).toLowerCase();
