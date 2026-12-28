import { describe, expect, it } from "vitest";
import { compareMatchesChronological, buildBoardMatches, groupStandings, matchStageLabel, qualifiersFromStandings, cardsFromMatches, resolvePendingRival } from "./competition-view";
import type { MatchView, GroupView, ConfirmationView } from "@/lib/data/competition";
import type { StandingRow } from "@/lib/domain/standings";

describe("compareMatchesChronological", () => {
  it("ordena partidos del primero al último por fecha y franja horaria", () => {
    // Torneo de jueves a sábado con franjas de 10 a 15
    const matchJueves10 = {
      id: "m-jue-10",
      startsAt: "2026-10-15T13:00:00.000Z", // 10:00 UTC-3
      courtName: "Cancha 1",
    };
    const matchJueves11 = {
      id: "m-jue-11",
      startsAt: "2026-10-15T14:00:00.000Z", // 11:00 UTC-3
      courtName: "Cancha 1",
    };
    const matchViernes10 = {
      id: "m-vie-10",
      startsAt: "2026-10-16T13:00:00.000Z", // 10:00 UTC-3
      courtName: "Cancha 1",
    };
    const matchSabado14 = {
      id: "m-sab-14",
      startsAt: "2026-10-17T17:00:00.000Z", // 14:00 UTC-3
      courtName: "Cancha 1",
    };

    const list = [matchSabado14, matchJueves11, matchViernes10, matchJueves10];
    list.sort(compareMatchesChronological);

    expect(list.map((m) => m.id)).toEqual([
      "m-jue-10",
      "m-jue-11",
      "m-vie-10",
      "m-sab-14",
    ]);
  });

  it("a la misma hora y fecha desempata por cancha: Cancha 1, Cancha 2, Cancha 10", () => {
    // Ejemplo del usuario: "cancha 1 de 10 a 11 pareja a vs b, despues cancha 2 de 10 a 11 pareja c vs d"
    const matchCancha10 = {
      id: "m-c10",
      startsAt: "2026-10-15T13:00:00.000Z",
      courtName: "Cancha 10",
    };
    const matchCancha2 = {
      id: "m-c2",
      startsAt: "2026-10-15T13:00:00.000Z",
      courtName: "Cancha 2",
    };
    const matchCancha1 = {
      id: "m-c1",
      startsAt: "2026-10-15T13:00:00.000Z",
      courtName: "Cancha 1",
    };

    const list = [matchCancha10, matchCancha2, matchCancha1];
    list.sort(compareMatchesChronological);

    expect(list.map((m) => m.id)).toEqual(["m-c1", "m-c2", "m-c10"]);
  });

  it("ubica los partidos sin horario programado al final", () => {
    const scheduled = {
      id: "m-prog",
      startsAt: "2026-10-15T13:00:00.000Z",
      courtName: "Cancha 1",
    };
    const unscheduled1 = {
      id: "m-sin-1",
      startsAt: null,
      courtName: null,
      stage: "group",
      round: 1,
    };
    const unscheduled2 = {
      id: "m-sin-2",
      startsAt: null,
      courtName: null,
      stage: "group",
      round: 2,
    };

    const list = [unscheduled2, scheduled, unscheduled1];
    list.sort(compareMatchesChronological);

    expect(list.map((m) => m.id)).toEqual(["m-prog", "m-sin-1", "m-sin-2"]);
  });
});

describe("buildBoardMatches", () => {
  it("devuelve los partidos del tablero ordenados cronológicamente", () => {
    const rawMatches: MatchView[] = [
      {
        id: "m2",
        stage: "group",
        round: 1,
        position: 2,
        groupId: "g1",
        homeTeamId: "t3",
        awayTeamId: "t4",
        startsAt: "2026-10-15T13:00:00.000Z",
        endsAt: "2026-10-15T14:00:00.000Z",
        courtId: "c2",
        slotId: "s2",
        winnerTeamId: null,
        isDraw: false,
        result: null,
        isWalkover: false,
        isBye: false,
        isThirdPlace: false,
        resultStatus: null,
        scheduleLocked: false,
        categoryId: null,
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
      {
        id: "m1",
        stage: "group",
        round: 1,
        position: 1,
        groupId: "g1",
        homeTeamId: "t1",
        awayTeamId: "t2",
        startsAt: "2026-10-15T13:00:00.000Z",
        endsAt: "2026-10-15T14:00:00.000Z",
        courtId: "c1",
        slotId: "s1",
        winnerTeamId: null,
        isDraw: false,
        result: null,
        isWalkover: false,
        isBye: false,
        isThirdPlace: false,
        resultStatus: null,
        scheduleLocked: false,
        categoryId: null,
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
      {
        id: "m3",
        stage: "group",
        round: 2,
        position: 1,
        groupId: "g1",
        homeTeamId: "t1",
        awayTeamId: "t3",
        startsAt: "2026-10-15T14:00:00.000Z",
        endsAt: "2026-10-15T15:00:00.000Z",
        courtId: "c1",
        slotId: "s3",
        winnerTeamId: null,
        isDraw: false,
        result: null,
        isWalkover: false,
        isBye: false,
        isThirdPlace: false,
        resultStatus: null,
        scheduleLocked: false,
        categoryId: null,
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
    ];

    const groups: GroupView[] = [
      { id: "g1", name: "Grupo A", position: 1, teamIds: ["t1", "t2", "t3", "t4"], tiebreakSeed: 0 },
    ];
    const teamNames = new Map([
      ["t1", "Pareja A"],
      ["t2", "Pareja B"],
      ["t3", "Pareja C"],
      ["t4", "Pareja D"],
    ]);
    const courtNames = new Map([
      ["c1", "Cancha 1"],
      ["c2", "Cancha 2"],
    ]);
    const confirmations: ConfirmationView[] = [];

    const board = buildBoardMatches(rawMatches, groups, teamNames, courtNames, confirmations);

    // Debe quedar primero m1 (Cancha 1, 10:00), luego m2 (Cancha 2, 10:00), luego m3 (Cancha 1, 11:00)
    expect(board.map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
    expect(board[0]?.courtName).toBe("Cancha 1");
    expect(board[1]?.courtName).toBe("Cancha 2");
    expect(board[2]?.courtName).toBe("Cancha 1");
  });

  it("en grupos de 4 equipos, los partidos de fecha 2 muestran etiquetas y nombres de ganadores/perdedores", () => {
    const rawMatches: MatchView[] = [
      {
        id: "m-r2-0",
        stage: "group",
        round: 2,
        position: 0,
        groupId: "g1",
        homeTeamId: null,
        awayTeamId: null,
        startsAt: null,
        endsAt: null,
        courtId: null,
        slotId: null,
        winnerTeamId: null,
        isDraw: false,
        result: null,
        isWalkover: false,
        isBye: false,
        isThirdPlace: false,
        resultStatus: null,
        scheduleLocked: false,
        categoryId: null,
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
      {
        id: "m-r2-1",
        stage: "group",
        round: 2,
        position: 1,
        groupId: "g1",
        homeTeamId: null,
        awayTeamId: null,
        startsAt: null,
        endsAt: null,
        courtId: null,
        slotId: null,
        winnerTeamId: null,
        isDraw: false,
        result: null,
        isWalkover: false,
        isBye: false,
        isThirdPlace: false,
        resultStatus: null,
        scheduleLocked: false,
        categoryId: null,
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
    ];

    const groups: GroupView[] = [
      { id: "g1", name: "Grupo A", position: 0, teamIds: ["t1", "t2", "t3", "t4"], tiebreakSeed: 0 },
    ];

    expect(matchStageLabel(rawMatches[0]!, groups, 1)).toBe("Grupo A · Final (1° y 2° puesto)");
    expect(matchStageLabel(rawMatches[1]!, groups, 1)).toBe("Grupo A · Duelo 3° puesto (Pasa a playoff)");

    const board = buildBoardMatches(rawMatches, groups, new Map(), new Map(), []);
    expect(board[0]?.homeName).toBe("Ganador P1");
    expect(board[0]?.awayName).toBe("Ganador P2");
    expect(board[1]?.homeName).toBe("Perdedor P1");
    expect(board[1]?.awayName).toBe("Perdedor P2");
  });
});

describe("qualifiersFromStandings", () => {
  it("en grupos de 4 equipos clasifica exactamente a los 3 primeros aunque perGroup esté configurado en 2", () => {
    const group: GroupView = {
      id: "g1",
      name: "Grupo A",
      position: 0,
      teamIds: ["t1", "t2", "t3", "t4"],
      tiebreakSeed: 0,
    };
    const rows: StandingRow[] = [
      { teamId: "t1", position: 1, played: 2, won: 2, drawn: 0, lost: 0, points: 6, setsFor: 4, setsAgainst: 0, gamesFor: 24, gamesAgainst: 10, goalsFor: 0, goalsAgainst: 0, decidedByLottery: false },
      { teamId: "t2", position: 2, played: 2, won: 1, drawn: 0, lost: 1, points: 3, setsFor: 2, setsAgainst: 2, gamesFor: 18, gamesAgainst: 16, goalsFor: 0, goalsAgainst: 0, decidedByLottery: false },
      { teamId: "t3", position: 3, played: 2, won: 1, drawn: 0, lost: 1, points: 3, setsFor: 2, setsAgainst: 2, gamesFor: 16, gamesAgainst: 18, goalsFor: 0, goalsAgainst: 0, decidedByLottery: false },
      { teamId: "t4", position: 4, played: 2, won: 0, drawn: 0, lost: 2, points: 0, setsFor: 0, setsAgainst: 4, gamesFor: 8, gamesAgainst: 24, goalsFor: 0, goalsAgainst: 0, decidedByLottery: false },
    ];

    const qualifiers = qualifiersFromStandings([{ group, rows }], 2, "sets");
    expect(qualifiers.map((q) => q.teamId)).toEqual(["t1", "t2", "t3"]);
    expect(qualifiers).toHaveLength(3);
    const qualifiersWithoutAdvance3 = qualifiersFromStandings([{ group, rows }], 2, "sets", false);
    expect(qualifiersWithoutAdvance3.map((q) => q.teamId)).toEqual(["t1", "t2"]);
    expect(qualifiersWithoutAdvance3).toHaveLength(2);
  });
});

describe("groupStandings", () => {
  it("solo contabiliza partidos de stage === 'group' y excluye byes y playoffs", () => {
    const group: GroupView = {
      id: "g1",
      name: "Zona A",
      position: 0,
      teamIds: ["t1", "t2", "t3"],
      tiebreakSeed: 0,
    };

    const matches: MatchView[] = [
      // 2 partidos de fase de grupos para t1: ganó ambos (2 PJ, 2 PG)
      {
        id: "m1",
        stage: "group",
        groupId: "g1",
        round: 1,
        position: 0,
        homeTeamId: "t1",
        awayTeamId: "t2",
        winnerTeamId: "t1",
        isDraw: false,
        isBye: false,
        isThirdPlace: false,
        isWalkover: false,
        slotId: null,
        courtId: null,
        startsAt: null,
        endsAt: null,
        scheduleLocked: false,
        resultStatus: "confirmed",
        result: { type: "sets", sets: [{ home: 6, away: 2 }, { home: 6, away: 3 }] },
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
      {
        id: "m2",
        stage: "group",
        groupId: "g1",
        round: 2,
        position: 0,
        homeTeamId: "t1",
        awayTeamId: "t3",
        winnerTeamId: "t1",
        isDraw: false,
        isBye: false,
        isThirdPlace: false,
        isWalkover: false,
        slotId: null,
        courtId: null,
        startsAt: null,
        endsAt: null,
        scheduleLocked: false,
        resultStatus: "confirmed",
        result: { type: "sets", sets: [{ home: 6, away: 4 }, { home: 6, away: 3 }] },
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
      // Partido de playoff: Bye en cuartos (no debe sumarse a la fase de grupos)
      {
        id: "m_bye",
        stage: "playoff",
        groupId: null,
        round: 1,
        position: 0,
        homeTeamId: "t1",
        awayTeamId: null,
        winnerTeamId: "t1",
        isDraw: false,
        isBye: true,
        isThirdPlace: false,
        isWalkover: false,
        slotId: null,
        courtId: null,
        startsAt: null,
        endsAt: null,
        scheduleLocked: false,
        resultStatus: "confirmed",
        result: null,
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
      // Partido de playoff con resultado (no debe sumarse a la fase de grupos)
      {
        id: "m_playoff",
        stage: "playoff",
        groupId: "g1" as any, // incluso si erróneamente tuviera groupId
        round: 2,
        position: 0,
        homeTeamId: "t1",
        awayTeamId: "t4",
        winnerTeamId: "t1",
        isDraw: false,
        isBye: false,
        isThirdPlace: false,
        isWalkover: false,
        slotId: null,
        courtId: null,
        startsAt: null,
        endsAt: null,
        scheduleLocked: false,
        resultStatus: "confirmed",
        result: { type: "sets", sets: [{ home: 6, away: 0 }, { home: 6, away: 0 }] },
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
    ];

    const scoring = {
      type: "sets" as const,
      bestOf: 3 as const,
      gamesPerSet: 6,
      tiebreak: true,
      decidingSet: "full" as const,
      superTiebreakPoints: 10,
      superTiebreakUntil: "all" as const,
    };
    const standingsConfig = { points: { win: 2, draw: 1, loss: 0 }, tiebreakers: ["points", "wins", "set_diff", "game_diff"] as any };

    const [result] = groupStandings([group], matches, scoring, standingsConfig);
    const rowT1 = result?.rows.find((r: StandingRow) => r.teamId === "t1");

    expect(rowT1).toBeDefined();
    // t1 debe tener EXACTAMENTE 2 partidos jugados y 2 ganados (nunca 3 ni 4)
    expect(rowT1?.played).toBe(2);
    expect(rowT1?.won).toBe(2);
    expect(rowT1?.points).toBe(4);
  });
});

describe("cardsFromMatches", () => {
  it("deduplica cruces si existen partidos duplicados para la misma ronda y posición (D-172)", () => {
    const rawMatches: MatchView[] = [
      // 3 copias de Octavos Cruce 1
      {
        id: "m_r1_p1_v1",
        stage: "playoff",
        categoryId: "cat-5ta",
        groupId: null,
        round: 1,
        position: 1,
        homeTeamId: null,
        awayTeamId: null,
        winnerTeamId: null,
        isDraw: false,
        isBye: false,
        isThirdPlace: false,
        isWalkover: false,
        slotId: null,
        courtId: null,
        startsAt: null,
        endsAt: null,
        scheduleLocked: false,
        resultStatus: null,
        result: null,
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
      {
        id: "m_r1_p1_v2",
        stage: "playoff",
        categoryId: "cat-5ta",
        groupId: null,
        round: 1,
        position: 1,
        homeTeamId: null,
        awayTeamId: null,
        winnerTeamId: null,
        isDraw: false,
        isBye: false,
        isThirdPlace: false,
        isWalkover: false,
        slotId: null,
        courtId: null,
        startsAt: null,
        endsAt: null,
        scheduleLocked: false,
        resultStatus: null,
        result: null,
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
      // Octavos Cruce 2
      {
        id: "m_r1_p2",
        stage: "playoff",
        categoryId: "cat-5ta",
        groupId: null,
        round: 1,
        position: 2,
        homeTeamId: null,
        awayTeamId: null,
        winnerTeamId: null,
        isDraw: false,
        isBye: false,
        isThirdPlace: false,
        isWalkover: false,
        slotId: null,
        courtId: null,
        startsAt: null,
        endsAt: null,
        scheduleLocked: false,
        resultStatus: null,
        result: null,
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
      // Final
      {
        id: "m_r4_p1",
        stage: "playoff",
        categoryId: "cat-5ta",
        groupId: null,
        round: 4,
        position: 1,
        homeTeamId: null,
        awayTeamId: null,
        winnerTeamId: null,
        isDraw: false,
        isBye: false,
        isThirdPlace: false,
        isWalkover: false,
        slotId: null,
        courtId: null,
        startsAt: null,
        endsAt: null,
        scheduleLocked: false,
        resultStatus: null,
        result: null,
        nextMatchId: null,
        nextMatchSide: null,
        loserNextMatchId: null,
        loserNextMatchSide: null,
      },
    ];

    const cards = cardsFromMatches(rawMatches, new Map(), new Map(), undefined, "cat-5ta");
    expect(cards).toHaveLength(3); // Cruce 1, Cruce 2 y Final (sin el Cruce 1 duplicado)
    expect(cards.map((c) => `${c.round}-${c.position}`)).toEqual(["1-1", "1-2", "4-1"]);
  });
});

describe("resolvePendingRival", () => {
  const baseMatch: MatchView = {
    id: "m",
    categoryId: null,
    stage: "playoff",
    groupId: null,
    round: 1,
    position: 0,
    homeTeamId: null,
    awayTeamId: null,
    isBye: false,
    isThirdPlace: false,
    nextMatchId: null,
    nextMatchSide: null,
    loserNextMatchId: null,
    loserNextMatchSide: null,
    slotId: null,
    courtId: null,
    startsAt: null,
    endsAt: null,
    scheduleLocked: false,
    result: null,
    winnerTeamId: null,
    isDraw: false,
    isWalkover: false,
    resultStatus: null,
  };

  it("resuelve los 2 posibles rivales desde un partido de 16avos que alimenta Octavos", () => {
    const octavosMatch: MatchView = {
      ...baseMatch,
      id: "m-octavos-0",
      round: 2,
      position: 0,
      homeTeamId: "mi-equipo",
      awayTeamId: null,
    };
    const feeder16avos: MatchView = {
      ...baseMatch,
      id: "m-16avos-1",
      round: 1,
      position: 1,
      homeTeamId: "rival-a",
      awayTeamId: "rival-b",
      nextMatchId: "m-octavos-0",
      nextMatchSide: "away",
    };

    const teamNames = new Map([
      ["mi-equipo", "Grancelli / Mamushka"],
      ["rival-a", "Pérez / Gómez"],
      ["rival-b", "López / Díaz"],
    ]);

    // 5 rondas totales: R1=16avos, R2=Octavos, R3=Cuartos, R4=Semifinal, R5=Final
    const resolved = resolvePendingRival(octavosMatch, "mi-equipo", [feeder16avos, octavosMatch], teamNames, 5);
    expect(resolved.possibleRivals).toEqual(["Pérez / Gómez", "López / Díaz"]);
    expect(resolved.rivalSourceLabel).toBe("Ganador de 16avos de final");
  });

  it("devuelve 'Rival a definir' si el cruce previo todavía no tiene equipos asignados", () => {
    const octavosMatch: MatchView = {
      ...baseMatch,
      id: "m-octavos-0",
      round: 2,
      position: 0,
      homeTeamId: "mi-equipo",
      awayTeamId: null,
    };
    const feeder16avos: MatchView = {
      ...baseMatch,
      id: "m-16avos-1",
      round: 1,
      position: 1,
      homeTeamId: null,
      awayTeamId: null,
      nextMatchId: "m-octavos-0",
      nextMatchSide: "away",
    };

    const resolved = resolvePendingRival(octavosMatch, "mi-equipo", [feeder16avos, octavosMatch], new Map(), 5);
    expect(resolved.rivalName).toBe("Rival a definir");
    expect(resolved.possibleRivals).toBeNull();
    expect(resolved.rivalSourceLabel).toBe("Ganador de 16avos de final");
  });
});



