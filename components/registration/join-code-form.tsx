"use client";

import { ArrowRight, Sparkles, Ticket } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeInviteCode } from "@/lib/validation/registration";

/** Portal para unirse a un torneo mediante código de invitación */
export function JoinCodeForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const normalized = normalizeInviteCode(code);
    if (normalized.length !== 10) {
      setError("El código tiene 10 letras y números (por ejemplo ABCDE-FGHIJ).");
      return;
    }
    router.push(`/unirse/${normalized}`);
  }

  return (
    <div className="@container relative overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 py-2.5 px-3.5 sm:py-3 sm:px-4 shadow-xs transition-colors hover:border-amber-500/40 dark:hover:border-amber-500/40">
      <div className="flex flex-col gap-2.5 @2xl:flex-row @2xl:items-center @2xl:justify-between">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/20 dark:border-amber-500/30">
            <Ticket className="size-4" aria-hidden="true" />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-sm text-foreground">
              Inscripción con código
            </span>
            <Sparkles className="size-3 text-amber-500 dark:text-amber-400" aria-hidden="true" />
          </div>
        </div>

        <form onSubmit={onSubmit} noValidate className="flex items-center gap-2 w-full @2xl:w-auto">
          <label htmlFor="join-code" className="sr-only">
            Código de inscripción
          </label>
          <Input
            id="join-code"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError(null);
            }}
            placeholder="ABCDE-FGHIJ"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck="false"
            className="flex-1 min-w-0 @2xl:w-56 @2xl:flex-none h-9 text-center sm:text-left font-mono font-semibold tracking-widest text-base sm:text-xs uppercase bg-zinc-50 dark:bg-zinc-950/60 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-200 dark:border-zinc-700 focus:bg-white dark:focus:bg-zinc-900 focus:border-zinc-400 dark:focus:border-zinc-500 focus-visible:ring-zinc-400/20 transition-colors"
            aria-invalid={Boolean(error)}
          />
          <Button
            type="submit"
            className="h-9 group px-3.5 text-xs font-semibold bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 shadow-xs transition-all active:scale-[0.98] shrink-0"
          >
            <span>Inscribirme</span>
            <ArrowRight className="size-3.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
          </Button>
        </form>
      </div>
      {error ? (
        <p className="mt-2 text-xs font-medium text-destructive">{error}</p>
      ) : null}
    </div>
  );
}

