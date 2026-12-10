import { Settings } from "lucide-react";
import { BUILD_LABEL } from "../buildInfo";
import { AI_CHARS, HUMAN_CHAR } from "../data";
import type { Emotion } from "../types";
import { FaceArt } from "./FaceArt";

const CAST: { char: (typeof AI_CHARS)[number] | typeof HUMAN_CHAR; emotion: Emotion }[] = [
  { char: AI_CHARS[6], emotion: "smug" },
  { char: AI_CHARS[0], emotion: "suspicious" },
  { char: AI_CHARS[3], emotion: "happy" },
  { char: AI_CHARS[2], emotion: "scared" },
  { char: AI_CHARS[1], emotion: "neutral" },
  { char: AI_CHARS[5], emotion: "surprised" },
  { char: AI_CHARS[4], emotion: "suspicious" },
  { char: HUMAN_CHAR, emotion: "neutral" },
];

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
    <div className="noir-bg relative min-h-screen overflow-hidden text-foreground">
      <div className="relative mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-between gap-6 px-5 py-8 sm:py-12">
        {/* 타이틀 */}
        <header className="w-full text-center animate-in fade-in slide-in-from-top-2 duration-700">
          <p className="eyebrow">Eight players &nbsp;·&nbsp; two are lying</p>
          <h1 className="display mt-4 text-[22vw] leading-none text-foreground drop-shadow-[0_0_40px_hsl(var(--primary)/0.35)] sm:text-[8.5rem]">마피아</h1>
          <div className="mx-auto mt-3 flex w-64 items-center gap-3">
            <span className="h-px flex-1 bg-gradient-to-r from-transparent to-primary" />
            <span className="text-xs font-semibold tracking-[0.6em] text-primary">MAFIA</span>
            <span className="h-px flex-1 bg-gradient-to-l from-transparent to-primary" />
          </div>
          <p className="mt-4 text-sm text-foreground/65">밤이 오면 누군가 사라진다. 낮에는 말로 범인을 찾아라.</p>
        </header>

        {/* 등장인물 */}
        <div className="grid w-full max-w-xl grid-cols-4 gap-1.5 sm:gap-2">
          {CAST.map(({ char, emotion }, i) => (
            <figure
              key={char.name}
              className="group relative aspect-[3/4] overflow-hidden rounded-[2px] ring-1 ring-white/10 animate-in fade-in slide-in-from-bottom-4 fill-mode-both duration-700"
              style={{ animationDelay: `${120 + i * 70}ms` }}
            >
              <FaceArt look={char.look} hue={char.color} emotion={emotion} className="h-full w-full scale-[1.15] transition duration-500 group-hover:scale-[1.22]" rough />
              <span className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/85 to-transparent" />
              <figcaption className="absolute bottom-1.5 left-2 text-xs font-bold tracking-wide sm:text-sm">
                {char.name === "나" ? <span className="text-accent">YOU</span> : char.name}
              </figcaption>
            </figure>
          ))}
        </div>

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
