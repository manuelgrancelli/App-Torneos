import "server-only";
import { cache } from "react";
import {
  matchStageLabel,
  playoffRoundCount,
  resolvePendingRival,
} from "@/lib/competition-view";
import { getCompetition } from "@/lib/data/competition";
import { normalizePlayoffConfig, roundName } from "@/lib/domain/bracket";
import { type MatchResult, formatResult, normalizeScoringConfig } from "@/lib/domain/scoring";
import { normalizeStandingsConfig } from "@/lib/domain/standings";
import type { Outcome } from "@/lib/domain/stats";
import type { TournamentStatus } from "@/lib/domain/tournament-status";
import { buildPlayerProgress } from "@/lib/player-progress";
import { createClient } from "@/lib/supabase/server";

/** Partidos del usuario (vista v_my_matches, con RLS) para historial y próximos. */

export type MyMatchRow = {
  matchId: string;
  tournamentId: string;
  tournamentName: string;
  tournamentSlug: string;
  tournamentStatus: TournamentStatus;
  timezone: string;
  sportId: string;
  sportName: string;
  stageLabel: string;
  startsAt: string | null;
  endsAt: string | null;
  courtName: string | null;
  courtVenue: string | null;
  myTeamId: string;
  myTeamName: string;
  rivalName: string;
  /** Cuando el rival aún se define en un cruce previo (ej. 16avos → Octavos), los 2 posibles rivales. */
  possibleRivals?: [string, string] | null;
  /** Etiqueta del origen del rival (ej. "Ganador de 16avos de final" o "2° Grupo B"). */
  rivalSourceLabel?: string | null;
  /** True si el cruce de playoffs aún no fue generado en la base y se muestra proyectado. */
  isProjected?: boolean;
  partners: string[];
  resultText: string | null;
  resultStatus: "provisional" | "confirmed" | "disputed" | null;
  outcome: Outcome | null;
};

export type MyHistory = {
  matches: MyMatchRow[];
  championTournamentIds: string[];
};

export const getMyMatches = cache(async (userId: string): Promise<MyHistory> => {
  const supabase = await createClient();
  const { data: rows, error } = await supabase.from("v_my_matches").select("*");
  if (error) throw error;

  const teamIds = [...new Set(rows.map((r) => r.my_team_id).filter((id): id is string => Boolean(id)))];
  const tournamentIds = [...new Set(rows.map((r) => r.tournament_id).filter((id): id is string => Boolean(id)))];

  const [members, playoffs, champions] = await Promise.all([
    teamIds.length
      ? supabase
          .from("team_members")
          .select("team_id, user_id, email, display_name, profiles(full_name)")
          .in("team_id", teamIds)
      : Promise.resolve({ data: [], error: null }),
    tournamentIds.length
      ? supabase.from("matches").select("tournament_id, round").eq("stage", "playoff").in("tournament_id", tournamentIds)
      : Promise.resolve({ data: [], error: null }),
    teamIds.length
      ? supabase.from("tournaments").select("id").in("champion_team_id", teamIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (members.error) throw members.error;
  if (playoffs.error) throw playoffs.error;
  if (champions.error) throw champions.error;

  // Compañeros por equipo (sin el usuario); se prefiere su nombre al email.
  const partners = new Map<string, string[]>();
  for (const m of members.data ?? []) {
    if (m.user_id === userId) continue;
    const name = (m.profiles as { full_name: string } | null)?.full_name ?? m.display_name ?? m.email ?? "Integrante";
    partners.set(m.team_id, [...(partners.get(m.team_id) ?? []), name]);
  }
  const playoffRounds = new Map<string, number>();
  for (const p of playoffs.data ?? []) {
    playoffRounds.set(p.tournament_id, Math.max(playoffRounds.get(p.tournament_id) ?? 0, p.round));
  }

  const matches: MyMatchRow[] = rows
    .filter((r) => r.match_id && r.tournament_id && r.my_team_id)
    .map((r) => {
      const stageLabel =
        r.stage === "group"
          ? `Fase de grupos · Fecha ${r.round}`
          : r.is_third_place
            ? "3er puesto"
            : roundName(r.round ?? 1, playoffRounds.get(r.tournament_id as string) ?? r.round ?? 1);
      const result = r.result as MatchResult | null;
      return {
        matchId: r.match_id as string,
        tournamentId: r.tournament_id as string,
        tournamentName: r.tournament_name ?? "",
        tournamentSlug: r.tournament_slug ?? "",
        tournamentStatus: r.tournament_status as TournamentStatus,
        timezone: r.timezone ?? "America/Argentina/Buenos_Aires",
        sportId: r.sport_id ?? "",
        sportName: r.sport_name ?? "",
        stageLabel,
        startsAt: r.starts_at,
        endsAt: r.ends_at,
        courtName: r.court_name,
        courtVenue: r.court_venue,
        myTeamId: r.my_team_id as string,
        myTeamName: r.my_team_name ?? "",
        rivalName: r.rival_team_name ?? "Rival a definir",
        possibleRivals: null,
        rivalSourceLabel: null,
        isProjected: false,
        partners: partners.get(r.my_team_id as string) ?? [],
        resultText: result ? `${formatResult(result)}${r.is_walkover ? " (W.O.)" : ""}` : null,
        resultStatus: r.result_status,
        outcome: (r.outcome as Outcome | null) ?? null,
      };
    });

  // Enriquecer torneos en curso (grupos o playoffs):
  // 1) Si un partido pendiente no tiene rival definido, resolver los 2 posibles rivales desde el cruce previo.
  // 2) Si un equipo terminó sus partidos de fase de grupos y clasifica, proyectar su próximo partido de playoffs.
  // También incluir equipos aprobados del usuario en torneos en curso (por si todavía
  // no figuran en v_my_matches, p. ej. pasaron por BYE o aún esperan cruce de playoffs).
  const { data: activeMemberships } = await supabase
    .from("team_members")
    .select(
      "team_id, teams!inner(id, name, status, tournament_id, tournaments!teams_tournament_id_fkey!inner(id, name, slug, status, timezone, sport_id, sports(name)))",
    )
    .eq("user_id", userId);

  const activeTeamsByTournament = new Map<string, Map<string, MyMatchRow>>();
  const teamsWithPendingMatch = new Set<string>();
  const pendingMatchIdsNeedingRival = new Set<string>();

  for (const m of matches) {
    if (m.tournamentStatus === "finished" || m.tournamentStatus === "draft") continue;
    let byTeam = activeTeamsByTournament.get(m.tournamentId);
    if (!byTeam) {
      byTeam = new Map<string, MyMatchRow>();
      activeTeamsByTournament.set(m.tournamentId, byTeam);
    }
    if (!byTeam.has(m.myTeamId)) {
      byTeam.set(m.myTeamId, m);
    }
    if (m.resultText === null) {
      teamsWithPendingMatch.add(`${m.tournamentId}:${m.myTeamId}`);
      if (m.rivalName === "Rival a definir") {
        pendingMatchIdsNeedingRival.add(m.matchId);
      }
    }
  }

  for (const mem of (activeMemberships ?? []) as Array<Record<string, any>>) {
    const team = mem.teams;
    const tour = team?.tournaments;
    if (!team || !tour) continue;
    if (team.status !== "approved") continue;
    if (tour.status === "finished" || tour.status === "draft") continue;
    let byTeam = activeTeamsByTournament.get(tour.id);
    if (!byTeam) {
      byTeam = new Map<string, MyMatchRow>();
      activeTeamsByTournament.set(tour.id, byTeam);
    }
    if (!byTeam.has(team.id)) {
      byTeam.set(team.id, {
        matchId: "",
        tournamentId: tour.id,
        tournamentName: tour.name ?? "",
        tournamentSlug: tour.slug ?? "",
        tournamentStatus: tour.status as TournamentStatus,
        timezone: tour.timezone ?? "America/Argentina/Buenos_Aires",
        sportId: tour.sport_id ?? "",
        sportName: tour.sports?.name ?? "",
        stageLabel: "Playoffs",
        startsAt: null,
        endsAt: null,
        courtName: null,
        courtVenue: null,
        myTeamId: team.id,
        myTeamName: team.name ?? "",
        rivalName: "Rival a definir",
        partners: partners.get(team.id) ?? [],
        resultText: null,
        resultStatus: null,
        outcome: null,
      });
    }
  }

  const tournamentsToInspect = [...activeTeamsByTournament.entries()]
    .filter(([tId, byTeam]) => {
      const hasMissingRival = matches.some(
        (m) => m.tournamentId === tId && pendingMatchIdsNeedingRival.has(m.matchId),
      );
      const hasTeamWithoutPending = [...byTeam.keys()].some(
        (teamId) => !teamsWithPendingMatch.has(`${tId}:${teamId}`),
      );
      return hasMissingRival || hasTeamWithoutPending;
    })
    .map(([tId]) => tId);

  if (tournamentsToInspect.length > 0) {
    const [tourConfigsRes, courtsRes, competitions] = await Promise.all([
      supabase
        .from("tournaments")
        .select("id, status, champion_team_id, scoring_config, standings_config, playoff_config")
        .in("id", tournamentsToInspect),
      supabase
        .from("courts")
        .select("id, tournament_id, name, venue")
        .in("tournament_id", tournamentsToInspect),
      Promise.all(tournamentsToInspect.map((tId) => getCompetition(tId).catch(() => null))),
    ]);

    const configMap = new Map(
      (tourConfigsRes.data ?? []).map((t) => [t.id, t]),
    );
    const courtsById = new Map(
      (courtsRes.data ?? []).map((c) => [c.id, { name: c.name, venue: c.venue }]),
    );
    const compMap = new Map<string, Awaited<ReturnType<typeof getCompetition>>>();
    tournamentsToInspect.forEach((tId, idx) => {
      const comp = competitions[idx];
      if (comp) compMap.set(tId, comp);
    });

    for (const tId of tournamentsToInspect) {
      const comp = compMap.get(tId);
      const tCfg = configMap.get(tId);
      if (!comp || !tCfg) continue;

      const teamNames = new Map(comp.teams.map((t) => [t.id, t.name]));
      const compMatchesById = new Map(comp.matches.map((m) => [m.id, m]));
      const catRoundsMap = new Map<string | null, number>();
      for (const cm of comp.matches) {
        if (cm.stage === "playoff") {
          const catKey = cm.categoryId ?? null;
          catRoundsMap.set(catKey, Math.max(catRoundsMap.get(catKey) ?? 0, cm.round));
        }
      }
      const globalRounds = playoffRoundCount(comp.matches);

      // 1) Enriquecer partidos reales pendientes sin rival definido
      for (const m of matches) {
        if (m.tournamentId !== tId || !pendingMatchIdsNeedingRival.has(m.matchId)) continue;
        const rawMatch = compMatchesById.get(m.matchId);
        if (!rawMatch) continue;
        const catRounds =
          rawMatch.stage === "playoff"
            ? (catRoundsMap.get(rawMatch.categoryId ?? null) ?? globalRounds)
            : globalRounds;
        const resolved = resolvePendingRival(rawMatch, m.myTeamId, comp.matches, teamNames, catRounds);
        m.stageLabel = matchStageLabel(rawMatch, comp.groups, catRounds);
        m.rivalName = resolved.rivalName;
        m.possibleRivals = resolved.possibleRivals;
        m.rivalSourceLabel = resolved.rivalSourceLabel;
      }

      // 2) Proyectar próximo cruce para equipos que terminaron fase de grupos y esperan rival/playoffs
      const byTeam = activeTeamsByTournament.get(tId);
      if (!byTeam) continue;

      for (const [teamId, sampleRow] of byTeam.entries()) {
        if (teamsWithPendingMatch.has(`${tId}:${teamId}`)) continue;

        const progress = buildPlayerProgress({
          teamId,
          tournamentStatus: tCfg.status as TournamentStatus,
          championTeamId: tCfg.champion_team_id,
          competition: comp,
          scoring: normalizeScoringConfig(tCfg.scoring_config),
          standings: normalizeStandingsConfig(tCfg.standings_config),
          playoff: normalizePlayoffConfig(tCfg.playoff_config),
        });

        if (progress.nextMatch) {
          const scheduled = progress.nextMatch.match;
          const courtInfo = scheduled?.courtId ? courtsById.get(scheduled.courtId) : undefined;
          matches.push({
            matchId: scheduled?.id ?? `projected-${tId}-${teamId}`,
            tournamentId: sampleRow.tournamentId,
            tournamentName: sampleRow.tournamentName,
            tournamentSlug: sampleRow.tournamentSlug,
            tournamentStatus: sampleRow.tournamentStatus,
            timezone: sampleRow.timezone,
            sportId: sampleRow.sportId,
            sportName: sampleRow.sportName,
            stageLabel: progress.nextMatch.label,
            startsAt: scheduled?.startsAt ?? null,
            endsAt: scheduled?.endsAt ?? null,
            courtName: courtInfo?.name ?? null,
            courtVenue: courtInfo?.venue ?? null,
            myTeamId: sampleRow.myTeamId,
            myTeamName: sampleRow.myTeamName,
            rivalName: progress.nextMatch.rivalName,
            possibleRivals: progress.nextMatch.possibleRivals,
            rivalSourceLabel: progress.nextMatch.rivalSourceLabel,
            isProjected: Boolean(progress.nextMatch.isProjected),
            partners: sampleRow.partners,
            resultText: null,
            resultStatus: null,
            outcome: null,
          });
        }
      }
    }
  }

  return { matches, championTournamentIds: (champions.data ?? []).map((t) => t.id) };
});
