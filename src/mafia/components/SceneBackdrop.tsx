import { cn } from "@/lib/utils";

export type Scene = "day" | "night" | "vote" | "trial";
const SCENES: Scene[] = ["day", "night", "vote", "trial"];
const base = `${import.meta.env.BASE_URL}scenes/`;

/** 단계별 배경 그림 (세로 화면은 세로 그림, 가로·정사각에 가까운 화면은 가로 그림). 바뀔 때 천천히 겹쳐 전환 */
export function SceneBackdrop({ scene }: { scene: Scene }) {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden>
      {SCENES.map((s) => (
        <picture key={s} className={cn("absolute inset-0 transition-opacity duration-[1400ms] ease-out", s === scene ? "opacity-100" : "opacity-0")}>
          <source media="(min-aspect-ratio: 4/5)" srcSet={`${base}bg-${s}-wide.webp`} />
          <img src={`${base}bg-${s}-tall.webp`} alt="" className={cn("h-full w-full object-cover", s === scene && "animate-[drift_40s_ease-in-out_infinite_alternate]")} />
        </picture>
      ))}
      {/* 글자가 잘 읽히도록 위아래를 어둡게 */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/25 to-black/75" />
      <div className="absolute inset-0 shadow-[inset_0_0_160px_40px_rgba(0,0,0,.75)]" />
    </div>
  );
}
