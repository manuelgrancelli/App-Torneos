import Link from "next/link";
import type { AccountRole, CurrentUser } from "@/lib/auth";
import { APP_NAME } from "@/lib/config";
import { TrophyLogo } from "@/components/brand/trophy-logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { MainNav } from "./main-nav";
import { UserMenu } from "./user-menu";

/** Header del área privada: marca, navegación (desktop) y menú de usuario. */
export function AppHeader({ user, role }: { user: CurrentUser; role: AccountRole }) {
  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-white/85 dark:supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4">
        <Link
          href="/torneos"
          title="Torneos"
          aria-label="Torneos"
          className="group flex items-center gap-2.5 rounded-md font-semibold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <TrophyLogo />
          <span>{APP_NAME}</span>
        </Link>
        <MainNav className="hidden md:flex" role={role} />
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <UserMenu user={user} role={role} />
        </div>
      </div>
    </header>
  );
}
