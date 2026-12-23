import { CalendarDays, CheckCircle2, ChevronRight, Layers, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import type { ParticipationItem, TournamentListItem } from "@/lib/data/tournaments";
import { formatDateRange } from "@/lib/dates";
import { approvedTeamsLabel } from "@/lib/domain/tournament-status";
import { isFootballSport } from "@/lib/domain/roster-parser";
import { cn } from "@/lib/utils";
import { StatusBadge, TeamStatusBadge, getSportEmoji } from "./status-badge";

/** Tarjeta táctil moderna de un torneo que organiza el usuario (estilo Linear/Vercel). */
export function OrganizedTournamentCard({ tournament }: { tournament: TournamentListItem }) {
  const categories = tournament.categories ?? [];
  const hasCategories = categories.length > 0;

  const isFootball = isFootballSport(tournament.sportName);
  const inscriptosLabel = isFootball
    ? "equipos inscriptos"
    : tournament.teamSize === 2
      ? "parejas inscriptas"
      : tournament.teamSize === 1
        ? "jugadores inscriptos"
        : "equipos inscriptos";

  // Acción contextual según el momento del torneo
  const actionLabel =
    tournament.status === "registration_open"
      ? "Gestionar inscripciones"
      : tournament.status === "group_stage"
        ? "Gestionar grupos"
        : tournament.status === "playoffs"
          ? "Ver cuadro"
          : tournament.status === "draft"
            ? "Configurar torneo"
            : "Administrar torneo";

  return (
    <Link
      href={`/torneos/${tournament.id}`}
      className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 p-4 sm:p-4.5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* Indicador de estado superior */}
      <div
        className={cn(
          "absolute inset-x-0 top-0 h-1 transition-opacity",
          tournament.status === "registration_open" && "bg-gradient-to-r from-emerald-500 to-teal-400",
          tournament.status === "group_stage" && "bg-gradient-to-r from-sky-500 to-blue-500",
          tournament.status === "playoffs" && "bg-gradient-to-r from-amber-500 to-orange-400",
          tournament.status === "draft" && "bg-muted-foreground/30",
          tournament.status === "finished" && "bg-zinc-400"
        )}
      />

      <div className="space-y-3">
        {/* Cabecera con deporte, nombre y badges */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted/60 text-lg border border-border/70 shadow-2xs group-hover:scale-105 group-hover:bg-muted transition-transform">
              <span role="img" aria-label={tournament.sportName}>
                {getSportEmoji(tournament.sportName)}
              </span>
            </div>
            <div className="min-w-0">
              <h3 className="truncate font-semibold text-base sm:text-lg tracking-tight group-hover:text-primary transition-colors text-foreground">
                {tournament.name}
              </h3>
              <p className="text-xs text-muted-foreground capitalize font-medium">
                {tournament.sportName}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <StatusBadge status={tournament.status} />
            {tournament.isTest ? (
              <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                Prueba
              </span>
            ) : null}
          </div>
        </div>

        {/* Categorías del torneo */}
        {hasCategories ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <Layers className="size-3 text-muted-foreground/70 shrink-0" aria-hidden="true" />
            {categories.slice(0, 5).map((cat) => (
              <span
                key={cat.id}
                className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors group-hover:border-primary/30"
              >
                <span className="truncate max-w-[130px]">{cat.name}</span>
                <span className="font-mono text-[10px] text-muted-foreground">({cat.approvedTeams})</span>
              </span>
            ))}
            {categories.length > 5 ? (
              <span className="text-[10px] font-medium text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded-md">
                +{categories.length - 5} más
              </span>
            ) : null}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground/80 italic">
            <Layers className="size-3" aria-hidden="true" />
            <span>Sin categorías configuradas aún</span>
          </div>
        )}

        {/* Panel de parejas inscriptas */}
        <div className="space-y-1.5 rounded-xl bg-zinc-50/80 dark:bg-zinc-950/40 p-2.5 sm:px-3 sm:py-2 border border-zinc-200/80 dark:border-zinc-800/80">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
              <Users className="size-3.5 text-primary" aria-hidden="true" />
              <span>Inscripciones:</span>
            </span>
            <span className="font-semibold tabular-nums text-foreground">
              {tournament.approvedTeams} {inscriptosLabel}
            </span>
          </div>

          {tournament.pendingTeams > 0 ? (
            <div className="pt-1 flex items-center justify-between border-t border-border/30">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/30">
                <span className="size-1.5 rounded-full bg-amber-500 animate-pulse" />
                {tournament.pendingTeams} {isFootball ? (tournament.pendingTeams === 1 ? "equipo espera" : "equipos esperan") : (tournament.pendingTeams === 1 ? "pareja espera" : "parejas esperan")} aprobación
              </span>
            </div>
          ) : null}
        </div>
      </div>

      {/* Footer con fechas y botón de administrar */}
      <div className="mt-3.5 flex items-center justify-between border-t border-zinc-100 dark:border-zinc-800 pt-2.5 text-xs">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-950 dark:text-white transition-colors">
          <CalendarDays className="size-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>{formatDateRange(tournament.startsOn, tournament.endsOn)}</span>
        </span>

        <span className="inline-flex items-center gap-1 font-medium text-foreground group-hover:text-primary transition-colors">
          <span>{actionLabel}</span>
          <ChevronRight className="size-4 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

/** Tarjeta táctil moderna de un torneo donde el usuario participa como jugador. */
export function ParticipationCard({ participation }: { participation: ParticipationItem }) {
  const { tournament } = participation;
  const isAmerican = participation.isAmerican;
  const href = isAmerican ? `/t/${tournament.slug || tournament.id}` : `/inscripciones/${participation.teamId}`;

  return (
    <Link
      href={href}
      className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 p-4 sm:p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="space-y-3.5">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted/60 text-lg border border-border shadow-2xs group-hover:scale-105 group-hover:bg-muted transition-transform">
              <span role="img" aria-label={tournament.sportName}>
                {getSportEmoji(tournament.sportName)}
              </span>
            </div>
            <div className="min-w-0">
              <h3 className="truncate font-semibold text-base sm:text-lg tracking-tight group-hover:text-primary transition-colors">
                {tournament.name}
              </h3>
              <p className="text-xs text-muted-foreground capitalize font-medium">
                {tournament.sportName}
              </p>
            </div>
          </div>

          <StatusBadge status={tournament.status} />
        </div>

        {/* Detalle del equipo del participante */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-50/80 dark:bg-zinc-950/40 p-3 border border-zinc-200/80 dark:border-zinc-800/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary font-bold text-xs">
              <ShieldCheck className="size-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] text-muted-foreground block leading-tight">{isAmerican ? "Tu lugar / Inscripto:" : "Tu equipo:"}</span>
              <span className="font-semibold text-sm text-foreground truncate block">
                {participation.teamName}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-md border border-border bg-background/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {isAmerican ? "Participante" : participation.role === "captain" ? "Capitán" : "Jugador"}
            </span>
            <TeamStatusBadge status={participation.teamStatus} />
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="mt-3.5 flex items-center justify-between border-t border-zinc-100 dark:border-zinc-800 pt-2.5 text-xs">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-950 dark:text-white transition-colors">
          <CalendarDays className="size-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>{formatDateRange(tournament.startsOn, tournament.endsOn)}</span>
        </span>

        <span className="inline-flex items-center gap-1 font-medium text-foreground group-hover:text-primary transition-colors">
          <span>{isAmerican ? "Ver torneo americano" : "Ver mi equipo"}</span>
          <ChevronRight className="size-4 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

/** Tarjeta táctil moderna de un torneo finalizado en el historial del organizador. */
export function FinishedTournamentCard({ tournament }: { tournament: TournamentListItem }) {
  const categories = tournament.categories ?? [];
  const hasCategories = categories.length > 0;

  const isFootball = isFootballSport(tournament.sportName);
  const inscriptosLabel = isFootball
    ? "equipos inscriptos"
    : tournament.teamSize === 2
      ? "parejas inscriptas"
      : tournament.teamSize === 1
        ? "jugadores inscriptos"
        : "equipos inscriptos";

  return (
    <Link
      href={`/torneos/${tournament.id}`}
      className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 p-4 sm:p-4.5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* Indicador de estado superior neutral / zinc */}
      <div className="absolute inset-x-0 top-0 h-1 bg-zinc-400/80" />

      <div className="space-y-3">
        {/* Cabecera con deporte, nombre y badges */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted/60 text-lg border border-border/70 shadow-2xs group-hover:scale-105 group-hover:bg-muted transition-transform">
              <span role="img" aria-label={tournament.sportName}>
                {getSportEmoji(tournament.sportName)}
              </span>
            </div>
            <div className="min-w-0">
              <h3 className="truncate font-semibold text-base sm:text-lg tracking-tight group-hover:text-primary transition-colors text-foreground">
                {tournament.name}
              </h3>
              <p className="text-xs text-muted-foreground capitalize font-medium">
                {tournament.sportName}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <StatusBadge status="finished" />
            {tournament.isTest ? (
              <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                Prueba
              </span>
            ) : null}
          </div>
        </div>

        {/* Categorías del torneo */}
        {hasCategories ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <Layers className="size-3 text-muted-foreground/70 shrink-0" aria-hidden="true" />
            {categories.slice(0, 4).map((cat) => (
              <span
                key={cat.id}
                className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground"
              >
                <span className="truncate max-w-[120px]">{cat.name}</span>
                <span className="font-mono text-[10px] text-muted-foreground">({cat.approvedTeams})</span>
              </span>
            ))}
            {categories.length > 4 ? (
              <span className="text-[10px] font-medium text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded-md border border-border/50">
                +{categories.length - 4} más
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Estado finalizado */}
        <div className="flex items-center gap-2 rounded-xl bg-muted/30 border border-border/70 p-2.5 text-xs text-muted-foreground">
          <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span>Edición finalizada y resultados archivados</span>
        </div>

        {/* Conteo de participantes */}
        <div className="flex items-center justify-between text-xs text-muted-foreground px-0.5">
          <span className="flex items-center gap-1.5">
            <Users className="size-3.5 text-primary" aria-hidden="true" />
            <span>Participación:</span>
          </span>
          <span className="font-semibold text-foreground tabular-nums">
            {tournament.approvedTeams} {inscriptosLabel}
            {hasCategories ? ` · ${categories.length} cat.` : ""}
          </span>
        </div>
      </div>

      {/* Footer con fechas y botón de ver */}
      <div className="mt-3.5 flex items-center justify-between border-t border-border/80 pt-2.5 text-xs">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-950 dark:text-white transition-colors">
          <CalendarDays className="size-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>{formatDateRange(tournament.startsOn, tournament.endsOn)}</span>
        </span>

        <span className="inline-flex items-center gap-1 font-medium text-foreground group-hover:text-primary transition-colors">
          <span>Ver resumen y cruces</span>
          <ChevronRight className="size-4 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

