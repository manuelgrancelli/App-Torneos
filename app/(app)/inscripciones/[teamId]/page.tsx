import { CalendarDays, CalendarRange, Crown, ExternalLink, Trophy, UserRoundCheck, UserRoundX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AvailabilityPicker } from "@/components/availability/availability-picker";
import { MyMatches } from "@/components/matches/my-matches";
import { PlayerProgressPanel } from "@/components/player/player-progress-panel";
import { ShareTeamInvitation } from "@/components/player/share-team-invitation";
import { AddMemberInline } from "@/components/registration/add-member-inline";
import { RemoveMemberButton } from "@/components/registration/remove-member-button";
import { TeamActions } from "@/components/registration/team-actions";
import { TeamInviteCard } from "@/components/registration/team-invite-card";
import { TeamPaymentCard } from "@/components/payments/team-payment-card";
import { TeamShield } from "@/components/teams/team-shield";
import { StatusBadge, TeamStatusBadge, SportBadge } from "@/components/tournaments/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth";
import { buildTeamMatches } from "@/lib/competition-view";
import { type Competition, getCompetition } from "@/lib/data/competition";
import { getTeamForMember } from "@/lib/data/teams";
import { formatDateRange } from "@/lib/dates";
import { teamNoun } from "@/lib/domain/tournament-status";
import { buildPlayerProgress } from "@/lib/player-progress";

export const metadata: Metadata = { title: "Mi inscripción" };

/** Inscripción vista por un integrante: estado, plantel y disponibilidad. */
export default async function TeamPage({ params }: PageProps<"/inscripciones/[teamId]">) {
  const { teamId } = await params;
  if (!z.uuid().safeParse(teamId).success) notFound();
  const user = await getCurrentUser();
  if (!user) notFound();
  const team = await getTeamForMember(teamId, user.id);
  if (!team) notFound();

  const { tournament } = team;
  const effectiveStatus = team.category?.status ?? tournament.status;
  const registrationOpen = effectiveStatus === "registration_open";
  const noun = teamNoun(tournament.minTeamSize, false, tournament.sportName);
  // Solo contar como "pendiente de aceptar invitación" a los integrantes que tienen email cargado
  const pendingMembers = team.members.filter((m) => m.role === "player" && !m.userId && Boolean(m.email)).length;
  const unclaimedSlots = team.members.filter((m) => m.role === "player" && !m.userId && !m.email).length;
  const started = !["draft", "registration_open"].includes(effectiveStatus);
  const competition = started ? await getCompetition(tournament.id) : null;
  // Progreso del equipo (D-122). Antes de los grupos alcanza con una competencia vacía.
  const emptyCompetition: Competition = {
    teams: [{ id: team.id, name: team.name, status: team.status }],
    groups: [],
    matches: [],
    confirmations: [],
    categories: [],
  };
  const progress = buildPlayerProgress({
    teamId: team.id,
    tournamentStatus: effectiveStatus,
    championTeamId: tournament.championTeamId,
    competition: competition ?? emptyCompetition,
    scoring: tournament.scoringConfig,
    standings: tournament.standingsConfig,
    playoff: tournament.playoffConfig,
  });
  const teamNames = new Map((competition?.teams ?? []).map((t) => [t.id, t.name]));
  const teamMembers = new Map((competition?.teams ?? []).map((t) => [t.id, (t.members ?? []).map((m) => m.name)]));
  const courtNames = new Map(team.courts.map((c) => [c.id, c.name]));
  const pendingInvites = team.isCaptain && registrationOpen
    ? team.members.filter((m) => m.role === "player" && !m.userId && m.email)
    : [];
  const myMatches = competition
    ? buildTeamMatches(
        team.id,
        competition.matches,
        competition.groups,
        new Map(competition.teams.map((t) => [t.id, t.name])),
        new Map(team.courts.map((c) => [c.id, c.name])),
        competition.confirmations,
      )
    : [];

  return (
    <div className="w-full min-w-0 max-w-full overflow-x-hidden space-y-6">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-foreground">{tournament.name}</span>
          <SportBadge sport={tournament.sportName} />
          {team.category ? (
            <Badge variant="outline" className="text-xs">
              {team.category.name}
            </Badge>
          ) : null}
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <TeamShield logoUrl={team.logoUrl} teamName={team.name} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight truncate">{team.name}</h1>
                <TeamStatusBadge status={team.status} />
              </div>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground mt-0.5">
                <span className="inline-flex items-center gap-1">
                  <CalendarDays className="size-4" aria-hidden="true" />
                  {formatDateRange(tournament.startsOn, tournament.endsOn)}
                </span>
                <StatusBadge status={effectiveStatus} />
              </p>
            </div>
          </div>
          {tournament.status !== "draft" ? (
            <div className="shrink-0 pt-1 sm:pt-0">
              <Button
                asChild
                variant="outline"
                className="w-full sm:w-auto h-9 gap-2 font-medium shadow-2xs border-primary/30 bg-primary/5 hover:bg-primary/10 text-primary hover:text-primary transition-all"
              >
                <Link href={`/t/${tournament.slug}?vista=fixture`} target="_blank" rel="noopener">
                  <CalendarRange className="size-4 text-primary" aria-hidden="true" />
                  <span>Ver fixture completo</span>
                  <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  <span className="sr-only">(se abre en una pestaña nueva)</span>
                </Link>
              </Button>
            </div>
          ) : null}
        </div>
      </header>

      {tournament.circuit ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-950 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <Trophy className="size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>
              Fecha {tournament.circuitOrder ? `${tournament.circuitOrder} del ` : "del "}
              circuito <strong>{tournament.circuit.name}</strong>
            </span>
          </div>
          <Link
            href={`/circuitos/${tournament.circuit.id}`}
            className="font-semibold text-primary underline underline-offset-2 hover:opacity-85 inline-flex items-center gap-1"
          >
            Ver tabla de posiciones &rarr;
          </Link>
        </div>
      ) : null}

      {team.status === "pending" ? (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Tu inscripción está pendiente: el organizador tiene que aprobarla.
          {pendingMembers > 0 ? " Hay integrantes que todavía no aceptaron la invitación." : ""}
        </p>
      ) : team.status === "rejected" ? (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-900">
          El organizador rechazó la inscripción. Podés editar el equipo para que la vuelva a revisar.
        </p>
      ) : null}

      <TeamPaymentCard
        teamId={team.id}
        tournamentId={tournament.id}
        teamName={team.name}
        isCaptain={team.isCaptain}
        paymentStatus={team.paymentStatus}
        paymentMethod={team.paymentMethod}
        paidAt={team.paidAt}
        paymentNotes={team.paymentNotes}
        paymentConfig={tournament.paymentConfig}
      />

      <PlayerProgressPanel
        progress={progress}
        tournamentStatus={effectiveStatus}
        timezone={tournament.timezone}
        teamNames={teamNames}
        teamMembers={teamMembers}
        courtNames={courtNames}
      />

      {started ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className="text-base font-semibold">Mis partidos</h2>
            </CardTitle>
            {tournament.resultsRequireConfirmation ? (
              <CardDescription>El organizador carga los resultados y tu equipo los confirma u objeta.</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent>
            <MyMatches
              teamId={team.id}
              timezone={tournament.timezone}
              matches={myMatches}
              requireConfirmation={tournament.resultsRequireConfirmation}
            />
          </CardContent>
        </Card>
      ) : null}

      <div className={started ? "space-y-6" : "grid gap-6 lg:grid-cols-[1fr_2fr]"}>
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>
                <h2 className="text-base font-semibold">{noun === "pareja" ? "Pareja" : "Equipo"}</h2>
              </CardTitle>
              <span className="text-xs text-muted-foreground font-medium">
                {team.members.length} {team.members.length === 1 ? "integrante" : "integrantes"}
                {tournament.minTeamSize > team.members.length ? ` (mínimo ${tournament.minTeamSize})` : ""}
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {team.isCaptain && registrationOpen && team.inviteCode ? (
              <TeamInviteCard
                inviteCode={team.inviteCode}
                teamName={team.name}
                tournamentName={tournament.name}
              />
            ) : null}

            {team.members.length < tournament.minTeamSize ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
                <p className="font-semibold flex items-center gap-1.5">
                  <span>{noun === "pareja" ? "Pareja incompleta" : "Plantel incompleto"}</span>
                </p>
                <p className="mt-1 text-muted-foreground">
                  {noun === "pareja"
                    ? "En los torneos de pádel se compite de a dos. Falta sumar el email de tu pareja. Hacé click en \"Editar equipo\" para agregarlo y que quede completa."
                    : `El equipo necesita al menos ${tournament.minTeamSize} jugadores para ser aprobado. Compartí el link de invitación o agregá compañeros abajo.`}
                </p>
              </div>
            ) : null}

            <ul className="divide-y rounded-lg border">
              {team.members.map((member) => (
                <li key={member.id} className="flex items-center gap-3 px-3 py-2">
                  {member.userId ? (
                    <UserRoundCheck className="size-5 shrink-0 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <UserRoundX className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {member.fullName ?? member.displayName ?? member.email ?? "Sin nombre"}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {member.userId
                        ? member.email
                        : member.email
                          ? "Pendiente de aceptar la invitación"
                          : "Sin cuenta asociada"}
                    </p>
                  </div>
                  {member.role === "captain" ? (
                    <Badge variant="secondary">
                      <Crown aria-hidden="true" />
                      Capitán
                    </Badge>
                  ) : team.isCaptain && registrationOpen ? (
                    <RemoveMemberButton
                      teamId={team.id}
                      memberId={member.id}
                      memberName={member.fullName ?? member.displayName ?? member.email ?? "compañero"}
                    />
                  ) : null}
                </li>
              ))}
            </ul>

            {team.isCaptain && registrationOpen ? (
              <AddMemberInline
                teamId={team.id}
                isFull={team.members.length >= tournament.maxTeamSize && unclaimedSlots === 0}
                hasUnclaimedSlot={team.members.length >= tournament.maxTeamSize && unclaimedSlots > 0}
              />
            ) : null}

            {pendingInvites.map((member) => (
              <ShareTeamInvitation
                key={member.id}
                teamId={team.id}
                memberId={member.id}
                memberLabel={member.fullName ?? member.displayName ?? member.email ?? "Tu compañero"}
              />
            ))}

            {registrationOpen ? (
              <TeamActions
                teamId={team.id}
                teamName={team.name}
                teamSize={tournament.minTeamSize}
                sportId={tournament.sportName}
                scoringType={tournament.scoringConfig.type}
                logoUrl={team.logoUrl}
                isCaptain={team.isCaptain}
                captainName={team.members.find((m) => m.role === "captain")?.fullName ?? user.fullName}
                captainEmail={team.members.find((m) => m.role === "captain")?.email ?? user.email}
                companionEmails={team.members.flatMap((member) =>
                  member.role !== "captain" && member.email ? [member.email] : [],
                )}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                La inscripción ya cerró: para cambios, hablá con el organizador.
              </p>
            )}
          </CardContent>
        </Card>

        {!started ? (
          <Card>
            <CardHeader>
              <CardTitle>
                <h2 className="text-base font-semibold">Disponibilidad</h2>
              </CardTitle>
              <CardDescription>
                {registrationOpen
                  ? "Pre-marcamos todas las franjas como disponibles. Desmarcá los horarios en los que NO puedan jugar para armar el fixture."
                  : "La inscripción cerró: la disponibilidad ya no se puede cambiar."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AvailabilityPicker
                teamId={team.id}
                timezone={tournament.timezone}
                slots={team.slots}
                courts={team.courts}
                selected={team.availability}
                readOnly={!registrationOpen}
              />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
