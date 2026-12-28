import type { Competition, GroupView, MatchView } from "@/lib/data/competition";
import type { PlayoffConfig } from "@/lib/domain/bracket";
import type { ScoringConfig } from "@/lib/domain/scoring";
import type { StandingRow, StandingsConfig } from "@/lib/domain/standings";
import {
  compareMatchesChronological,
  groupStandings,
  matchStageLabel,
  playoffRoundCount,
  resolvePendingRival,
  resolveProjectedPlayoffMatch,
} from "@/lib/competition-view";

/**
 * Progreso de un equipo en su torneo, visto por sus integrantes (D-122).
 * Función pura: recibe la competencia ya leída (con RLS) y arma el resumen
 * que muestra la vista de jugador: zona y posición, récord, próximo partido
 * y si sigue en carrera, quedó eliminado o salió campeón.
 */

export type PlayerPhase = "registration" | "groups" | "playoffs" | "eliminated" | "champion" | "finished";

export type PlayerGroupProgress = {
  group: GroupView;
  rows: StandingRow[];
  /** Posición (1 = primero) o null si el equipo no aparece en la tabla. */
  position: number | null;
  /** Puestos que clasifican a playoffs (los mismos que resalta la tabla pública). */
  qualifiers: number;
};

export type PlayerProgress = {
  phase: PlayerPhase;
  categoryId: string | null;
  categoryName: string | null;
  scoring: ScoringConfig;
  group: PlayerGroupProgress | null;
  record: { played: number; won: number; lost: number; drawn: number };
  nextMatch: {
    match: MatchView | null;
    label: string;
    rivalName: string;
    possibleRivals: [string, string] | null;
    rivalSourceLabel: string | null;
    isProjected?: boolean;
  } | null;
  /** Ronda en la que quedó eliminado ("Cuartos de final"), si corresponde. */
  eliminatedAt: string | null;
  /** Partidos de playoffs de la categoría del equipo (para dibujar el cuadro). */
  playoffMatches: MatchView[];
  /** Grupos y partidos de la categoría del equipo (para el cuadro proyectado). */
  categoryGroups: GroupView[];
  categoryMatches: MatchView[];
  standingsConfig: StandingsConfig;
  playoffConfig: PlayoffConfig;
};

export type PlayerProgressInput = {
  teamId: string;
  tournamentStatus: "draft" | "registration_open" | "group_stage" | "playoffs" | "finished";
  championTeamId: string | null;
  competition: Competition;
  scoring: ScoringConfig;
  standings: StandingsConfig;
  playoff: PlayoffConfig;
};

/** Clasificados por grupo con las mismas reglas que la página pública (zonas de 4 → 3; zona única → al menos 2). */
export function qualifiersForGroup(group: GroupView, groupsInCategory: number, perGroup: number, advance3FromGroupsOf4: boolean = true): number {
  if (advance3FromGroupsOf4 && group.teamIds.length === 4) return 3;
  if (groupsInCategory === 1 && perGroup < 2) return 2;
  return perGroup;
}

export function buildPlayerProgress(input: PlayerProgressInput): PlayerProgress {
  const { teamId, competition } = input;
  const team = competition.teams.find((t) => t.id === teamId);
  let categoryId = team?.categoryId ?? null;

  // Si el equipo no tiene categoría asignada en teams, inferirla del grupo o partido
  if (!categoryId) {
    const groupWithTeam = competition.groups.find((g) => g.teamIds.includes(teamId));
    if (groupWithTeam?.categoryId) {
      categoryId = groupWithTeam.categoryId;
    } else {
      const matchWithTeam = competition.matches.find(
        (m) => (m.homeTeamId === teamId || m.awayTeamId === teamId) && m.categoryId,
      );
      if (matchWithTeam?.categoryId) {
        categoryId = matchWithTeam.categoryId;
      }
    }
  }

  // Si todavía no se determinó y el torneo tiene categorías, tomar la primera en vez de mezclar todas
  if (!categoryId && competition.categories.length > 0) {
    categoryId = competition.categories[0]?.id ?? null;
  }

  const category = categoryId ? competition.categories.find((c) => c.id === categoryId) : undefined;

  const scoring = category?.scoringConfig ?? input.scoring;
  const standingsConfig = category?.standingsConfig ?? input.standings;
  const playoffConfig = category?.playoffConfig ?? input.playoff;

  // Con categorías, cada una es una competencia aparte: se filtra estrictamente por la del equipo.
  // Con una sola categoría, las filas viejas sin category_id también son suyas.
  const singleCategory = competition.categories.length === 1;
  const inCategory = <T extends { categoryId?: string | null }>(rows: T[]): T[] => {
    if (category) {
      return rows.filter((r) => r.categoryId === category.id || (singleCategory && !r.categoryId));
    }
    // Salvaguarda crítica: si el torneo tiene múltiples categorías, NUNCA mezclar todas las categorías
    if (competition.categories.length > 0) {
      const fallbackCatId = competition.categories[0]?.id;
      return fallbackCatId ? rows.filter((r) => r.categoryId === fallbackCatId) : [];
    }
    return rows;
  };
  const categoryGroups = inCategory(competition.groups);
  const categoryMatches = inCategory(competition.matches);
  const playoffMatches = categoryMatches.filter((m) => m.stage === "playoff");

  const teamNames = new Map(competition.teams.map((t) => [t.id, t.name]));

  // Zona del equipo y su tabla.
  let group: PlayerGroupProgress | null = null;
  const myGroup = categoryGroups.find((g) => g.teamIds.includes(teamId));
  if (myGroup) {
    const [standing] = groupStandings([myGroup], categoryMatches, scoring, standingsConfig);
    const rows = standing?.rows ?? [];
    const index = rows.findIndex((r) => r.teamId === teamId);
    group = {
      group: myGroup,
      rows,
      position: index >= 0 ? index + 1 : null,
      qualifiers: qualifiersForGroup(myGroup, categoryGroups.length, playoffConfig.qualifiersPerGroup, playoffConfig.advance3FromGroupsOf4 ?? true),
    };
  }

  // Récord en partidos con resultado (sin byes).
  const mine = categoryMatches.filter((m) => !m.isBye && (m.homeTeamId === teamId || m.awayTeamId === teamId));
  const finished = mine.filter((m) => m.winnerTeamId || m.isDraw);
  const record = {
    played: finished.length,
    won: finished.filter((m) => m.winnerTeamId === teamId).length,
    drawn: finished.filter((m) => m.isDraw).length,
    lost: finished.filter((m) => m.winnerTeamId && m.winnerTeamId !== teamId).length,
  };

  // Próximo partido: el primero sin resultado, en orden cronológico (los sin horario al final).
  const rounds = playoffRoundCount(categoryMatches);
  const pending = mine.filter((m) => !m.winnerTeamId && !m.isDraw).sort(compareMatchesChronological);
  const next = pending[0];
  let nextMatch: PlayerProgress["nextMatch"] = next
    ? (() => {
        const resolved = resolvePendingRival(next, teamId, categoryMatches, teamNames, rounds);
        return {
          match: next,
          label: matchStageLabel(next, categoryGroups, rounds),
          rivalName: resolved.rivalName,
          possibleRivals: resolved.possibleRivals,
          rivalSourceLabel: resolved.rivalSourceLabel,
          isProjected: false,
        };
      })()
    : null;

  // Eliminación: perdió un cruce sin partido de consuelo, o el cuadro ya existe y no lo incluye.
  const knockout = playoffMatches.find(
    (m) =>
      (m.homeTeamId === teamId || m.awayTeamId === teamId) &&
      m.winnerTeamId &&
      m.winnerTeamId !== teamId &&
      !m.loserNextMatchId,
  );
  const inBracket = playoffMatches.some((m) => m.homeTeamId === teamId || m.awayTeamId === teamId);
  const groupsDone =
    categoryMatches.some((m) => m.stage === "group") &&
    categoryMatches.filter((m) => m.stage === "group" && !m.isBye).every((m) => m.winnerTeamId || m.isDraw);
  const bracketSettled = playoffMatches.length > 0 && playoffMatches.filter((m) => m.round === 1).every((m) => m.homeTeamId && m.awayTeamId);
  const outInGroups = groupsDone && bracketSettled && !inBracket;

  const championId = category?.championTeamId ?? input.championTeamId;
  const effectiveStatus =
    category?.status === "group_stage" || category?.status === "playoffs" || category?.status === "finished"
      ? category.status
      : input.tournamentStatus;
  const isCompetitionActive =
    effectiveStatus === "group_stage" ||
    effectiveStatus === "playoffs" ||
    (effectiveStatus === "registration_open" && categoryMatches.length > 0);
  const playoffPopulated = playoffMatches.some((m) => Boolean(m.homeTeamId || m.awayTeamId));

  // Caso A: Si ya terminó sus partidos de grupos, está en zona de clasificación y el cuadro
  // de playoffs todavía no tiene equipos asignados (no existe aún o solo tiene placeholders vacíos),
  // proyectamos su próximo partido (con "Rival a definir" o los 2 posibles rivales).
  if (
    !nextMatch &&
    !knockout &&
    !outInGroups &&
    championId !== teamId &&
    isCompetitionActive &&
    !playoffPopulated &&
    group &&
    group.position !== null &&
    group.position <= group.qualifiers
  ) {
    const myGroupMatches = categoryMatches.filter(
      (m) => m.stage === "group" && !m.isBye && (m.homeTeamId === teamId || m.awayTeamId === teamId),
    );
    const finishedMyGroup =
      myGroupMatches.length > 0 && myGroupMatches.every((m) => m.winnerTeamId || m.isDraw);
    if (finishedMyGroup) {
      const projected = resolveProjectedPlayoffMatch({
        teamId,
        groups: categoryGroups,
        matches: categoryMatches,
        playoffMatches,
        scoring,
        standingsConfig,
        playoffConfig,
        teamNames,
        categoryId,
      });
      if (projected) {
        nextMatch = {
          match: projected.placeholderMatch,
          label: projected.stageLabel,
          rivalName: projected.rivalName,
          possibleRivals: projected.possibleRivals,
          rivalSourceLabel: projected.rivalSourceLabel,
          isProjected: true,
        };
      }
    }
  }

  // Caso B: Si el cuadro ya está poblado y el equipo pasó por BYE o ganó un cruce pero su
  // partido siguiente todavía no lo tiene asignado (ej. sincronización pendiente), resolverlo igual.
  if (
    !nextMatch &&
    !knockout &&
    championId !== teamId &&
    playoffPopulated
  ) {
    const advancingMatch = playoffMatches.find(
      (m) =>
        m.nextMatchId &&
        ((m.isBye && (m.homeTeamId === teamId || m.awayTeamId === teamId)) || m.winnerTeamId === teamId),
    );
    const targetMatch = advancingMatch?.nextMatchId
      ? playoffMatches.find((m) => m.id === advancingMatch.nextMatchId && !m.winnerTeamId && !m.isDraw)
      : undefined;
    if (targetMatch && targetMatch.homeTeamId !== teamId && targetMatch.awayTeamId !== teamId) {
      const virtualTarget: MatchView = {
        ...targetMatch,
        homeTeamId: advancingMatch?.nextMatchSide === "home" ? teamId : targetMatch.homeTeamId,
        awayTeamId: advancingMatch?.nextMatchSide === "away" ? teamId : targetMatch.awayTeamId,
      };
      const resolved = resolvePendingRival(virtualTarget, teamId, categoryMatches, teamNames, rounds);
      nextMatch = {
        match: targetMatch,
        label: matchStageLabel(targetMatch, categoryGroups, rounds),
        rivalName: resolved.rivalName,
        possibleRivals: resolved.possibleRivals,
        rivalSourceLabel: resolved.rivalSourceLabel,
        isProjected: false,
      };
    }
  }

  let phase: PlayerPhase;
  if (championId === teamId) phase = "champion";
  else if (knockout || outInGroups) phase = "eliminated";
  else if (input.tournamentStatus === "finished") phase = "finished";
  else if (input.tournamentStatus === "draft" || input.tournamentStatus === "registration_open") phase = "registration";
  else if (inBracket || input.tournamentStatus === "playoffs") phase = "playoffs";
  else phase = "groups";

  const eliminatedAt = knockout
    ? knockout.isThirdPlace
      ? "3er puesto"
      : matchStageLabel(knockout, categoryGroups, rounds)
    : outInGroups
      ? "Fase de grupos"
      : null;

  return {
    phase,
    categoryId,
    categoryName: category?.name ?? null,
    scoring,
    group,
    record,
    nextMatch,
    eliminatedAt,
    playoffMatches,
    categoryGroups,
    categoryMatches,
    standingsConfig,
    playoffConfig,
  };
}
