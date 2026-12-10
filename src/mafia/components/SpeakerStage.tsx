import { ChevronsRight, Moon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { addresseeOf } from "../context";
import { EMOTION_LABEL } from "../emotion";
import type { GameState } from "../types";
import { FaceArt } from "./FaceArt";

interface Props {
  state: GameState;
  speaking: number | null; // 대사를 생각 중인 캐릭터
  waiting: boolean; // 사용자가 "다음"을 누르길 기다리는 중
  watching?: boolean; // 지켜보기 중
  autoAdvance?: boolean; // 자동 넘기기 켜짐
  onToggleAuto?: () => void;
  onNext: () => void;
}

/** 현재 대사를 한 컷으로 보여주는 무대. 누르면 다음 대사로 넘어간다. */
export function SpeakerStage({ state, speaking, waiting, watching, autoAdvance, onToggleAuto, onNext }: Props) {
  const last = state.log[state.log.length - 1];
  const thinking = speaking !== null ? state.players[speaking] : null;

  let body: React.ReactNode = null;
  if (last) {
    if (last.from === "system") {
      body = (
        <div key={last.id} className="flex h-full items-center justify-center p-3 animate-in fade-in duration-300 sm:p-5">
          <div className="relative max-h-full w-full overflow-y-auto border-y border-accent/30 bg-gradient-to-r from-transparent via-[hsl(228_30%_14%/0.9)] to-transparent px-5 py-4 text-center">
            <p className="whitespace-pre-line text-[15px] font-semibold leading-relaxed text-foreground sm:text-base md:text-lg">{last.text}</p>
          </div>
        </div>
      );
    } else {
      const p = state.players[last.from];
      const emotion = last.emotion ?? "neutral";
      const to = addresseeOf(state, last);
      const toName = to !== null ? state.players[to].name : null;
      const loud = emotion === "angry" || emotion === "surprised" || emotion === "scared";
      const q = last.replyTo !== undefined ? state.log.find((m) => m.id === last.replyTo) : undefined;
      body = (
        <div key={last.id} className="flex h-full flex-col items-center gap-3 p-2.5 animate-in fade-in slide-in-from-bottom-2 duration-300 sm:gap-4 sm:p-4">
          <div className={cn("relative h-[min(15rem,24dvh)] w-[min(15rem,24dvh)] shrink-0 overflow-hidden rounded-[2px] ring-1 ring-white/15 shadow-[0_12px_30px_-10px_rgba(0,0,0,.8)]", loud && "animate-[shake_0.35s_ease-in-out]")}>
            <FaceArt look={p.look} hue={p.color} emotion={emotion} className="h-full w-full" rough />
            <span className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/60 to-transparent" />
          </div>
          <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
            <div className="flex items-end gap-2">
              <span className="cut-sm bg-primary px-3 py-1 text-sm font-bold text-primary-foreground md:text-base">{p.name}{last.auto ? " (자동)" : ""}</span>
              <span className="pb-0.5 text-[11px] text-muted-foreground">{EMOTION_LABEL[emotion]}{toName && !q ? ` · ${toName}에게` : ""}</span>
            </div>
            <div className={cn("relative min-h-0 overflow-y-auto border border-white/10 bg-[hsl(228_30%_11%/0.92)] px-3.5 py-3 shadow-[inset_0_1px_0_hsl(0_0%_100%/0.05)] md:px-5 md:py-4", loud && "border-primary/50")}>
              {q && q.from !== "system" && (
                <div className="mb-2 line-clamp-2 border-l-2 border-accent/60 pl-2 text-[11px] text-muted-foreground md:text-xs">
                  <b className="text-foreground/80">{state.players[q.from].name}</b> {q.text}
                </div>
              )}
              <p className={cn("text-[15px] font-medium leading-relaxed text-foreground sm:text-base md:text-lg", loud && "font-bold")}>{last.text}</p>
            </div>
          </div>
        </div>
      );
    }
  }

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[3px] border border-white/[0.07] bg-black/20"
      onClick={waiting ? onNext : undefined}
      role={waiting ? "button" : undefined}
      aria-label={waiting ? "다음 대사" : undefined}
    >
      <div className="min-h-0 flex-1">{body}</div>
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-t border-white/[0.06] px-2.5 sm:h-12 sm:px-3">
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {thinking ? (
            <>
              <FaceArt look={thinking.look} hue={thinking.color} emotion="neutral" className="h-6 w-6 rounded" />
              <span className="truncate">{thinking.name}님이 말하는 중<span className="animate-pulse">...</span></span>
            </>
          ) : watching ? (
            <span className="truncate">AI끼리 대화하는 중</span>
          ) : state.phase === "night" ? (
            <><Moon className="h-4 w-4" />밤입니다</>
          ) : (
            <span className="truncate md:hidden">대화 기록은 위쪽 두루마리 버튼</span>
          )}
        </span>
        {onToggleAuto && (state.phase === "day" || state.phase === "vote" || state.phase === "trial") && (
          <button
            onClick={(e) => { e.stopPropagation(); onToggleAuto(); }}
            className={cn("shrink-0 rounded-[2px] border px-2.5 py-1 text-[11px] font-semibold", autoAdvance ? "border-accent/60 bg-accent/10 text-accent" : "border-border text-muted-foreground")}
            aria-pressed={!!autoAdvance}
          >
            자동 넘기기 {autoAdvance ? "켬" : "끔"}
          </button>
        )}
        {waiting && (
          <Button
            size="sm"
            className="cut-sm gap-1 rounded-none px-4 font-bold"
            onClick={(e) => { e.stopPropagation(); onNext(); }}
          >
            다음 <ChevronsRight className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
