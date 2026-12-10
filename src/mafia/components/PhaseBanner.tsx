import { useEffect, useState } from "react";
import type { Phase } from "../types";

const COPY: Partial<Record<Phase, (day: number) => [string, string]>> = {
  night: (d) => [`${d}일차 밤`, "마을에 어둠이 내립니다"],
  day: (d) => [`${d}일차 낮`, "토론을 시작합니다"],
  vote: () => ["투표", "가장 의심되는 사람을 고르세요"],
  trial: () => ["최후의 변론", "그의 운명이 결정됩니다"],
};

/** 단계가 바뀔 때 잠깐 화면 가운데에 나오는 만화 컷 같은 전환 연출 */
export function PhaseBanner({ phase, day }: { phase: Phase; day: number }) {
  const [copy, setCopy] = useState<[string, string] | null>(null);
  useEffect(() => {
    const make = COPY[phase];
    if (!make) return;
    setCopy(make(day));
    const t = setTimeout(() => setCopy(null), 1600);
    return () => clearTimeout(t);
  }, [phase, day]);
  if (!copy) return null;
  const night = phase === "night";
  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-black/85 backdrop-blur-md animate-[banner_1.6s_ease-in-out_forwards]" aria-live="polite">
      <div className="w-full text-center">
        <div className={`mx-auto h-px w-2/3 bg-gradient-to-r from-transparent ${night ? "via-indigo-400" : "via-primary"} to-transparent`} />
        <p className="eyebrow mt-5">{night ? "Night falls" : phase === "day" ? "Morning" : phase === "vote" ? "Vote" : "Trial"}</p>
        <p className="display mt-2 text-5xl text-foreground drop-shadow-[0_0_24px_hsl(var(--accent)/0.35)] sm:text-7xl">{copy[0]}</p>
        <p className="mt-3 text-sm tracking-[0.3em] text-foreground/70">{copy[1]}</p>
        <div className={`mx-auto mt-5 h-px w-2/3 bg-gradient-to-r from-transparent ${night ? "via-indigo-400" : "via-primary"} to-transparent`} />
      </div>
    </div>
  );
}
