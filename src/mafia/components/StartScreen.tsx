import { Settings } from "lucide-react";
import { BUILD_LABEL } from "../buildInfo";


const ROLES = [
  ["마피아", "2"],
  ["경찰", "1"],
  ["의사", "1"],
  ["군인", "1"],
  ["시민", "3"],
] as const;

interface Props {
  onStart: () => void;
  onSettings: () => void;
  aiLabel: string;
}

export function StartScreen({ onStart, onSettings, aiLabel }: Props) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-black text-foreground">
      <picture className="pointer-events-none absolute inset-0" aria-hidden>
        <source media="(min-aspect-ratio: 4/5)" srcSet={`${import.meta.env.BASE_URL}scenes/key-wide.webp`} />
        <img src={`${import.meta.env.BASE_URL}scenes/key-tall.webp`} alt="" className="h-full w-full animate-[drift_40s_ease-in-out_infinite_alternate] object-cover" />
      </picture>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/40 via-black/10 to-black/90" />
      <div className="relative mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-between gap-6 px-5 py-8 sm:py-12">
        {/* 타이틀 */}
        <header className="w-full text-center animate-in fade-in slide-in-from-top-2 duration-700">
          <h1 className="display mt-4 text-[22vw] leading-none text-foreground drop-shadow-[0_0_40px_hsl(var(--primary)/0.35)] sm:text-[8.5rem]">마피아</h1>
          <div className="mx-auto mt-3 flex w-64 items-center gap-3">
            <span className="h-px flex-1 bg-gradient-to-r from-transparent to-primary" />
            <span className="text-xs font-semibold tracking-[0.6em] text-primary">MAFIA</span>
            <span className="h-px flex-1 bg-gradient-to-l from-transparent to-primary" />
          </div>
          <p className="mt-4 text-sm text-foreground/80 drop-shadow-[0_1px_4px_rgba(0,0,0,.9)]">밤이 오면 누군가 사라진다. 낮에는 말로 범인을 찾아라.</p>
        </header>

        <div className="flex-1" />

        {/* 시작 */}
        <div className="flex w-full max-w-md flex-col items-center gap-3">
          <div className="flex flex-wrap justify-center gap-1.5">
            {ROLES.map(([name, n]) => (
              <span key={name} className="border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs font-medium text-foreground/80">
                {name} <span className="ml-0.5 font-bold text-primary">{n}</span>
              </span>
            ))}
          </div>

          <button
            onClick={onStart}
            className="cut mt-1 w-full bg-primary py-4 text-xl font-bold tracking-[0.3em] text-primary-foreground shadow-[0_10px_40px_-10px_hsl(var(--primary)/0.8)] transition hover:brightness-110 active:translate-y-px"
          >
            게임 시작
          </button>
          <button
            onClick={onSettings}
            className="cut-sm flex w-full items-center justify-center gap-2 border border-white/15 bg-white/[0.03] py-2.5 text-sm font-semibold tracking-[0.2em] text-foreground/85 transition hover:bg-white/[0.07]"
          >
            <Settings className="h-4 w-4" strokeWidth={1.6} />설정
          </button>
          <p className="pt-1 text-[11px] text-foreground/45">{aiLabel}</p>
          <p className="text-[11px] text-foreground/35">{BUILD_LABEL}</p>
        </div>
      </div>
    </div>
  );
}
