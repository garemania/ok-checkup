import { useCallback, useEffect, useRef, useState } from "react";
import { makeAI, speakLastWords } from "./ai";
import { nextTurn, openerTurn } from "./director";
import { AUTO_ADVANCE_MS, DAY_LINES, HUMAN_ID, playerName, MAX_ACTIONS_PER_DAY, MAX_AUTO_SPEAK_PER_DAY } from "./data";
import { detectClaims, interpretByRules, noDeathOnNight, normalizeHuman, sanitizeMeaning } from "./context";
import { addMsg, alive, aliveAI, createGame, finishIfWon, kill, mafiaPartners, me, hasBatchim, nameOf, resolveNight, tallyVerdict, tallyVotes, wasPhrase } from "./engine";
import { GUESS_ORDER, ROLE_LABEL } from "./types";
import type { Emotion, GameState, Meaning, Player, Role, Settings } from "./types";

const SETTINGS_KEY = "mafia-settings";
export const DEFAULT_SETTINGS: Settings = {
  mode: "mock",
  provider: "anthropic",
  geminiKey: "",
  geminiModel: "gemini-2.5-flash",
  apiKey: "",
  baseUrl: "https://api.anthropic.com",
  model: "claude-haiku-5-5",
  nickname: "",
  autoSpeak: true,
  autoAdvance: false,
};

export function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export type DayAction =
  | { kind: "suspect" | "trust" | "ask"; target: number }
  | { kind: "report"; target: number; result: "clean" | "mafia" }
  | { kind: "claim"; role: Role };

/** 오늘 낮에 나온 대사 수 (내 말 포함, 진행 안내 제외) */
export const dayLines = (s: GameState) => s.log.filter((m) => m.from !== "system" && m.day === s.day && m.phase === "day").length;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function useMafiaGame(onError: (msg: string) => void) {
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [state, setState] = useState<GameState | null>(null);
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [errors, setErrors] = useState<string[]>([]); // 최근 API 오류 (설정 화면에서 확인/복사)
  // 내 직업 추정 메모 (AI에게 전달되지 않음, 새 게임마다 초기화)
  const [guesses, setGuesses] = useState<Record<number, Role | null>>({});
  const cycleGuess = (id: number) =>
    setGuesses((g) => {
      const i = GUESS_ORDER.indexOf(g[id] ?? null);
      return { ...g, [id]: GUESS_ORDER[(i + 1) % GUESS_ORDER.length] };
    });
  const ref = useRef<GameState | null>(null);
  const runId = useRef(0);
  // 대사를 한 줄씩 보여주고 사용자가 "다음"을 눌러야 넘어가게 하는 장치
  const [waiting, setWaiting] = useState(false);
  const nextResolver = useRef<(() => void) | null>(null);
  const waitNext = () =>
    new Promise<void>((resolve) => {
      nextResolver.current = resolve;
      setWaiting(true);
    });
  /** "다음"을 누르거나 ms가 지나면 넘어간다 (지켜보기용) */
  const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waitNextOrTimeout = (ms: number) =>
    new Promise<void>((resolve) => {
      const done = () => {
        if (autoTimer.current) clearTimeout(autoTimer.current);
        autoTimer.current = null;
        if (nextResolver.current === done) nextResolver.current = null;
        setWaiting(false);
        resolve();
      };
      autoTimer.current = setTimeout(done, ms);
      nextResolver.current = done;
      setWaiting(true);
    });
  // 누가 나에게 말을 걸어 내 답을 기다리는 중 (입력하거나 "다음"으로 넘긴다)
  const [myTurn, setMyTurn] = useState(false);
  // 재판 중 사용자의 변론/찬반 입력을 기다리는 장치
  const [awaitingHuman, setAwaitingHuman] = useState(false);
  const humanResolver = useRef<((v: unknown) => void) | null>(null);
  const waitHuman = <T,>() =>
    new Promise<T>((resolve) => {
      humanResolver.current = resolve as (v: unknown) => void;
      setAwaitingHuman(true);
    });
  const resolveHuman = (v: unknown) => {
    const r = humanResolver.current;
    humanResolver.current = null;
    setAwaitingHuman(false);
    r?.(v);
  };
  // AI들이 대화하는 도중(다음 대기 중) 사용자가 끼어들어 한 말
  const interruptRef = useRef<{ text: string; to: number | null } | { action: DayAction } | null>(null);
  const advance = useCallback(() => {
    const r = nextResolver.current;
    nextResolver.current = null;
    setWaiting(false);
    r?.();
  }, []);

  const commit = useCallback((fn: (s: GameState) => GameState) => {
    if (!ref.current) return;
    ref.current = fn(ref.current);
    setState(ref.current);
  }, []);

  const setSettings = (s: Settings) => {
    setSettingsState(s);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  };

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  /** 대화 대사 사이의 대기: 자동 넘기기가 켜져 있으면 몇 초 뒤 자동, 아니면 "다음"을 기다린다 */
  const waitLine = () => (settingsRef.current.autoAdvance ? waitNextOrTimeout(AUTO_ADVANCE_MS) : waitNext());

  const ai = useCallback(() => makeAI(settings, (e) => {
    setErrors((prev) => [`[${new Date().toLocaleTimeString("ko-KR")}] ${e.message}`, ...prev].slice(0, 5));
    onError(`API 호출 실패 → 오프라인 AI로 대체합니다. (${e.message})`);
  }), [settings, onError]);

  const alivePhaseGuard = (id: number) => runId.current === id;

  /* ---------------- 게임 시작 ---------------- */
  const startGame = () => {
    runId.current++;
    interruptRef.current = null;
    setMyTurn(false);
    advance();
    resolveHuman(null);
    ref.current = createGame(playerName(settings.nickname));
    setState(ref.current);
    setBusy(false);
    setSpeaking(null);
    setGuesses({});
    commit((s) => addMsg(s, "system", "1일차 밤이 되었습니다. 마을에 어둠이 내립니다. 첫 밤에는 마피아의 살해만 없고, 경찰 조사 같은 능력은 정상적으로 사용할 수 있습니다.", "night"));
  };

  const quit = () => {
    runId.current++;
    interruptRef.current = null;
    advance();
    resolveHuman(null);
    ref.current = null;
    setState(null);
    setBusy(false);
  };

  /* ---------------- 밤 ---------------- */
  const runNight = async (humanTarget?: number) => {
    const s0 = ref.current;
    if (!s0 || busy) return;
    const id = runId.current;
    setBusy(true);
    const engine = ai();
    const players = s0.players;
    const firstNight = s0.day === 1; // 첫 밤에는 습격/보호가 없고 경찰 조사만 한다

    const decide = async (role: "mafia" | "doctor" | "police", kind: "kill" | "protect" | "investigate") => {
      const actors = players.filter((p) => p.role === role && p.alive);
      if (!actors.length) return null;
      const human = actors.find((a) => a.isHuman);
      if (human && humanTarget !== undefined) return { actor: human.id, target: humanTarget };
      const a = actors.find((x) => !x.isHuman);
      if (!a) return null;
      return { actor: a.id, target: await engine.nightTarget(s0, a, kind) };
    };

    const [k, d, p] = await Promise.all([
      firstNight ? null : decide("mafia", "kill"),
      firstNight ? null : decide("doctor", "protect"),
      decide("police", "investigate"),
    ]);
    if (!alivePhaseGuard(id)) return;
    await sleep(600);

    const { state: after, result } = resolveNight(ref.current!, {
      kill: k ? k.target : null,
      protect: d ? d.target : null,
      protector: d ? d.actor : undefined,
      investigate: p ? { actor: p.actor, target: p.target } : null,
    });
    ref.current = after;
    commit((x) => ({ ...x, lastNightResult: result, phase: "day", votes: {}, accused: null, trialStage: null, actionsUsed: 0, autoUsed: 0 }));
    commit((x) => addMsg(x, "system", `${x.day}일차 낮이 밝았습니다. ${result}`, "day"));
    commit(finishIfWon);
    if (ref.current!.phase === "day") {
      // 아침 안내를 읽고 "다음"을 누르면 한 명이 토론의 첫 마디를 꺼낸다
      await waitNext();
      if (!alivePhaseGuard(id)) return;
      const opener = openerTurn(ref.current!);
      if (opener && !(await speakTurn(id, opener))) return;
      if (!(await runDay(id))) return;
    }
    setSpeaking(null);
    setBusy(false);
  };

  // 사망한 플레이어는 밤이 자동 진행
  useEffect(() => {
    if (state?.phase === "night" && !state.players[HUMAN_ID].alive && !busy) {
      const t = setTimeout(() => void runNight(), 1200);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.phase, state?.day, busy]);

  /* ---------------- 낮 토론 ---------------- */

  /** 진행자가 고른 한 사람이 한 줄 말한다. 중단되면 false */
  const speakTurn = async (id: number, turn: NonNullable<ReturnType<typeof nextTurn>>): Promise<boolean> => {
    setSpeaking(turn.player.id);
    let said = await ai().speak(ref.current!, ref.current!.players[turn.player.id], turn.hint);
    if (!alivePhaseGuard(id)) return false;
    if (turn.proxy) {
      // 내 대신 한 말이 직업이나 조사 결과를 밝히면 안전한 오프라인 문장으로 바꾼다
      const m = interpretByRules(said.text, ref.current!.players, HUMAN_ID);
      if (m.claim || m.reports) said = await makeAI({ ...settings, mode: "mock" }, () => {}).speak(ref.current!, ref.current!.players[HUMAN_ID], turn.hint);
      if (!alivePhaseGuard(id)) return false;
    }
    const mv = turn.move;
    if (mv) {
      // 한 수(경찰 공개·사칭·보호 요청)의 핵심이 빠진 대사면 준비한 대사를 쓴다
      const t = said.text;
      const ok = mv.mustMention.every((id) => t.includes(ref.current!.players[id].name))
        && (!mv.meaning?.claim || /경찰/.test(t))
        && (!/doctor|guard/.test(mv.kind) || /의사/.test(t));
      if (!ok) said = { text: mv.example, emotion: /fake|counter|reveal|report/.test(mv.kind) ? "suspicious" : "neutral" };
    }
    setSpeaking(null);
    commit((x) => {
      const next = addMsg(x, turn.player.id, said.text, undefined, said.emotion);
      const log = next.log.slice();
      log[log.length - 1] = { ...log[log.length - 1], ...(turn.proxy ? { auto: true } : {}), ...(turn.replyTo !== undefined ? { replyTo: turn.replyTo } : {}), ...(mv?.meaning ? { meaning: mv.meaning } : {}) };
      return { ...next, log, autoUsed: turn.proxy ? x.autoUsed + 1 : x.autoUsed };
    });
    return true;
  };

  /**
   * 낮 토론: "다음"을 누를 때마다 다음 사람이 한 줄 말한다. 내 말·행동도 끼어들 수 있고,
   * 오늘 대사가 DAY_LINES개(내 말 포함)가 되면 마지막 대사를 읽고 투표로 넘어간다. 중단되면 false
   */
  const runDay = async (id: number): Promise<boolean> => {
    let skipHuman = false; // 나에게 온 말을 "다음"으로 넘겼으면 다른 사람이 이어 말한다
    while (ref.current!.phase === "day" && dayLines(ref.current!) < DAY_LINES) {
      // 내 차례면 자동 넘기기 없이 기다린다
      if (skipHuman) await waitNext();
      else await waitLine();
      setMyTurn(false);
      if (!alivePhaseGuard(id)) return false;
      if (await handleInterrupt(id)) {
        if (!alivePhaseGuard(id)) return false;
        skipHuman = false;
        continue;
      }
      if (ref.current!.phase !== "day" || dayLines(ref.current!) >= DAY_LINES) break;
      const cur = ref.current!;
      const allowHuman = settings.autoSpeak && cur.autoUsed < MAX_AUTO_SPEAK_PER_DAY;
      const turn = nextTurn(cur, Math.random, { allowHuman, skipHuman });
      if (!turn) {
        // 누군가 나에게 말을 걸었다: 직접 답하거나 "다음"으로 넘긴다
        setMyTurn(true);
        skipHuman = true;
        continue;
      }
      skipHuman = false;
      if (!(await speakTurn(id, turn))) return false;
    }
    setMyTurn(false);
    if (ref.current!.phase !== "day") return true;
    await waitLine();
    if (!alivePhaseGuard(id)) return false;
    interruptRef.current = null;
    if (ref.current!.phase === "day")
      commit((x) => addMsg({ ...x, phase: "vote", votes: {} }, "system", `오늘 대화가 끝났습니다(${DAY_LINES}마디). 투표를 시작합니다. 가장 의심되는 사람을 선택하세요.`, "vote"));
    return true;
  };

  /** 대기 중 끼어든 말이 있으면 처리한다. 처리했으면 true */
  const handleInterrupt = async (id: number): Promise<boolean> => {
    const t = interruptRef.current;
    if (!t) return false;
    interruptRef.current = null;
    if ("action" in t) await performAction(id, t.action);
    else await humanSpeaks(id, t.text, t.to);
    return true;
  };


  /** 지정한 캐릭터들이 한 줄씩 말한다 (마지막 줄 전까지는 "다음"을 기다린다). 중단되면 false */
  const respond = async (id: number, items: { player: Player; hint: string; replyTo?: number }[]): Promise<boolean> => {
    const engine = ai();
    for (let i = 0; i < items.length; i++) {
      const { player, hint, replyTo } = items[i];
      if (!alivePhaseGuard(id)) return false;
      const s1 = ref.current!;
      if (s1.phase === "day" && dayLines(s1) >= DAY_LINES) break; // 오늘 대화가 다 찼다
      setSpeaking(player.id);
      const said = await engine.speak(ref.current!, ref.current!.players[player.id], hint);
      if (!alivePhaseGuard(id)) return false;
      setSpeaking(null);
      commit((x) => {
        const next = addMsg(x, player.id, said.text, undefined, said.emotion);
        if (replyTo === undefined) return next;
        const log = next.log.slice();
        log[log.length - 1] = { ...log[log.length - 1], replyTo };
        return { ...next, log };
      });
      if (i < items.length - 1) {
        await waitLine();
        if (!alivePhaseGuard(id)) return false;
        if (await handleInterrupt(id)) return alivePhaseGuard(id);
      }
    }
    return true;
  };

  /** 조사 보고에 대한 반응 목록: 조사 대상이 먼저, 다른 두 명이 이어서 */
  const reportItems = (s0: GameState, target: number, result: "clean" | "mafia") => {
    const me0 = s0.players[HUMAN_ID].name;
    const t = s0.players[target];
    const verdict = result === "mafia" ? "마피아" : "마피아 아님(시민 쪽)";
    const tag = `[조사보고:${t.id}:${result}]`;
    const items: { player: Player; hint: string }[] = [];
    if (t.alive && !t.isHuman)
      items.push({ player: t, hint: `${tag} ${me0}가 자신이 경찰이라며 당신을 조사한 결과 "${verdict}"라고 공개 보고했습니다. 당신이 조사 대상입니다. [비공개 정보]의 당신의 실제 직업과 이 보고가 맞는지 규칙에 따라 판단해 반응하세요. 대상과 결과는 이미 나왔으니 다시 묻지 마세요.` });
    aliveAI(s0).filter((p) => p.id !== t.id).sort(() => Math.random() - 0.5).slice(0, 2).forEach((p) =>
      items.push({ player: p, hint: `${tag} ${me0}가 자신이 경찰이라며 ${t.name}님을 조사한 결과 "${verdict}"라고 공개 보고했습니다. 당신은 조사 대상이 아닙니다. 보고의 신빙성을 규칙과 당신의 직업 정보에 비추어 판단해 반응하세요. 당신이 진짜 경찰이면 즉시 반박하세요. 대상과 결과는 이미 나왔으니 다시 묻지 마세요.` }),
    );
    return items;
  };

  /** 의사의 보호 보고에 대한 반응: 보호받은 사람이 먼저, 다른 두 명이 이어서 (경찰 조사로 취급하지 않는다) */
  const saveItems = (s0: GameState, target: number) => {
    const me0 = s0.players[HUMAN_ID].name;
    const t = s0.players[target];
    const confirmed = noDeathOnNight(s0, s0.day);
    const tag = `[의사보고:${t.id}:${confirmed ? "saved" : "unsaved"}]`;
    const basis = confirmed
      ? `어젯밤 아무도 죽지 않았으므로, 이 말이 사실이고 의사가 막은 것이라면 ${t.name}은(는) 마피아의 습격 대상이었고 마피아가 아니다(군인이 버텼을 가능성도 있어 확정은 아니다).`
      : `어젯밤 다른 사람이 죽었으므로 ${t.name}은(는) 그 밤의 표적이 아니었고, 보호했다는 사실만으로는 마피아가 아니라는 근거가 되지 않는다.`;
    const items: { player: Player; hint: string }[] = [];
    if (t.alive && !t.isHuman)
      items.push({ player: t, hint: `${tag} ${me0}가 자신이 의사이며 어젯밤 당신을 보호했다고 말했습니다. ${basis} 이것은 경찰 조사가 아니라 의사의 보고입니다. 당신의 실제 직업에 비추어 짧게 반응하세요.` });
    aliveAI(s0).filter((p) => p.id !== t.id).sort(() => Math.random() - 0.5).slice(0, 2).forEach((p) =>
      items.push({ player: p, hint: `${tag} ${me0}가 자신이 의사이며 어젯밤 ${t.name}님을 보호했다고 말했습니다. ${basis} 이것은 경찰 조사가 아니니 "조사를 어떻게 했냐", "경찰이냐"고 묻지 말고, 규칙에 따라 이 말이 그럴듯한지 판단해 짧게 반응하세요. 당신이 진짜 의사라면 즉시 반박하세요.` }),
    );
    return items;
  };

  const claimItems = (s0: GameState, role: Role) => {
    const me0 = s0.players[HUMAN_ID].name;
    const label = ROLE_LABEL[role];
    return aliveAI(s0).sort(() => Math.random() - 0.5).slice(0, 2).map((p) => ({ player: p, hint: `[주장:${label}] ${me0}가 자신이 ${label}${hasBatchim(label) ? "이" : ""}라고 공개적으로 주장했습니다. 게임 규칙(직업 주장은 증명이 아님, 진짜 경찰은 1명)과 당신의 실제 직업에 비추어 믿을지 의심할지 근거와 함께 반응하세요.` }));
  };

  const setMeaning = (msgId: number, meaning: Meaning) =>
    commit((x) => ({ ...x, log: x.log.map((m) => (m.id === msgId ? { ...m, meaning } : m)) }));

  /** 사람 플레이어의 발언을 기록하고, 해석한 뒤, 알맞은 캐릭터들이 반응한다 (busy 상태에서 호출) */
  const humanSpeaks = async (id: number, rawText: string, to: number | null = null): Promise<boolean> => {
    // 대상을 골라 말하면 이름을 불러 공개적으로 말을 건다 ("서연님, ...")
    const target = to !== null ? ref.current!.players[to] : null;
    const text = target && !rawText.includes(target.name) ? `${target.name}님, ${rawText.trim()}` : rawText.trim();
    commit((x) => addMsg(x, HUMAN_ID, text.trim()));
    const msgId = ref.current!.nextMsgId - 1;
    // 자유 발언을 직업 주장/조사 보고로 해석해 둔다 (API: LLM 해석, 실패 또는 오프라인: 규칙 기반)
    const llmRaw = await ai().interpret(ref.current!, text.trim());
    const llmMeaning = llmRaw ? sanitizeMeaning(normalizeHuman(text, ref.current!.players).text, llmRaw) : null;
    if (!alivePhaseGuard(id)) return false;
    const wasPolice = detectClaims({ ...ref.current!, log: ref.current!.log.filter((m) => m.id !== msgId) })[HUMAN_ID] === "police";
    const prevClaims = detectClaims({ ...ref.current!, log: ref.current!.log.filter((m) => m.id !== msgId) });
    const meaning = llmMeaning ?? sanitizeMeaning(normalizeHuman(text, ref.current!.players).text, interpretByRules(text.trim(), ref.current!.players, HUMAN_ID, wasPolice, prevClaims[HUMAN_ID] === "doctor"));
    if (llmMeaning) setMeaning(msgId, llmMeaning);
    const cur = ref.current!;
    const me0 = cur.players[HUMAN_ID].name;
    const normalized = normalizeHuman(text, cur.players).text;
    let items: { player: Player; hint: string }[];
    if (meaning.saves?.length) {
      items = saveItems(cur, meaning.saves[0].target);
    } else if (target && target.alive && !target.isHuman && !meaning.reports?.length && !meaning.claim) {
      items = [{ player: target, hint: `[응답] 플레이어(${me0})가 모두 앞에서 당신에게 직접 말을 걸었습니다: "${text}" 그 말에 직접 답하세요.${meaning.summary ? ` (발언 해석: ${meaning.summary})` : ""}` }];
    } else if (meaning.reports?.length) {
      const r = meaning.reports[0];
      items = reportItems(cur, r.target, r.result);
    } else if (meaning.claim) {
      items = claimItems(cur, meaning.claim);
    } else {
      const mentioned = aliveAI(cur).filter((p) => normalized.includes(p.name));
      const others = aliveAI(cur).filter((p) => !mentioned.includes(p)).sort(() => Math.random() - 0.5);
      const responders = [...mentioned, ...others].slice(0, Math.max(2, mentioned.length));
      items = responders.map((p) => ({
        player: p,
        hint: `플레이어(${me0})가 방금 발언했습니다.${meaning.summary ? ` (발언 해석: ${meaning.summary})` : ""} ${mentioned.includes(p) ? "당신이 직접 언급되었으니 응답하세요." : "자연스럽게 반응하거나 의견을 덧붙이세요."}`,
      }));
    }
    // 첫 반응은 플레이어의 말에 대한 답이므로 원래 말을 인용해 보여준다
    if (items[0]) items[0] = { ...items[0], replyTo: msgId } as (typeof items)[number];
    return respond(id, items);
  };

  const sendPublic = async (text: string, to: number | null = null) => {
    const s0 = ref.current;
    if (!s0 || !text.trim() || !s0.players[HUMAN_ID].alive || s0.phase !== "day" || dayLines(s0) >= DAY_LINES) return;
    if (busy) {
      // AI들이 대화하는 중 "다음"을 기다리는 동안이면 끼어든다
      if (waiting && !interruptRef.current) {
        interruptRef.current = { text: text.trim(), to };
        advance();
      }
      return;
    }
    const id = runId.current;
    setBusy(true);
    const ok = await humanSpeaks(id, text.trim(), to);
    if (!ok) return;
    setSpeaking(null);
    setBusy(false);
  };

  /* ---------------- 낮 행동 (지목 / 옹호 / 추궁 / 직업 주장) ---------------- */
  const doAction = async (a: DayAction) => {
    const s0 = ref.current;
    if (!s0 || s0.phase !== "day" || !s0.players[HUMAN_ID].alive || s0.actionsUsed >= MAX_ACTIONS_PER_DAY || dayLines(s0) >= DAY_LINES) return;
    if (busy) {
      // 대화 중 "다음"을 기다리는 동안이면 끼어든다
      if (waiting && !interruptRef.current) {
        interruptRef.current = { action: a };
        advance();
      }
      return;
    }
    const id = runId.current;
    setBusy(true);
    const ok = await performAction(id, a);
    if (!ok) return;
    setSpeaking(null);
    setBusy(false);
  };

  /** 낮 행동을 공개 발언으로 남기고 해당 사람들이 반응한다. 중단되면 false */
  const performAction = async (id: number, a: DayAction): Promise<boolean> => {
    const s0 = ref.current!;
    const me0 = s0.players[HUMAN_ID].name;
    const shuffled = (excl: number[]) => aliveAI(s0).filter((p) => !excl.includes(p.id)).sort(() => Math.random() - 0.5);
    let text: string;
    let emotion: Emotion;
    let items: { player: Player; hint: string }[];
    if (a.kind === "claim") {
      const label = ROLE_LABEL[a.role];
      text = `저는 ${label}입니다.`;
      emotion = "neutral";
      items = claimItems(s0, a.role);
    } else if (a.kind === "report") {
      const t = s0.players[a.target];
      text = `저는 경찰입니다. 조사해 보니 ${t.name}님은 ${a.result === "mafia" ? "마피아입니다" : "마피아가 아닙니다"}.`;
      emotion = a.result === "mafia" ? "suspicious" : "neutral";
      items = reportItems(s0, a.target, a.result);
    } else {
      const t = s0.players[a.target];
      const rest = shuffled([t.id]);
      if (a.kind === "suspect") {
        text = `${t.name}님이 수상합니다. 이번 투표에서 ${t.name}님을 의심합니다.`;
        emotion = "suspicious";
        items = [{ player: t, hint: `[지목] ${me0}가 당신을 마피아로 공개 지목했습니다. 반박하거나 대응하세요.` }];
        if (rest[0]) items.push({ player: rest[0], hint: `플레이어(${me0})가 ${t.name}님을 의심한다고 공개적으로 지목했습니다. 당신의 생각을 말하세요.` });
      } else if (a.kind === "trust") {
        text = `${t.name}님은 믿어도 된다고 생각합니다.`;
        emotion = "happy";
        items = [{ player: t, hint: `[옹호] ${me0}가 당신을 믿는다고 공개적으로 말했습니다. 짧게 반응하세요.` }];
      } else {
        text = `${t.name}님, 지금까지 하신 말이 의심됩니다.`;
        emotion = "suspicious";
        items = [{ player: t, hint: `[질문] ${me0}가 당신의 지금까지의 발언이 의심된다고 공개적으로 추궁했습니다. 당신의 직업과 전략에 맞게 해명하거나 반박하세요. (밤에 무엇을 했는지 묻는 말이 아닙니다.)` }];
      }
    }
    commit((x) => ({ ...addMsg(x, HUMAN_ID, text, undefined, emotion), actionsUsed: x.actionsUsed + 1 }));
    const msgId = ref.current!.nextMsgId - 1;
    if (a.kind === "claim") setMeaning(msgId, { claim: a.role, summary: `${ROLE_LABEL[a.role]} 주장` });
    if (a.kind === "report")
      setMeaning(msgId, {
        claim: "police",
        reports: [{ target: a.target, result: a.result }],
        summary: `경찰 주장, ${s0.players[a.target].name}을(를) 조사해 "${a.result === "mafia" ? "마피아" : "마피아 아님"}"으로 보고`,
      });
    return respond(id, items);
  };

  /* ---------------- 투표 ---------------- */

  const goNight = () =>
    commit((x) => addMsg({ ...x, phase: "night", day: x.day + 1, votes: {}, accused: null, trialStage: null, actionsUsed: 0, autoUsed: 0 }, "system", `${x.day + 1}일차 밤이 되었습니다.`, "night"));

  /** 최후의 변론 -> 찬반 투표 -> (처형 시) 유언. 중단되면 false */
  const runTrial = async (id: number, accusedId: number): Promise<boolean> => {
    const engine = ai();
    const nm = nameOf(ref.current!, accusedId);
    commit((x) => addMsg({ ...x, phase: "trial", accused: accusedId, trialStage: "defense" }, "system", `${nm}님이 최다 득표로 지목되었습니다. 최후의 변론을 시작합니다.`, "trial"));
    await waitNext();
    if (!alivePhaseGuard(id)) return false;

    // 최후의 변론
    if (ref.current!.players[accusedId].isHuman) {
      const text = await waitHuman<string | null>();
      if (!alivePhaseGuard(id)) return false;
      if (text && text.trim()) commit((x) => addMsg(x, HUMAN_ID, text.trim(), "trial", "sad"));
      else commit((x) => addMsg(x, "system", "변론 없이 넘어갑니다.", "trial"));
    } else {
      setSpeaking(accusedId);
      const said = await engine.speak(ref.current!, ref.current!.players[accusedId], "[재판] 당신은 최다 득표로 처형 위기에 놓였습니다. 최후의 변론을 하세요. 억울함을 호소하거나 다른 사람을 지목해도 됩니다.");
      if (!alivePhaseGuard(id)) return false;
      setSpeaking(null);
      commit((x) => addMsg(x, accusedId, said.text, "trial", said.emotion));
    }
    await waitNext();
    if (!alivePhaseGuard(id)) return false;

    // 찬반 투표
    commit((x) => addMsg({ ...x, trialStage: "verdict" }, "system", `찬반 투표를 시작합니다. 찬성이 반대보다 많으면 ${nm}님이 처형됩니다.`, "trial"));
    const voters = alive(ref.current!).filter((p) => p.id !== accusedId);
    const humanVotes = voters.some((p) => p.isHuman);
    const humanPromise = humanVotes ? waitHuman<boolean | null>() : Promise.resolve<boolean | null>(null);
    const aiVotes = await Promise.all(
      voters.filter((p) => !p.isHuman).map(async (p) => [p.id, await engine.verdict(ref.current!, p, accusedId)] as const),
    );
    const hv = await humanPromise;
    if (!alivePhaseGuard(id)) return false;
    const votes: Record<number, boolean> = Object.fromEntries(aiVotes);
    if (humanVotes) votes[HUMAN_ID] = hv === true;
    const { yes, no, execute } = tallyVerdict(votes);
    const list = voters.map((p) => `${p.name}: ${votes[p.id] ? "찬성" : "반대"}`).join("\n");
    commit((x) => addMsg(x, "system", `찬반 투표 결과\n${list}\n\n찬성 ${yes} / 반대 ${no}`, "trial"));
    await waitNext();
    if (!alivePhaseGuard(id)) return false;

    if (execute) {
      commit((x) => kill(x, accusedId, true));
      commit((x) => addMsg(x, "system", `${nm}님이 처형되었습니다. 정체는 ${wasPhrase(ROLE_LABEL[x.players[accusedId].role])}.`, "trial"));
      if (!ref.current!.players[accusedId].isHuman) {
        await waitNext();
        if (!alivePhaseGuard(id)) return false;
        setSpeaking(accusedId);
        const dead = ref.current!.players[accusedId];
        const last = await speakLastWords(engine, makeAI({ ...settings, mode: "mock" }, () => {}), ref.current!, dead);
        if (!alivePhaseGuard(id)) return false;
        setSpeaking(null);
        commit((x) => addMsg(x, accusedId, last.text, "trial", last.emotion === "neutral" ? (dead.role === "mafia" ? "smug" : "sad") : last.emotion));
      }
    } else {
      commit((x) => addMsg(x, "system", `반대가 많아 ${nm}님은 처형되지 않았습니다.`, "trial"));
    }
    commit(finishIfWon);
    return true;
  };

  const runVote = async (humanTarget: number | null) => {
    const s0 = ref.current;
    if (!s0 || busy || s0.phase !== "vote") return;
    const id = runId.current;
    setBusy(true);
    const engine = ai();
    const voters = alive(s0);
    const results = await Promise.all(
      voters.map(async (p) => [p.id, p.isHuman ? humanTarget : await engine.vote(s0, p)] as const),
    );
    if (!alivePhaseGuard(id)) return;
    const votes: Record<number, number | null> = Object.fromEntries(results);
    commit((x) => ({ ...x, votes }));
    const { executed, counts } = tallyVotes(ref.current!, votes);
    const lines = results.map(([voter, t]) => `${nameOf(ref.current!, voter)} → ${t === null ? "기권" : nameOf(ref.current!, t)}`).join("\n");
    const tally = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${nameOf(ref.current!, Number(t))} ${n}표`).join(" / ");
    commit((x) => addMsg(x, "system", `투표 결과\n${lines}${tally ? `\n\n${tally}` : ""}`, "vote"));
    await waitNext();
    if (!alivePhaseGuard(id)) return;

    if (executed === null) {
      commit((x) => addMsg(x, "system", "동점이거나 표가 없어 아무도 지목되지 않았습니다.", "vote"));
      await waitNext();
      if (!alivePhaseGuard(id)) return;
    } else {
      const ok = await runTrial(id, executed);
      if (!ok) return;
      if (ref.current!.phase !== "gameover") {
        await waitNext();
        if (!alivePhaseGuard(id)) return;
      }
    }
    if (ref.current!.phase !== "gameover") goNight();
    setBusy(false);
  };

  const helpers = {
    human: state ? me(state) : null,
    partners: state ? mafiaPartners(state, HUMAN_ID) : [],
  };

  return {
    guesses, cycleGuess, waiting, advance, myTurn, toggleAutoAdvance: () => {
      const on = !settingsRef.current.autoAdvance;
      setSettings({ ...settingsRef.current, autoAdvance: on });
      settingsRef.current = { ...settingsRef.current, autoAdvance: on };
      if (on && nextResolver.current && !autoTimer.current) {
        // 지금 기다리는 대사부터 자동으로 넘어가게 한다 (그 사이 다른 대기로 바뀌었으면 건드리지 않음)
        const current = nextResolver.current;
        autoTimer.current = setTimeout(() => {
          autoTimer.current = null;
          if (nextResolver.current === current) advance();
        }, AUTO_ADVANCE_MS);
      }
      if (!on && autoTimer.current) {
        clearTimeout(autoTimer.current); // 끄면 자동 타이머를 멈추고 "다음"을 기다린다
        autoTimer.current = null;
      }
    }, awaitingHuman, submitDefense: (t: string | null) => resolveHuman(t), submitVerdict: (v: boolean) => resolveHuman(v), doAction, settings, setSettings, errors, clearErrors: () => setErrors([]), state, busy, speaking,
    startGame, quit, runNight, sendPublic, runVote,
    ...helpers,
  };
}
