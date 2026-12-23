"use client";

import {
  ChevronRight,
  Search,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ParticipationItem, TournamentListItem } from "@/lib/data/tournaments";
import { cn } from "@/lib/utils";
import { OrganizedTournamentCard, ParticipationCard } from "./tournament-card";

export type TabKey = "all" | "organized" | "participating";

interface TournamentDashboardProps {
  organized: TournamentListItem[];
  participations: ParticipationItem[];
  defaultTab?: TabKey;
  /** Cuenta de jugador sin torneos que co-administre: solo muestra "Participo" (D-122). */
  hideOrganized?: boolean;
}

export function TournamentDashboard({
  organized,
  participations,
  defaultTab = "all",
  hideOrganized = false,
}: TournamentDashboardProps) {
  const [selectedTab, setActiveTab] = useState<TabKey>(defaultTab);
  const activeTab: TabKey = hideOrganized ? "participating" : selectedTab;
  const [searchQuery, setSearchQuery] = useState("");
  const [isOrganizedOpen, setIsOrganizedOpen] = useState(true);
  const [isParticipatingOpen, setIsParticipatingOpen] = useState(true);

  // Con búsqueda de texto forzar la visualización desplegada para ver los resultados
  const effectiveOrganizedOpen = searchQuery ? true : isOrganizedOpen;
  const effectiveParticipatingOpen = searchQuery ? true : isParticipatingOpen;

  // Torneos activos (no finalizados)
  const activeOrganized = useMemo(
    () => organized.filter((t) => t.status !== "finished"),
    [organized]
  );

  // Filtrado reactivo por texto de búsqueda
  const filteredActiveOrganized = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return activeOrganized;
    return activeOrganized.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.sportName.toLowerCase().includes(q)
    );
  }, [activeOrganized, searchQuery]);

  const filteredParticipations = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return participations;
    return participations.filter(
      (p) =>
        p.tournament.name.toLowerCase().includes(q) ||
        p.tournament.sportName.toLowerCase().includes(q) ||
        p.teamName.toLowerCase().includes(q)
    );
  }, [participations, searchQuery]);

  const showActiveOrganized = activeTab === "all" || activeTab === "organized";
  const showParticipations = activeTab === "all" || activeTab === "participating";

  const totalResults =
    (showActiveOrganized ? filteredActiveOrganized.length : 0) +
    (showParticipations ? filteredParticipations.length : 0);

  return (
    <div className="space-y-5">
      {/* Barra de Herramientas: Segmented Control + Buscador Instantáneo */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Segmented Control / Tabs */}
        {hideOrganized ? (
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Todos mis torneos
          </h2>
        ) : (
          <div className="grid w-full grid-cols-3 items-center gap-1 rounded-full bg-white dark:bg-zinc-900/80 p-1 border border-zinc-200 dark:border-zinc-800 shadow-2xs text-xs font-medium sm:inline-grid sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab("all")}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 transition-all whitespace-nowrap",
                activeTab === "all"
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold shadow-xs"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              )}
            >
              <span>Todos</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums font-mono",
                  activeTab === "all"
                    ? "bg-white/20 text-white dark:bg-zinc-950/15 dark:text-zinc-950"
                    : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                )}
              >
                {activeOrganized.length + participations.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("organized");
                setIsOrganizedOpen(true);
              }}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 transition-all whitespace-nowrap",
                activeTab === "organized"
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold shadow-xs"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              )}
            >
              <span>Organizo</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums font-mono",
                  activeTab === "organized"
                    ? "bg-white/20 text-white dark:bg-zinc-950/15 dark:text-zinc-950"
                    : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                )}
              >
                {activeOrganized.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("participating");
                setIsParticipatingOpen(true);
              }}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 transition-all whitespace-nowrap",
                activeTab === "participating"
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold shadow-xs"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              )}
            >
              <span>Participo</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums font-mono",
                  activeTab === "participating"
                    ? "bg-white/20 text-white dark:bg-zinc-950/15 dark:text-zinc-950"
                    : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                )}
              >
                {participations.length}
              </span>
            </button>
          </div>
        )}

        {/* Buscador reactivo */}
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400 dark:text-zinc-500" aria-hidden="true" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar torneo o equipo..."
            className="h-9 pl-9 pr-8 text-xs bg-white dark:bg-zinc-900/80 rounded-xl border border-zinc-200 dark:border-zinc-800 focus:border-zinc-400 dark:focus:border-zinc-600 shadow-2xs"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              aria-label="Limpiar búsqueda"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Empty state si el filtro por texto no encontró coincidencias */}
      {searchQuery && totalResults === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900/60 p-8 text-center">
          <p className="text-sm font-medium text-foreground">
            No se encontraron torneos con &quot;{searchQuery}&quot;
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Revisá la ortografía o probá con otro nombre de deporte o torneo.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSearchQuery("")}
            className="mt-4 border-zinc-200 dark:border-zinc-800"
          >
            Restablecer búsqueda
          </Button>
        </div>
      ) : null}

      {/* 1. Sección: Torneos activos que organizo */}
      {showActiveOrganized && (!searchQuery || filteredActiveOrganized.length > 0) ? (
        <section
          aria-labelledby="organizo"
          className="overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 shadow-xs transition-colors"
        >
          <button
            type="button"
            onClick={() => setIsOrganizedOpen((prev) => !prev)}
            aria-expanded={effectiveOrganizedOpen}
            aria-controls="organizo-panel"
            className="flex w-full cursor-pointer items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                <Trophy className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="organizo" className="text-base font-semibold text-foreground leading-tight">
                    Organizo
                  </h2>
                  <Badge
                    variant="secondary"
                    className="rounded-full bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 border-0 text-xs font-medium"
                  >
                    {filteredActiveOrganized.length} {filteredActiveOrganized.length === 1 ? "torneo" : "torneos"}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Torneos activos bajo tu administración
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 text-zinc-400 dark:text-zinc-500">
              {filteredActiveOrganized.length > 0 ? (
                <span className="hidden sm:inline text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {effectiveOrganizedOpen ? "Ocultar" : "Ver torneos"}
                </span>
              ) : null}
              <ChevronRight
                className={cn(
                  "size-4 transition-transform duration-200",
                  effectiveOrganizedOpen && "rotate-90"
                )}
                aria-hidden="true"
              />
            </div>
          </button>

          {effectiveOrganizedOpen && (
            <div
              id="organizo-panel"
              className="border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/30 p-3.5 sm:p-4"
            >
              {filteredActiveOrganized.length === 0 ? (
                <p className="py-3 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  Todavía no organizás ningún torneo.
                </p>
              ) : (
                <div className={filteredActiveOrganized.length === 1 ? "max-w-2xl" : "grid grid-cols-1 md:grid-cols-2 gap-4"}>
                  {filteredActiveOrganized.map((tournament) => (
                    <OrganizedTournamentCard
                      key={tournament.id}
                      tournament={tournament}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      ) : null}

      {/* 2. Sección: Torneos donde participo */}
      {showParticipations && (!searchQuery || filteredParticipations.length > 0) ? (
        <section
          aria-labelledby="participo"
          className="overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 shadow-xs transition-colors"
        >
          <button
            type="button"
            onClick={() => setIsParticipatingOpen((prev) => !prev)}
            aria-expanded={effectiveParticipatingOpen}
            aria-controls="participo-panel"
            className="flex w-full cursor-pointer items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                <Users className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="participo" className="text-base font-semibold text-foreground leading-tight">
                    Participo
                  </h2>
                  <Badge
                    variant="secondary"
                    className="rounded-full bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 border-0 text-xs font-medium"
                  >
                    {filteredParticipations.length} {filteredParticipations.length === 1 ? "torneo" : "torneos"}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Torneos donde estás inscripto con tu pareja o equipo
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 text-zinc-400 dark:text-zinc-500">
              {filteredParticipations.length > 0 ? (
                <span className="hidden sm:inline text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {effectiveParticipatingOpen ? "Ocultar" : "Ver torneos"}
                </span>
              ) : null}
              <ChevronRight
                className={cn(
                  "size-4 transition-transform duration-200",
                  effectiveParticipatingOpen && "rotate-90"
                )}
                aria-hidden="true"
              />
            </div>
          </button>

          {effectiveParticipatingOpen && (
            <div
              id="participo-panel"
              className="border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/30 p-3.5 sm:p-4"
            >
              {filteredParticipations.length === 0 ? (
                <p className="py-3 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  Todavía no estás inscripto en ningún torneo.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredParticipations.map((participation) => (
                    <ParticipationCard
                      key={participation.teamId}
                      participation={participation}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
