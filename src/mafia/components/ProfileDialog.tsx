import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { AI_CHARS } from "../data";
import { ROLE_LABEL } from "../types";
import { FaceArt } from "./FaceArt";
import { RoleIcon } from "./RoleIcon";
import type { Emotion, Player, Role } from "../types";

interface Props {
  player: Player | null;
  emotion: Emotion | "dead";
  knownRole: Role | null; // 내가 확실히 아는 직업 (마피아 동료, 공개됨, 게임 종료)
  mark: "mafia" | "clean" | null; // 내 조사 결과
  guess: Role | null; // 내 추정 메모
  action: { label: string; onClick: () => void; active?: boolean } | null;
  onOpenChange: (o: boolean) => void;
}

/** 얼굴을 누르면 뜨는 캐릭터 프로필: 나이·직업·성격, 그리고 지금 할 수 있는 행동 */
export function ProfileDialog({ player: p, emotion, knownRole, mark, guess, action, onOpenChange }: Props) {
  const prof = p ? AI_CHARS.find((c) => c.name === p.name)?.profile : undefined;
  return (
    <Dialog open={!!p} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-sm gap-0 overflow-y-auto p-0">
        {p && (
          <>
            <div className="relative">
              <FaceArt look={p.look} hue={p.color} emotion={emotion} className="aspect-square w-full" />
              <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-background via-background/60 to-transparent" />
              <div className="absolute bottom-3 left-4 right-4">
                <DialogHeader className="space-y-1 text-left">
                  <DialogTitle className="display text-3xl">{p.name}</DialogTitle>
                  <DialogDescription className="text-sm text-foreground/80">
                    {prof ? `${prof.age}세 · ${prof.job}` : ""}
                    {!p.alive && <span className="ml-2 font-semibold text-primary">사망</span>}
                  </DialogDescription>
                </DialogHeader>
              </div>
            </div>
            <div className="space-y-3 px-4 pb-4 pt-2 text-sm">
              {prof && <p className="leading-relaxed text-foreground/90">{prof.bio}</p>}
              <div className="flex flex-wrap gap-1.5 text-xs">
                {knownRole && (
                  <span className={cn("inline-flex items-center gap-1 rounded-[3px] border px-2 py-1", knownRole === "mafia" ? "border-primary/60 text-primary" : "border-border")}>
                    <RoleIcon role={knownRole} className="h-3 w-3" />{ROLE_LABEL[knownRole]}
                  </span>
                )}
                {!knownRole && mark && (
                  <span className={cn("rounded-[3px] px-2 py-1 font-semibold", mark === "mafia" ? "bg-destructive text-destructive-foreground" : "bg-success text-background")}>
                    조사 결과: {mark === "mafia" ? "마피아" : "마피아 아님"}
                  </span>
                )}
                {!knownRole && guess && (
                  <span className="inline-flex items-center gap-1 rounded-[3px] border border-dashed border-border px-2 py-1 text-muted-foreground">
                    내 추정: <RoleIcon role={guess} className="h-3 w-3" />{ROLE_LABEL[guess]}
                  </span>
                )}
              </div>
              {action && (
                <Button
                  variant={action.active ? "outline" : "default"}
                  className={cn("w-full rounded-[3px] font-bold", !action.active && "cut")}
                  onClick={action.onClick}
                >
                  {action.label}
                </Button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
