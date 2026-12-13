import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Face } from "@/mafia/components/Face";
import { FaceArt } from "@/mafia/components/FaceArt";
import { TopBar } from "@/mafia/components/TopBar";
import { SceneBackdrop } from "@/mafia/components/SceneBackdrop";
import { SpeakerStage } from "@/mafia/components/SpeakerStage";
import { StartScreen } from "@/mafia/components/StartScreen";
import { PhaseBanner } from "@/mafia/components/PhaseBanner";
import { LogSheet } from "@/mafia/components/LogSheet";
import { ChatLog } from "@/mafia/components/ChatLog";
import { ActionPanel } from "@/mafia/components/ActionPanel";
import { SettingsDialog } from "@/mafia/components/SettingsDialog";
import { InfoDialog } from "@/mafia/components/InfoDialog";
import { ProfileDialog } from "@/mafia/components/ProfileDialog";
import { useMafiaGame } from "@/mafia/useMafiaGame";
import { HUMAN_ID } from "@/mafia/data";
import { emotionOf, mafiaPartners, tallyVotes } from "@/mafia/engine";
import { killAdvice } from "@/mafia/context";
import { ROLE_LABEL } from "@/mafia/types";
import { RoleIcon } from "@/mafia/components/RoleIcon";

const Mafia = () => {
  const g = useMafiaGame((m) => toast.error(m, { duration: 15000 }));
  const { state } = g;
  const [talkTo, setTalkTo] = useState<number | null>(null); // 얼굴을 눌러 지칭해서 말할 대상
  const [target, setTarget] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [profileId, setProfileId] = useState<number | null>(null); // 프로필을 띄운 캐릭터

  // 게임 시작 직후 직업 안내
  const day = state?.day;
  const phase = state?.phase;
  useEffect(() => { setTarget(null); setTalkTo(null); }, [day, phase]);

  // 나만 아는 밤 결과를 아침에 개인 알림으로 (다른 사람에게는 보이지 않음)
  const lastNotified = useRef<string>("");
  useEffect(() => {
    if (!state) { lastNotified.current = ""; return; } // 새 게임이면 다시 알림
    if (state.phase !== "day") return;
    const key = `${state.day}`;
    if (lastNotified.current === key) return;
    lastNotified.current = key;
    const me = state.players[HUMAN_ID];
    const inv = (state.policeLog[HUMAN_ID] ?? []).find((r) => r.day === state.day);
    if (inv) toast(`조사 결과(나만 앎): ${state.players[inv.target].name}님은 ${inv.isMafia ? "마피아입니다" : "마피아가 아닙니다"}.`, { duration: 8000 });
    if (me.role === "soldier" && me.alive && !me.shield && state.mafiaLog.some((k) => k.day === state.day && k.target === HUMAN_ID))
      toast("어젯밤 마피아가 당신을 노렸지만 버텨냈습니다(나만 앎). 방어 능력은 이제 없습니다.", { duration: 8000 });
    const prot = (state.doctorLog[HUMAN_ID] ?? []).find((r) => r.day === state.day);
    if (prot) toast(`보호 결과(나만 앎): ${state.players[prot.target].name}님을 지킨 밤, ${prot.quiet ? "아무도 죽지 않았습니다(막았을 수도, 군인이 버텼을 수도)" : "다른 사람이 죽었습니다"}.`, { duration: 8000 });
  }, [state?.day, state?.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  // 내가 마피아일 때, 살아 있는 AI 동료가 오늘 밤 노릴 사람을 제안한다 (밤마다 한 번 정함)
  const partnerAdvice = useMemo(() => {
    if (!state || state.phase !== "night" || state.day === 1) return null;
    const meP = state.players[HUMAN_ID];
    if (meP.role !== "mafia" || !meP.alive) return null;
    const partner = mafiaPartners(state, HUMAN_ID).find((p) => p.alive && !p.isHuman);
    const a = partner ? killAdvice(state) : null;
    return partner && a ? { partner: partner.name, target: a.target, text: `동료 ${partner.name}의 의견: 오늘 밤은 ${state.players[a.target].name}. ${a.reason}.` } : null;
  }, [state?.day, state?.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (state && state.log.length === 1) setInfoOpen(true); }, [state?.log.length === 1]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state) {
    const aiLabel = g.settings.mode === "api"
      ? `AI: ${g.settings.provider === "gemini" ? `Gemini (${g.settings.geminiModel})` : `Claude (${g.settings.model})`}`
      : "AI: 오프라인 (설정에서 API 연결 가능)";
    return (
      <>
        <StartScreen onStart={g.startGame} onSettings={() => setSettingsOpen(true)} aiLabel={aiLabel} />
        <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={g.settings} onSave={g.setSettings} errors={g.errors} onClearErrors={g.clearErrors} />
      </>
    );
  }

  const me = state.players[HUMAN_ID];
  const myPolice = state.policeLog[HUMAN_ID] ?? [];
  const counts = state.phase === "vote" || state.phase === "day" ? tallyVotes(state, state.votes).counts : {};
  const night = state.phase === "night";
  // 밤에는 능력 대상, 투표 때는 투표 대상으로 얼굴을 눌러 고른다
  const nightPick = state.phase === "night" && me.alive && (me.role === "police" || (state.day > 1 && (me.role === "mafia" || me.role === "doctor")));
  const canPick = nightPick || (state.phase === "vote" && me.alive && !g.busy);
  const talkTarget = talkTo !== null && state.players[talkTo].alive ? talkTo : null;

  // 얼굴을 누르면 그 캐릭터의 프로필이 뜨고, 거기서 지금 할 수 있는 행동(말 걸기·대상 고르기)을 한다
  const onFace = (id: number) => {
    if (id === HUMAN_ID) { setInfoOpen(true); return; }
    setProfileId(id);
  };
  const knownRoleOf = (id: number) => {
    const p = state.players[id];
    return p.isHuman || state.phase === "gameover" || p.revealed || (me.role === "mafia" && p.role === "mafia") ? p.role : null;
  };
  const profileAction = (id: number): { label: string; onClick: () => void; active?: boolean } | null => {
    const p = state.players[id];
    if (!p.alive) return null;
    const close = () => setProfileId(null);
    if (canPick) {
      if (state.phase === "night" && me.role === "mafia" && p.role === "mafia") return null;
      const what = state.phase === "vote" ? "투표" : me.role === "police" ? "조사" : me.role === "doctor" ? "보호" : "제거";
      const on = target === id;
      return { label: on ? `${what} 대상 선택 취소` : `${what} 대상으로 선택`, active: on, onClick: () => { setTarget(on ? null : id); close(); } };
    }
    if (state.phase === "day" && me.alive) {
      const on = talkTarget === id;
      return { label: on ? "말 걸기 취소" : `${p.name}에게 말 걸기`, active: on, onClick: () => { setTalkTo(on ? null : id); close(); } };
    }
    return null;
  };
  const profileInv = profileId !== null ? myPolice.find((r) => r.target === profileId) : undefined;

  return (
    <div className="min-h-screen bg-black">
      <SceneBackdrop scene={night ? "night" : state.phase === "vote" ? "vote" : state.phase === "trial" ? "trial" : "day"} />
      <div className="relative z-10 mx-auto flex h-dvh max-w-3xl flex-col gap-2 p-2 sm:gap-3 sm:p-4 md:max-w-6xl">
        <TopBar state={state} onSettings={() => setSettingsOpen(true)} onInfo={() => setInfoOpen(true)} onLog={() => setLogOpen(true)} />

        {/* 폰: 위아래 한 줄. 펼친 폴더블·태블릿(md 이상): 왼쪽 얼굴+대사, 오른쪽 대화 기록+행동 */}
        <div className="flex min-h-0 flex-1 flex-col gap-2 sm:gap-3 md:grid md:grid-cols-[minmax(0,1.1fr)_minmax(320px,1fr)]">
          <div className="flex min-h-0 flex-1 flex-col gap-2 sm:gap-3">
          <section className="panel grid shrink-0 grid-cols-8 gap-0.5 p-1 sm:grid-cols-4 sm:gap-2 sm:p-2 md:gap-2.5 md:p-3">
            {state.players.map((p) => {
              const known = knownRoleOf(p.id) !== null;
              const inv = myPolice.find((r) => r.target === p.id);
              return (
                <Face
                  key={p.id}
                  player={p}
                  emotion={emotionOf(state, p.id)}
                  isMe={p.isHuman}
                  speaking={g.speaking === p.id}
                  showRole={known}
                  mark={inv ? (inv.isMafia ? "mafia" : "clean") : null}
                  voteCount={state.phase === "vote" && Object.keys(state.votes).length ? counts[p.id] : undefined}
                  selected={target === p.id || talkTarget === p.id}
                  guess={g.guesses[p.id] ?? null}
                  onGuess={p.isHuman ? undefined : () => g.cycleGuess(p.id)}
                  onClick={() => onFace(p.id)}
                />
              );
            })}
          </section>

          <SpeakerStage state={state} speaking={g.speaking} waiting={g.waiting} autoAdvance={g.settings.autoAdvance} onToggleAuto={g.toggleAutoAdvance} onNext={g.advance} />
          </div>

          <div className="flex shrink-0 flex-col gap-2 sm:gap-3 md:min-h-0">
            <section className="panel hidden min-h-0 flex-1 flex-col overflow-hidden md:flex">
              <div className="flex items-baseline gap-2 border-b border-white/[0.06] px-4 py-2.5"><span className="text-sm font-semibold">대화 기록</span></div>
              <div className="min-h-0 flex-1">
                <ChatLog state={state} speaking={g.speaking} />
              </div>
            </section>
          <footer className="panel shrink-0">
            {target !== null && (state.phase === "night" || state.phase === "vote") && (
              <div className="border-b border-border px-4 py-1.5 text-xs text-muted-foreground">선택됨: {state.players[target].name}</div>
            )}
            <ActionPanel
              state={state}
              busy={g.busy}
              waiting={g.waiting}
              myTurn={g.myTurn}
              awaitingHuman={g.awaitingHuman}
              guesses={g.guesses}
              target={target}
              talkTo={talkTarget}
              partnerAdvice={partnerAdvice}
              setTalkTo={setTalkTo}
              setTarget={setTarget}
              onNight={g.runNight}
              onSend={g.sendPublic}
              onAction={g.doAction}
              onDefense={g.submitDefense}
              onVerdict={g.submitVerdict}
              onVote={g.runVote}
              onRestart={g.quit}
            />
          </footer>
          </div>
        </div>
      </div>

      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={g.settings} onSave={g.setSettings} errors={g.errors} onClearErrors={g.clearErrors} />
      <PhaseBanner phase={state.phase} day={state.day} />
      <LogSheet state={state} open={logOpen} onOpenChange={setLogOpen} />
      <InfoDialog state={state} open={infoOpen} onOpenChange={setInfoOpen} />
      <ProfileDialog
        player={profileId !== null && state.phase !== "gameover" ? state.players[profileId] : null}
        emotion={profileId !== null ? emotionOf(state, profileId) : "neutral"}
        knownRole={profileId !== null ? knownRoleOf(profileId) : null}
        mark={profileInv ? (profileInv.isMafia ? "mafia" : "clean") : null}
        guess={profileId !== null ? g.guesses[profileId] ?? null : null}
        action={profileId !== null ? profileAction(profileId) : null}
        onOpenChange={(o) => { if (!o) setProfileId(null); }}
      />

      <Dialog open={state.phase === "gameover"}>
        <DialogContent className="max-w-sm overflow-hidden p-0">
          <img src={`${import.meta.env.BASE_URL}scenes/end-${state.winner === "citizen" ? "citizen" : "mafia"}.webp`} alt="" className="aspect-video w-full object-cover" />
          <div className="space-y-4 px-6 pb-6">
          <DialogHeader>
            <DialogTitle className="display text-3xl">{state.winner === "citizen" ? "시민 승리" : "마피아 승리"}</DialogTitle>
            <DialogDescription>
              {(state.winner === "citizen") === (me.role !== "mafia") ? "당신의 팀이 이겼습니다." : "당신의 팀이 패배했습니다."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-4 gap-2">
            {state.players.map((p) => (
              <div key={p.id} className="text-center">
                <div className={`relative aspect-square overflow-hidden rounded-[2px] ring-1 ${p.role === "mafia" ? "ring-primary" : "ring-white/15"}`}>
                  <FaceArt look={p.look} hue={p.color} emotion={p.alive ? (state.winner === (p.role === "mafia" ? "mafia" : "citizen") ? "smug" : "sad") : "dead"} className="h-full w-full" />
                </div>
                <p className="mt-1 truncate text-xs font-semibold">{p.name}{p.isHuman ? " (나)" : ""}</p>
                <p className={`inline-flex items-center gap-0.5 text-[11px] ${p.role === "mafia" ? "text-primary" : "text-muted-foreground"}`}><RoleIcon role={p.role} className="h-3 w-3" />{ROLE_LABEL[p.role]}</p>
              </div>
            ))}
          </div>
          <Button className="cut w-full rounded-none font-bold" onClick={g.quit}>처음으로</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Mafia;
