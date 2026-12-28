import { CalendarClock, ChevronDown, Crown, Flag, LayoutGrid, MapPin, Network, Swords, Trophy } from "lucide-react";
import { BracketView } from "@/components/bracket/bracket-view";
import { StandingsTable } from "@/components/groups/standings-table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buildProjectedBracket, buildTeamSeedMap, cardsFromMatches } from "@/lib/competition-view";
import { formatInTimeZone } from "@/lib/dates";
import type { TournamentStatus } from "@/lib/domain/tournament-status";
import type { PlayerProgress } from "@/lib/player-progress";
import { cn } from "@/lib/utils";
import { PlayerStepper } from "./player-stepper";

type Props = {
  progress: PlayerProgress;
  tournamentStatus: TournamentStatus;
  timezone: string;
  teamNames: Map<string, string>;
  teamMembers: Map<string, string[]>;
  courtNames: Map<string, string>;
};

/** Mensaje principal según el momento del equipo en el torneo. */
function headline(progress: PlayerProgress): { title: string; detail: string; tone: "info" | "good" | "bad" | "gold" } {
  const { group, nextMatch } = progress;
  switch (progress.phase) {
    case "champion":
      return { title: "¡Campeones!", detail: "Ganaron el torneo. Queda en tu historial.", tone: "gold" };
    case "eliminated":
      return {
        title: "Quedaron afuera",
        detail: progress.eliminatedAt ? `La eliminación fue en ${progress.eliminatedAt}.` : "El torneo sigue sin ustedes.",
        tone: "bad",
      };
    case "finished":
      return { title: "Torneo terminado", detail: "Revisá los resultados en tu historial.", tone: "info" };
    case "registration":
      return {
        title: "Inscripción en curso",
        detail: "Cuando cierre la inscripción se sortean los grupos y se publican los horarios.",
        tone: "info",
      };
    case "playoffs":
      return {
        title: "Siguen en carrera",
        detail: nextMatch ? `Próximo cruce: ${nextMatch.label}.` : "Esperando el próximo cruce del cuadro.",
        tone: "good",
      };
    case "groups": {
      if (!group || group.position === null) {
        return { title: "Fase de grupos", detail: "Esperando el sorteo de las zonas.", tone: "info" };
      }
      const qualifying = group.position <= group.qualifiers;
      return {
        title: `Van ${group.position}° en ${group.group.name}`,
        detail: qualifying
          ? `Hoy están en zona de clasificación (pasan ${group.qualifiers}).`
          : `Pasan los primeros ${group.qualifiers}: todavía hay partidos para remontar.`,
        tone: qualifying ? "good" : "info",
      };
    }
  }
}

const TONES = {
  info: "border-sky-500/30 bg-sky-500/5 text-sky-900 dark:text-sky-200",
  good: "border-emerald-500/30 bg-emerald-500/5 text-emerald-900 dark:text-emerald-200",
  bad: "border-red-500/30 bg-red-500/5 text-red-900 dark:text-red-200",
  gold: "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200",
} as const;

/**
 * Progreso del torneo para el jugador (D-122): etapa, situación del equipo,
 * récord, próximo partido, su zona y el cuadro (real o proyectado), todo de
 * solo lectura.
 */
export function PlayerProgressPanel({ progress, tournamentStatus, timezone, teamNames, teamMembers, courtNames }: Props) {
  const head = headline(progress);
  const { group, record, nextMatch } = progress;
  const HeadIcon = head.tone === "gold" ? Crown : head.tone === "bad" ? Flag : head.tone === "good" ? Trophy : LayoutGrid;

  const perGroup = progress.playoffConfig.qualifiersPerGroup;
  const effectivePerGroup = progress.categoryGroups.length === 1 && perGroup < 2 ? 2 : perGroup;
  const advance3 = progress.playoffConfig.advance3FromGroupsOf4 ?? true;
  const hasBracket = progress.playoffMatches.length > 0;
  const isBracketPopulated = progress.playoffMatches.some((m) => Boolean(m.homeTeamId || m.awayTeamId));
  const projected =
    progress.categoryGroups.length > 0
      ? buildProjectedBracket(
          progress.categoryGroups,
          progress.categoryMatches,
          progress.scoring,
          progress.standingsConfig,
          {
            thirdPlace: progress.playoffConfig.thirdPlace,
            qualifiersPerGroup: effectivePerGroup,
            advance3FromGroupsOf4: advance3,
          },
          teamNames,
          progress.categoryId,
        )
      : null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="space-y-3">
          <CardTitle>
            <h2 className="text-base font-semibold">Progreso del torneo</h2>
          </CardTitle>
          {progress.categoryName ? (
            <CardDescription>Categoría {progress.categoryName}</CardDescription>
          ) : null}
          <PlayerStepper status={tournamentStatus} />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className={cn("flex items-start gap-3 rounded-xl border p-3.5", TONES[head.tone])} role="status">
            <HeadIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">{head.title}</p>
              <p className="text-sm opacity-90">{head.detail}</p>
            </div>
          </div>

          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border bg-muted/20 p-3">
              <dt className="text-xs font-medium text-muted-foreground">Zona</dt>
              <dd className="mt-1 text-sm">
                {group ? (
                  <>
                    <span className="font-semibold">{group.group.name}</span>
                    {group.position !== null ? (
                      <span className="text-muted-foreground">
                        {" "}
                        · {group.position}° de {group.rows.length}
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span className="text-muted-foreground">Sin sortear</span>
                )}
              </dd>
            </div>
            <div className="rounded-xl border bg-muted/20 p-3">
              <dt className="text-xs font-medium text-muted-foreground">Récord</dt>
              <dd className="mt-1 text-sm tabular-nums">
                <span className="font-semibold">{record.played} PJ</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {record.won} G · {record.lost} P{record.drawn > 0 ? ` · ${record.drawn} E` : ""}
                </span>
              </dd>
            </div>
            <div className="rounded-xl border bg-muted/20 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                Próximo partido{nextMatch ? ` · ${nextMatch.label}` : ""}
              </dt>
              <dd className="mt-1 space-y-0.5 text-sm">
                {nextMatch ? (
                  <>
                    {nextMatch.possibleRivals ? (
                      <div className="space-y-0.5">
                        <p className="flex items-start gap-1.5 font-semibold">
                          <Swords className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                          <span>
                            {nextMatch.possibleRivals[0]}{" "}
                            <span className="text-xs font-normal text-muted-foreground">o</span>{" "}
                            {nextMatch.possibleRivals[1]}
                          </span>
                        </p>
                        {nextMatch.rivalSourceLabel ? (
                          <p className="text-[11px] text-muted-foreground">{nextMatch.rivalSourceLabel}</p>
                        ) : null}
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        <p className="flex items-center gap-1.5 font-semibold">
                          <Swords className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                          {nextMatch.rivalName === "Rival a definir" ? "Rival a definir" : `vs ${nextMatch.rivalName}`}
                        </p>
                        {nextMatch.rivalSourceLabel ? (
                          <p className="text-[11px] text-muted-foreground">{nextMatch.rivalSourceLabel}</p>
                        ) : null}
                      </div>
                    )}
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
                      {nextMatch.match?.startsAt
                        ? formatInTimeZone(nextMatch.match.startsAt, timezone, "EEEE d/M · HH:mm")
                        : "Horario a confirmar"}
                    </p>
                    {nextMatch.match?.courtId && courtNames.get(nextMatch.match.courtId) ? (
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                        {courtNames.get(nextMatch.match.courtId)}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <span className="text-muted-foreground">Nada pendiente</span>
                )}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {group ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className="text-base font-semibold">Mi zona</h2>
            </CardTitle>
            <CardDescription>Las filas resaltadas clasifican a playoffs.</CardDescription>
          </CardHeader>
          <CardContent>
            <StandingsTable
              title={group.group.name}
              rows={group.rows}
              teamNames={teamNames}
              teamMembers={teamMembers}
              scoringType={progress.scoring.type}
              qualifiers={group.qualifiers}
              matches={progress.categoryMatches}
              groupId={group.group.id}
            />
          </CardContent>
        </Card>
      ) : null}

      {hasBracket || (projected && projected.length > 0) ? (
        <Card className="overflow-hidden">
          <details className="group/bracket">
            <summary className="flex cursor-pointer list-none items-center justify-between p-4 sm:p-5 hover:bg-muted/40 transition-colors select-none [&::-webkit-details-marker]:hidden">
              <div className="space-y-1 min-w-0 pr-2">
                <div className="flex items-center gap-2">
                  <Network className="size-4 text-primary shrink-0" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-foreground truncate">Cuadro de playoffs</h2>
                  {!isBracketPopulated ? (
                    <span className="text-[11px] font-medium rounded-full bg-primary/10 text-primary px-2 py-0.5 border border-primary/20 shrink-0">
                      Proyectado
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground line-clamp-1">
                  {!isBracketPopulated
                    ? "Proyectado con las posiciones de grupos. Tocá para ver cómo quedan los cruces."
                    : "Tocá para desplegar los cruces y llaves de playoffs."}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground group-hover/bracket:text-primary transition-colors shrink-0 ml-3">
                <span className="hidden sm:inline group-open/bracket:hidden">Ver cuadro</span>
                <span className="hidden sm:group-open/bracket:inline">Ocultar cuadro</span>
                <ChevronDown className="size-4 transition-transform duration-200 group-open/bracket:rotate-180" aria-hidden="true" />
              </div>
            </summary>
            <div className="border-t p-4 sm:p-6 pt-4">
              <BracketView
                cards={
                  hasBracket
                    ? cardsFromMatches(
                        progress.playoffMatches,
                        teamNames,
                        courtNames,
                        buildTeamSeedMap(
                          progress.categoryGroups,
                          progress.categoryMatches,
                          progress.scoring,
                          progress.standingsConfig,
                          effectivePerGroup,
                          advance3,
                        ),
                        progress.categoryId,
                        projected,
                      )
                    : (projected ?? [])
                }
                timezone={timezone}
              />
            </div>
          </details>
        </Card>
      ) : null}
    </div>
  );
}
