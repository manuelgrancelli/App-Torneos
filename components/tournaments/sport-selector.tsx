"use client";

import { Check, CircleDot, Flame, Shield, Sparkles, Trophy, User, Users } from "lucide-react";
import type { SportOption } from "./tournament-form";
import { cn } from "@/lib/utils";

type SportSelectorProps = {
  sports: SportOption[];
  value: string;
  onChange: (sportId: string) => void;
  isAmerican?: boolean;
  onAmericanChange?: (isAmerican: boolean) => void;
  disabled?: boolean;
};

function getSportIcon(id: string) {
  const normalized = id.toLowerCase();
  if (normalized.includes("padel") || normalized.includes("pádel")) {
    return CircleDot;
  }
  if (normalized.includes("tenis") || normalized.includes("tennis")) {
    return Trophy;
  }
  if (normalized.includes("futbol") || normalized.includes("fútbol") || normalized.includes("soccer")) {
    return Shield;
  }
  return Flame;
}

export function SportSelector({
  sports,
  value,
  onChange,
  isAmerican = false,
  onAmericanChange,
  disabled,
}: SportSelectorProps) {
  const tenisSingleSport = sports.find((s) => s.id === "tenis-single");
  const tenisDoublesSport = sports.find((s) => s.id === "tenis");

  // Filtrar tenis-single de la grilla principal para que no aparezca como recuadro aparte (D-156)
  const visibleSports = sports.filter((s) => s.id !== "tenis-single");
  const isPadelSelected = value === "padel";
  const isTenisSelected = value === "tenis" || value === "tenis-single";
  const isTenisSingle = value === "tenis-single";

  return (
    <div className="space-y-4">
      <div
        role="radiogroup"
        aria-label="Seleccionar deporte del torneo"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        {visibleSports.map((sport) => {
          const isTenisCard = sport.id === "tenis";
          const isPadelCard = sport.id === "padel";
          const isSelected = isTenisCard
            ? isTenisSelected
            : sport.id === value;

          const Icon = getSportIcon(sport.id);

          const formatLabel = isTenisCard
            ? isTenisSingle
              ? "Individual (Singles · 1 vs 1)"
              : "Parejas (Dobles · 2 vs 2)"
            : isPadelCard
              ? isAmerican
                ? "Torneo Americano (Puntos o tiempo)"
                : "Torneo común (Por categorías)"
              : sport.id.includes("futbol")
                ? "Equipos · Reglas y formato por afiche"
                : sport.minTeamSize === 2
                  ? "Parejas (2 por equipo)"
                  : sport.minTeamSize === 1
                    ? "Individual (1 vs 1)"
                    : `Equipos de ${sport.minTeamSize}`;

          const ruleSummary =
            isPadelCard && isAmerican
              ? "Puntos o tiempo rotativo"
              : sport.defaultScoringConfig.type === "sets"
                ? `Sets a ${sport.defaultScoringConfig.gamesPerSet} games`
                : "Marcador por goles";

          return (
            <div
              key={sport.id}
              role="radio"
              aria-checked={isSelected}
              tabIndex={disabled ? -1 : 0}
              onClick={() => {
                if (disabled) return;
                if (isTenisCard) {
                  onAmericanChange?.(false);
                  if (value === "tenis-single") {
                    onChange(tenisSingleSport?.id ?? "tenis-single");
                  } else {
                    onChange(tenisDoublesSport?.id ?? "tenis");
                  }
                } else if (isPadelCard) {
                  onChange("padel");
                } else {
                  onAmericanChange?.(false);
                  onChange(sport.id);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  if (disabled) return;
                  if (isTenisCard) {
                    onAmericanChange?.(false);
                    onChange(isTenisSingle ? (tenisSingleSport?.id ?? "tenis-single") : (tenisDoublesSport?.id ?? "tenis"));
                  } else if (isPadelCard) {
                    onChange("padel");
                  } else {
                    onAmericanChange?.(false);
                    onChange(sport.id);
                  }
                }
              }}
              className={cn(
                "group relative flex flex-col justify-between rounded-xl border p-4 text-left transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                isSelected
                  ? "border-emerald-500 bg-emerald-500/[0.04] shadow-sm ring-2 ring-emerald-500/20 dark:bg-emerald-500/[0.08] -translate-y-0.5"
                  : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 hover:-translate-y-0.5 hover:border-emerald-500/40 hover:shadow-sm",
                disabled && "cursor-not-allowed opacity-60 hover:translate-y-0 hover:shadow-none",
              )}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors duration-200",
                      isSelected
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "bg-muted text-muted-foreground group-hover:bg-emerald-500/10 group-hover:text-emerald-600 dark:group-hover:text-emerald-400",
                    )}
                  >
                    <Icon className="size-5" aria-hidden="true" />
                  </div>

                  {isSelected ? (
                    <span
                      aria-hidden="true"
                      className="animate-scale-in flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xs"
                    >
                      <Check className="size-3 stroke-[3]" />
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="size-5 shrink-0 rounded-full border border-zinc-300 dark:border-zinc-700 transition-colors group-hover:border-emerald-500/50"
                    />
                  )}
                </div>

                <div className="mt-3.5 space-y-1">
                  <h3 className="text-base font-bold tracking-tight text-foreground">{sport.name}</h3>
                  <p className="text-xs font-medium text-muted-foreground">{formatLabel}</p>
                  <div className="pt-1.5">
                    <span className="inline-block rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {ruleSummary}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selector destacado de modalidad para Pádel: Torneo común vs Torneo americano */}
      {isPadelSelected ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 p-4 shadow-xs space-y-3 animate-in fade-in-50 duration-200">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-foreground">
              Tipo de torneo de Pádel
            </p>
            <p className="text-xs text-muted-foreground">
              Elegí si querés armar un torneo tradicional por categorías o un torneo americano express.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Tipo de torneo de pádel"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <button
              type="button"
              role="radio"
              aria-checked={!isAmerican}
              disabled={disabled}
              onClick={() => {
                onChange("padel");
                onAmericanChange?.(false);
              }}
              className={cn(
                "group relative flex items-start gap-3 rounded-xl border-2 p-3.5 text-left transition-all cursor-pointer",
                !isAmerican
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-md shadow-emerald-600/20"
                  : "border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/40 text-foreground hover:border-emerald-500/60 hover:bg-emerald-500/[0.04]"
              )}
            >
              <div
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors",
                  !isAmerican
                    ? "bg-white/20 text-white"
                    : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
                )}
              >
                <Trophy className="size-4" aria-hidden="true" />
              </div>

              <div className="min-w-0 flex-1 pr-6">
                <span className="block text-sm font-bold leading-tight">
                  Torneo común
                </span>
                <span
                  className={cn(
                    "mt-1 block text-xs leading-snug",
                    !isAmerican ? "text-emerald-50/95" : "text-muted-foreground"
                  )}
                >
                  Por categorías, zonas y playoffs. Partidos tradicionales a sets.
                </span>
              </div>

              <span
                aria-hidden="true"
                className={cn(
                  "absolute right-3 top-3 flex size-5 items-center justify-center rounded-full transition-all",
                  !isAmerican
                    ? "bg-white text-emerald-600 shadow-xs"
                    : "border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                )}
              >
                {!isAmerican ? <Check className="size-3 stroke-[3]" /> : null}
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={isAmerican}
              disabled={disabled}
              onClick={() => {
                onChange("padel");
                onAmericanChange?.(true);
              }}
              className={cn(
                "group relative flex items-start gap-3 rounded-xl border-2 p-3.5 text-left transition-all cursor-pointer",
                isAmerican
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-md shadow-emerald-600/20"
                  : "border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/40 text-foreground hover:border-emerald-500/60 hover:bg-emerald-500/[0.04]"
              )}
            >
              <div
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors",
                  isAmerican
                    ? "bg-white/20 text-white"
                    : "bg-white dark:bg-zinc-800 text-amber-500 border border-zinc-200 dark:border-zinc-700"
                )}
              >
                <Sparkles className="size-4" aria-hidden="true" />
              </div>

              <div className="min-w-0 flex-1 pr-6">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-bold leading-tight">
                    Torneo americano
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                      isAmerican
                        ? "bg-white/20 text-white"
                        : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                    )}
                  >
                    Express
                  </span>
                </div>
                <span
                  className={cn(
                    "mt-1 block text-xs leading-snug",
                    isAmerican ? "text-emerald-50/95" : "text-muted-foreground"
                  )}
                >
                  Individual rotativo o parejas fijas. Partidos cortos a puntos o tiempo.
                </span>
              </div>

              <span
                aria-hidden="true"
                className={cn(
                  "absolute right-3 top-3 flex size-5 items-center justify-center rounded-full transition-all",
                  isAmerican
                    ? "bg-white text-emerald-600 shadow-xs"
                    : "border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                )}
              >
                {isAmerican ? <Check className="size-3 stroke-[3]" /> : null}
              </span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Selector destacado de modalidad para Tenis: Individual vs Dobles (D-156) */}
      {isTenisSelected ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 p-4 shadow-xs space-y-3 animate-in fade-in-50 duration-200">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-foreground">
              Modalidad de Tenis
            </p>
            <p className="text-xs text-muted-foreground">
              Elegí si se compite de forma individual o en parejas.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Modalidad de tenis"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <button
              type="button"
              role="radio"
              aria-checked={isTenisSingle}
              disabled={disabled}
              onClick={() => {
                onAmericanChange?.(false);
                onChange(tenisSingleSport?.id ?? "tenis-single");
              }}
              className={cn(
                "group relative flex items-start gap-3 rounded-xl border-2 p-3.5 text-left transition-all cursor-pointer",
                isTenisSingle
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-md shadow-emerald-600/20"
                  : "border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/40 text-foreground hover:border-emerald-500/60 hover:bg-emerald-500/[0.04]"
              )}
            >
              <div
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors",
                  isTenisSingle
                    ? "bg-white/20 text-white"
                    : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
                )}
              >
                <User className="size-4" aria-hidden="true" />
              </div>

              <div className="min-w-0 flex-1 pr-6">
                <span className="block text-sm font-bold leading-tight">
                  Individual (1 vs 1)
                </span>
                <span
                  className={cn(
                    "mt-1 block text-xs leading-snug",
                    isTenisSingle ? "text-emerald-50/95" : "text-muted-foreground"
                  )}
                >
                  Modalidad Singles · Inscripción individual por jugador.
                </span>
              </div>

              <span
                aria-hidden="true"
                className={cn(
                  "absolute right-3 top-3 flex size-5 items-center justify-center rounded-full transition-all",
                  isTenisSingle
                    ? "bg-white text-emerald-600 shadow-xs"
                    : "border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                )}
              >
                {isTenisSingle ? <Check className="size-3 stroke-[3]" /> : null}
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={!isTenisSingle}
              disabled={disabled}
              onClick={() => {
                onAmericanChange?.(false);
                onChange(tenisDoublesSport?.id ?? "tenis");
              }}
              className={cn(
                "group relative flex items-start gap-3 rounded-xl border-2 p-3.5 text-left transition-all cursor-pointer",
                !isTenisSingle
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-md shadow-emerald-600/20"
                  : "border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/40 text-foreground hover:border-emerald-500/60 hover:bg-emerald-500/[0.04]"
              )}
            >
              <div
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors",
                  !isTenisSingle
                    ? "bg-white/20 text-white"
                    : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
                )}
              >
                <Users className="size-4" aria-hidden="true" />
              </div>

              <div className="min-w-0 flex-1 pr-6">
                <span className="block text-sm font-bold leading-tight">
                  En parejas (Dobles)
                </span>
                <span
                  className={cn(
                    "mt-1 block text-xs leading-snug",
                    !isTenisSingle ? "text-emerald-50/95" : "text-muted-foreground"
                  )}
                >
                  Modalidad Dobles · 2 jugadores por equipo.
                </span>
              </div>

              <span
                aria-hidden="true"
                className={cn(
                  "absolute right-3 top-3 flex size-5 items-center justify-center rounded-full transition-all",
                  !isTenisSingle
                    ? "bg-white text-emerald-600 shadow-xs"
                    : "border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                )}
              >
                {!isTenisSingle ? <Check className="size-3 stroke-[3]" /> : null}
              </span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
