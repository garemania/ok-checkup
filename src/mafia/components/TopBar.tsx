import { DAY_LINES } from "../data";
import { dayLines } from "../useMafiaGame";
import { Moon, ScrollText, Settings, Sun, Vote, Skull, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ROLE_LABEL } from "../types";
import { RoleIcon } from "./RoleIcon";
import type { GameState } from "../types";
import { HUMAN_ID } from "../data";

const PHASE = {
  intro: { icon: Moon, label: "준비" },
  night: { icon: Moon, label: "밤" },
  day: { icon: Sun, label: "낮 · 토론" },
  vote: { icon: Vote, label: "투표" },
  trial: { icon: Vote, label: "재판" },
  gameover: { icon: Skull, label: "게임 종료" },
} as const;

export function TopBar({ state, onSettings, onInfo, onLog }: { state: GameState; onSettings: () => void; onInfo: () => void; onLog: () => void }) {
  const ph = PHASE[state.phase];
  const Icon = ph.icon;
  const me = state.players[HUMAN_ID];
  const aliveCount = state.players.filter((p) => p.alive).length;
  const night = state.phase === "night";
  return (
    <header className="panel flex items-center justify-between gap-2 px-3 py-2 sm:px-4 sm:py-2.5">
      <span className={`absolute inset-x-0 top-0 h-px ${night ? "bg-gradient-to-r from-transparent via-indigo-400/70 to-transparent" : "bg-gradient-to-r from-transparent via-primary/80 to-transparent"}`} />
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <Icon className={`h-5 w-5 shrink-0 sm:h-6 sm:w-6 ${night ? "text-indigo-300" : "text-accent"}`} strokeWidth={1.6} />
        <div className="min-w-0">
          <div className="display truncate text-lg leading-tight sm:text-xl">{state.day}일차 {ph.label}</div>
          <div className="truncate text-[11px] text-muted-foreground sm:text-xs">
            <span className="sm:hidden">생존 {aliveCount}/8{state.phase === "day" ? ` · 대화 ${dayLines(state)}/${DAY_LINES}` : ""}</span>
            <span className="hidden sm:inline">생존 {aliveCount}/8 · 마피아 2명{state.phase === "day" ? ` · 오늘 대화 ${dayLines(state)}/${DAY_LINES}` : ""}</span>
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
        <button onClick={onInfo} className="cut-sm flex shrink-0 items-center gap-1 whitespace-nowrap border border-primary/40 bg-primary/15 px-2.5 py-1 text-xs text-foreground hover:bg-primary/25 sm:px-3 sm:text-sm">
          <RoleIcon role={me.role} />
          <span className="font-medium">{ROLE_LABEL[me.role]}</span>
          <Info className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />
        </button>
        <Button variant="ghost" size="icon" className="h-8 w-8 sm:h-10 sm:w-10" onClick={onLog} aria-label="대화 기록"><ScrollText className="h-4 w-4 sm:h-5 sm:w-5" /></Button>
        <Button variant="ghost" size="icon" className="h-8 w-8 sm:h-10 sm:w-10" onClick={onSettings} aria-label="설정"><Settings className="h-4 w-4 sm:h-5 sm:w-5" /></Button>
      </div>
    </header>
  );
}
