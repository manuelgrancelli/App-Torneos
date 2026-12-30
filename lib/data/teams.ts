import "server-only";
import { cache } from "react";
import { type PlayoffConfig, normalizePlayoffConfig } from "@/lib/domain/bracket";
import { type ScoringConfig, normalizeScoringConfig } from "@/lib/domain/scoring";
import { type StandingsConfig, normalizeStandingsConfig } from "@/lib/domain/standings";
import {
  extractFallbackPaymentsMap,
  extractTournamentPaymentConfig,
  resolveEntityPayment,
  type PaymentConfig,
  type PaymentMethodType,
  type PaymentStatus,
} from "@/lib/domain/payment";
import type { TournamentStatus } from "@/lib/domain/tournament-status";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";

/** Lecturas de inscripciones, integrantes y disponibilidad (con RLS). */

export type TeamStatus = Tables<"teams">["status"];

export type TeamMemberView = {
  id: string;
  email: string | null;
  displayName: string | null;
  userId: string | null;
  fullName: string | null;
  role: Tables<"team_members">["role"];
};

export type SlotView = { id: string; startsAt: string; endsAt: string; courtId: string | null };

export type MemberTeam = {
  id: string;
  name: string;
  status: TeamStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethodType | null;
  paidAt: string | null;
  paymentNotes: string | null;
  logoUrl: string | null;
  inviteCode: string | null;
  isCaptain: boolean;
  category: {
    id: string;
    name: string;
    status: TournamentStatus;
  } | null;
  members: TeamMemberView[];
  availability: string[];
  tournament: {
    id: string;
    name: string;
    slug: string;
    status: TournamentStatus;
    timezone: string;
    startsOn: string;
    endsOn: string;
    sportName: string;
    minTeamSize: number;
    maxTeamSize: number;
    resultsRequireConfirmation: boolean;
    bannerUrl: string | null;
    paymentConfig: PaymentConfig;
    scoringConfig: ScoringConfig;
    standingsConfig: StandingsConfig;
    playoffConfig: PlayoffConfig;
    championTeamId: string | null;
    circuit: { id: string; name: string; slug: string } | null;
    circuitOrder: number | null;
  };
  slots: SlotView[];
  courts: { id: string; name: string }[];
};

function toMember(row: {
  id: string;
  email: string | null;
  display_name: string | null;
  user_id: string | null;
  role: Tables<"team_members">["role"];
  profiles: { full_name: string } | null;
}): TeamMemberView {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    userId: row.user_id,
    fullName: row.profiles?.full_name ?? null,
    role: row.role,
  };
}

/**
 * Inscripción vista por uno de sus integrantes. null si no existe o si el
 * usuario no es integrante (la página responde 404).
 */
export const getTeamForMember = cache(async (teamId: string, userId: string): Promise<MemberTeam | null> => {
  const supabase = await createClient();
  const { data: team, error } = await (supabase as any)
    .from("teams")
    .select(
      "*, tournament_categories(id, name, status), team_members(id, email, display_name, user_id, role, profiles(full_name)), team_availability(slot_id), tournaments!teams_tournament_id_fkey(*, circuits(id, name, slug), sports(name, min_team_size, max_team_size))",
    )
    .eq("id", teamId)
    .maybeSingle();
  if (error) throw error;
  if (!team || !team.tournaments || (!team.team_members.some((m: any) => m.user_id === userId) && team.captain_id !== userId)) return null;

  const [slots, courts] = await Promise.all([
    supabase
      .from("time_slots")
      .select("id, starts_at, ends_at, court_id, stage")
      .eq("tournament_id", team.tournament_id)
      .order("starts_at"),
    supabase.from("courts").select("id, name").eq("tournament_id", team.tournament_id).order("position"),
  ]);
  if (slots.error) throw slots.error;
  if (courts.error) throw courts.error;

  const t = team.tournaments;
  const paymentConfig = extractTournamentPaymentConfig(t);
  const fallbackMap = extractFallbackPaymentsMap(t);
  const paymentInfo = resolveEntityPayment(team, fallbackMap, paymentConfig.enabled);

  return {
    id: team.id,
    name: team.name,
    status: team.status,
    paymentStatus: paymentInfo.paymentStatus,
    paymentMethod: paymentInfo.paymentMethod,
    paidAt: paymentInfo.paidAt,
    paymentNotes: paymentInfo.paymentNotes,
    logoUrl: (team.logo_url as string | null) ?? null,
    inviteCode: (team.invite_code as string | null) ?? null,
    isCaptain: team.captain_id === userId,
    category: team.tournament_categories
      ? {
          id: team.tournament_categories.id,
          name: team.tournament_categories.name,
          status: team.tournament_categories.status as TournamentStatus,
        }
      : null,
    members: (team.team_members as any[])
      .map(toMember)
      .sort((a: TeamMemberView, b: TeamMemberView) =>
        a.role === b.role
          ? (a.fullName ?? a.displayName ?? a.email ?? "").localeCompare(b.fullName ?? b.displayName ?? b.email ?? "")
          : a.role === "captain"
            ? -1
            : 1,
      ),
    availability: ((team.team_availability as any[]) ?? []).map((a: any) => a.slot_id),
    tournament: {
      id: t.id,
      name: t.name,
      slug: t.slug,
      status: t.status,
      timezone: t.timezone,
      startsOn: t.starts_on,
      endsOn: t.ends_on,
      sportName: t.sports?.name ?? "",
      minTeamSize: t.sports?.min_team_size ?? 2,
      maxTeamSize: t.sports?.max_team_size ?? 2,
      resultsRequireConfirmation: t.results_require_confirmation,
      bannerUrl: t.banner_url ?? null,
      paymentConfig,
      scoringConfig: normalizeScoringConfig(t.scoring_config),
      standingsConfig: normalizeStandingsConfig(t.standings_config),
      playoffConfig: normalizePlayoffConfig(t.playoff_config),
      championTeamId: t.champion_team_id,
      circuit: (t as any).circuits
        ? {
            id: (t as any).circuits.id,
            name: (t as any).circuits.name,
            slug: (t as any).circuits.slug,
          }
        : null,
      circuitOrder: (t as any).circuit_order ?? null,
    },
    slots: slots.data.filter((s: any) => s.stage !== "playoff").map((s) => ({ id: s.id, startsAt: s.starts_at, endsAt: s.ends_at, courtId: s.court_id })),
    courts: courts.data,
  };
});

export type OrganizerTeam = {
  id: string;
  name: string;
  status: TeamStatus;
  paymentStatus: PaymentStatus;
  paymentMethod?: PaymentMethodType | null;
  paidAt?: string | null;
  paymentNotes?: string | null;
  logoUrl?: string | null;
  inviteCode?: string | null;
  categoryId: string | null;
  testGenerated: boolean;
  organizerRegistered: boolean;
  createdAt: string;
  members: TeamMemberView[];
  availabilityCount: number;
  availabilitySlotIds: string[];
};

import { getTournamentCategories } from "./categories";

/** Inscripciones de un torneo vistas por su organizador (con emails de los integrantes). */
export const listTournamentTeams = cache(async (tournamentId: string): Promise<OrganizerTeam[]> => {
  const supabase = await createClient();
  const [{ data, error }, categories, tourRes] = await Promise.all([
    (supabase as any)
      .from("teams")
      .select("*, team_members(id, email, display_name, user_id, role, profiles(full_name)), team_availability(slot_id)")
      .eq("tournament_id", tournamentId)
      .order("created_at"),
    getTournamentCategories(tournamentId),
    supabase.from("tournaments").select("*").eq("id", tournamentId).maybeSingle(),
  ]);
  if (error) throw error;

  const singleCategoryId = categories.length === 1 ? categories[0]!.id : null;
  const paymentConfig = extractTournamentPaymentConfig(tourRes.data);
  const fallbackMap = extractFallbackPaymentsMap(tourRes.data);

  return data.map((team: Record<string, unknown>) => {
    const availabilitySlotIds = ((team.team_availability as { slot_id: string }[]) ?? []).map((a) => a.slot_id);
    const paymentInfo = resolveEntityPayment(team, fallbackMap, paymentConfig.enabled);
    return {
      id: team.id as string,
      name: team.name as string,
      logoUrl: (team.logo_url as string | null) ?? null,
      inviteCode: (team.invite_code as string | null) ?? null,
      status: team.status as TeamStatus,
      paymentStatus: paymentInfo.paymentStatus,
      paymentMethod: paymentInfo.paymentMethod,
      paidAt: paymentInfo.paidAt,
      paymentNotes: paymentInfo.paymentNotes,
      categoryId: ((team.category_id as string | null) ?? null) || singleCategoryId,
      testGenerated: team.test_generated as boolean,
      organizerRegistered: team.organizer_registered as boolean,
      createdAt: team.created_at as string,
      members: ((team.team_members as Parameters<typeof toMember>[0][]) ?? [])
        .map(toMember)
        .sort((a, b) =>
          a.role === b.role
            ? (a.fullName ?? a.displayName ?? a.email ?? "").localeCompare(b.fullName ?? b.displayName ?? b.email ?? "")
            : a.role === "captain"
              ? -1
              : 1,
        ),
      availabilityCount: availabilitySlotIds.length,
      availabilitySlotIds,
    };
  });
});

export type AvailabilityMatrix = {
  teams: { id: string; name: string; status: TeamStatus }[];
  slots: SlotView[];
  rows: { teamId: string; slotId: string }[];
};

/** Datos para el resumen de disponibilidad del organizador (inscripciones no rechazadas). */
export const getAvailabilityMatrix = cache(async (tournamentId: string): Promise<AvailabilityMatrix> => {
  const supabase = await createClient();
  const [teamsRes, slots] = await Promise.all([
    (supabase as any)
      .from("teams")
      .select("id, name, status, team_availability(slot_id)")
      .eq("tournament_id", tournamentId)
      .neq("status", "rejected")
      .order("name")
      .limit(5000),
    supabase.from("time_slots").select("id, starts_at, ends_at, court_id, stage").eq("tournament_id", tournamentId).order("starts_at").limit(5000),
  ]);
  if (teamsRes.error) throw teamsRes.error;
  if (slots.error) throw slots.error;

  const rows = (teamsRes.data ?? []).flatMap((t: any) =>
    ((t.team_availability as Array<{ slot_id: string }>) ?? []).map((a) => ({
      teamId: t.id,
      slotId: a.slot_id,
    }))
  );

  return {
    teams: (teamsRes.data ?? []).map((t: any) => ({ id: t.id, name: t.name, status: t.status })),
    slots: slots.data.filter((s: any) => s.stage !== "playoff").map((s) => ({ id: s.id, startsAt: s.starts_at, endsAt: s.ends_at, courtId: s.court_id })),
    rows,
  };
});
