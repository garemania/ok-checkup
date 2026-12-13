import { HUMAN_ID, TALKATIVENESS } from "./data";
import { addresseeOf, interpretByRules } from "./context";
import { roleMoves, type Move } from "./strategy";
import type { ChatMsg, GameState, Player } from "./types";

/**
 * 대화 진행자: 실제 사람들 대화처럼 "다음에 누가 말할지"를 정한다.
 * - 직전 발언이 누군가를 부르면 그 사람이 답한다
 * - 직전 발언이 누군가를 의심하면 그 사람이 반박한다
 * - 그 외에는 말 많은 성격일수록, 오늘 덜 말한 사람일수록 자주 끼어든다 (방금 말한 두 사람은 제외)
 */
export interface Turn {
  player: Player;
  hint: string;
  reason: "opener" | "addressed" | "accused" | "mentioned" | "report" | "move" | "free";
  move?: Move; // 직업에 따른 한 수 (경찰 공개, 사칭, 보호 요청 등)
  proxy?: boolean; // 사람 플레이어 대신 자동으로 하는 말
  replyTo?: number; // 답하는 대상 메시지 id
}

/** 질문인지 (물음표, 의문형 어미, "왜/누구/뭐") */
export const isQuestion = (t: string) => /\?|(?:나요|까요|가요|인가요|는지|했어요|했냐|하냐|했니|뭐야|뭔데)(?:[.!~\s]|$)|(?:^|\s)(?:왜|누구|뭐|무슨|어떻게)/.test(t);

const ANSWER_RULE = "첫 문장에서 그 질문에 직접 답하세요(예/아니오, 이유, 누구인지 등). 모르면 모른다고 분명히 말하세요. 질문으로 되묻거나 다른 사람 얘기로 넘기지 마세요.";

/** 아직 답을 듣지 못한 질문: 살아 있는 AI에게 물었는데 그 사람이 그 뒤로 한 번도 말하지 않은 것 (최근 6줄) */
export function pendingQuestion(s: GameState): { to: Player; q: ChatMsg } | null {
  const talk = s.log.filter((m) => m.from !== "system" && m.day === s.day);
  for (let i = talk.length - 1; i >= Math.max(0, talk.length - 6); i--) {
    const m = talk[i];
    const to = addresseeOf(s, m);
    if (to === null || to === m.from) continue;
    const p = s.players[to];
    if (!p.alive || p.isHuman || !isQuestion(m.text)) continue;
    if (talk.slice(i + 1).some((x) => x.from === to)) continue;
    return { to: p, q: m };
  }
  return null;
}

/** 사람 플레이어 대신 말할 때 붙이는 안내: 직업·조사 결과는 절대 밝히지 않는다 */
export const proxyHint = (s: GameState, inner: string) =>
  `[대리] 당신은 사람 플레이어(${s.players[HUMAN_ID].name})를 대신해 짧게 말합니다. 직업, 조사 결과, 마피아 동료를 절대 밝히지 말고, 직업 주장이나 조사 보고도 하지 마세요. 플레이어의 진영에 유리하게, 자연스럽게. ${inner}`;

const SUSPECT_RE = /(의심|수상|마피아|찜찜|이상하|거짓|가짜)/;
// "○○님은 믿어요", "시민 쪽으로 봐요"처럼 믿는다는 말은 지목이 아니다
export const TRUST_RE = /(믿|시민 쪽|시민쪽|결백|아닌 것 같|아니라고 봐)/;

const label = (s: GameState, m: ChatMsg) => (m.from === "system" ? "진행" : m.from === HUMAN_ID ? `플레이어(${s.players[HUMAN_ID].name})` : s.players[m.from].name);

/** 오늘 낮 토론의 첫 마디 (밤 결과는 이 사람만 짧게 언급) */
export function openerTurn(s: GameState, rng = Math.random): Turn | null {
  const cands = s.players.filter((p) => p.alive && !p.isHuman);
  if (!cands.length) return null;
  const player = weightedPick(cands, (p) => TALKATIVENESS[p.name] ?? 1, rng);
  return {
    player,
    reason: "opener",
    hint: `[시작] ${s.day}일차 낮 토론의 첫 마디를 하세요. 밤 결과("${s.lastNightResult}")는 한 번만 짧게 언급하고, 오늘 이야기할 거리를 하나 던지세요. 한두 문장으로 짧게.`,
  };
}

/** 말 속에서 이름이 처음 나오는 살아 있는 다른 사람 (말한 사람 제외). "서연님이", "태오 말은"처럼 조사가 붙어도 된다 */
export function mentionedIn(s: GameState, m: ChatMsg): Player | null {
  if (m.from === "system") return null;
  let best: { p: Player; at: number } | null = null;
  for (const p of s.players) {
    if (p.id === m.from || !p.alive) continue;
    const esc = p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const hit = new RegExp(`(?<![가-힣])${esc}`).exec(m.text);
    if (hit && (best === null || hit.index < best.at)) best = { p, at: hit.index };
  }
  return best ? best.p : null;
}

/**
 * skipHuman: 나에게 온 말을 내가 "다음"으로 넘긴 경우. 나를 기다리지 않고 다른 사람이 말한다
 */
export function nextTurn(s: GameState, rng = Math.random, opts: { allowHuman?: boolean; skipHuman?: boolean } = {}): Turn | null {
  const alive = s.players.filter((p) => p.alive && !p.isHuman);
  if (!alive.length) return null;
  const human = s.players[HUMAN_ID];
  const humanOk = !!opts.allowHuman && human.alive;
  const talk = s.log.filter((m) => m.from !== "system" && m.day === s.day);
  const last = talk[talk.length - 1];
  const recent = talk.slice(-2).map((m) => m.from);

  // 끝에서부터 같은 두 사람만 번갈아 말한 길이 (A,B,A,B…)
  let pairLen = 0;
  let pairA: number | "system" | null = null;
  let pairB: number | "system" | null = null;
  for (let i = talk.length - 1; i >= 0; i--) {
    const f = talk[i].from;
    if (pairB === null) pairB = f;
    else if (pairA === null && f !== pairB) pairA = f;
    else if (f !== pairA && f !== pairB) break;
    if (i < talk.length - 1 && f === talk[i + 1].from) break;
    pairLen++;
  }
  const MAX_PAIR = 8; // 둘만의 대화가 이보다 길어지면 다른 사람이 끼어들어 화제를 돌린다
  const pingPong = pairLen >= MAX_PAIR && pairA !== null;
  const loopPair = pingPong ? [pairA, pairB] : [];
  // 최근 대화에서 같은 사람 이야기가 계속 나오는지
  const recentTexts = talk.slice(-5).map((m) => m.text);
  const overused = s.players.find((p) => recentTexts.filter((t) => t.includes(p.name)).length >= 3);

  // 둘이 대화 중이면 끝날 때까지 둔다: 직전 말이 상대를 부르거나, 상대의 말에 답하며 다시 물으면 상대가 이어서 말한다
  if (last && !pingPong) {
    const to = addresseeOf(s, last);
    const repliedTo = last.replyTo !== undefined ? s.log.find((m) => m.id === last.replyTo) : undefined;
    const partnerId = to ?? (repliedTo && repliedTo.from !== "system" && isQuestion(last.text) ? repliedTo.from : null);
    if (partnerId !== null && partnerId !== last.from) {
      const partner = s.players[partnerId];
      if (partner.alive) {
        const who = label(s, last);
        const rule = isQuestion(last.text) ? ANSWER_RULE : "그 말에 직접, 짧게 답하세요. 더 묻고 싶은 게 있으면 그 사람에게 이어서 물어도 됩니다.";
        const hint = `[응답] ${who}가 방금 당신에게 말했습니다: "${last.text}" ${rule}`;
        if (!partner.isHuman) return { player: partner, reason: "addressed", replyTo: last.id, hint };
        // 사람 플레이어에게 물었으면: 자동 대사가 남아 있으면 대신 답하고, 아니면 여기서 멈춰 직접 답하게 한다
        if (humanOk) return { player: partner, reason: "addressed", proxy: true, replyTo: last.id, hint: proxyHint(s, hint) };
        if (!opts.skipHuman) return null;
      }
    }
  }

  // 둘의 대화가 끝났는데 아직 답을 듣지 못한 질문이 있으면 그 사람이 먼저 답한다 (방금 말한 사람이 아니라면)
  const pending = pendingQuestion(s);
  if (pending && pending.to.id !== last?.from && !loopPair.includes(pending.to.id)) {
    return {
      player: pending.to,
      reason: "addressed",
      replyTo: pending.q.id,
      hint: `[응답] ${label(s, pending.q)}가 당신에게 물었습니다: "${pending.q.text}" ${ANSWER_RULE}`,
    };
  }

  // 방금 누가 조사 결과를 공개했으면 조사 대상이 먼저 반응한다
  if (last && last.from !== "system") {
    const mm = last.meaning ?? interpretByRules(last.text, s.players, last.from);
    const r = mm.reports?.[0];
    if (r && r.target !== last.from) {
      const t = s.players[r.target];
      const who = label(s, last);
      const verdict = r.result === "mafia" ? "마피아" : "마피아 아님(시민 쪽)";
      const hint = `[조사보고:${t.id}:${r.result}] ${who}가 경찰이라며 당신을 조사한 결과 "${verdict}"라고 공개했습니다: "${last.text}" 당신이 조사 대상입니다. [비공개 정보]의 당신의 실제 직업과 이 보고가 맞는지 따져 반응하세요.`;
      // 같은 사람이 같은 결과를 다시 말한 것이면 새 보고가 아니다
      const repeated = s.log.some((m) => m.id < last.id && m.from === last.from && m.from !== "system" && (m.meaning ?? interpretByRules(m.text, s.players, m.from)).reports?.some((x) => x.target === r.target && x.result === r.result));
      if (t.alive && !repeated) {
        if (!t.isHuman) return { player: t, reason: "report", replyTo: last.id, hint };
        if (humanOk) return { player: t, reason: "report", proxy: true, replyTo: last.id, hint: proxyHint(s, hint) };
        if (!opts.skipHuman) return null;
      }
    }
  }

  // 판을 움직이는 급한 한 수 (진짜 경찰의 반박, 마피아의 맞사칭, 마피아를 찾은 경찰의 공개)
  const moves = roleMoves(s, rng).filter((m) => m.player.id !== last?.from);
  const urgent = moves.filter((m) => m.weight >= 3);
  if (urgent.length && (urgent.some((m) => m.weight >= 5) || rng() < 0.7)) {
    const mv = weightedPick(urgent, (m) => m.weight, rng);
    return { player: mv.player, reason: "move", move: mv, hint: mv.hint };
  }

  if (last && !pingPong) {
    const who = label(s, last);
    const to = addresseeOf(s, last);
    const addressed = to !== null ? s.players[to] : null;
    const rule = isQuestion(last.text) ? ANSWER_RULE : "그 말에 직접, 짧게 답하세요.";
    if (addressed && addressed.alive && !addressed.isHuman && addressed.id !== last.from) {
      return { player: addressed, reason: "addressed", replyTo: last.id, hint: `[응답] ${who}가 방금 당신에게 말했습니다: "${last.text}" ${rule}` };
    }
    // 누가 나(사람 플레이어)를 부르거나 의심하면 자동으로 대신 답한다
    if (humanOk && last.from !== HUMAN_ID && (addressed?.id === HUMAN_ID || (SUSPECT_RE.test(last.text) && !TRUST_RE.test(last.text) && human.name.length >= 2 && last.text.includes(human.name)))) {
      return { player: human, reason: "addressed", proxy: true, replyTo: last.id, hint: proxyHint(s, `[응답] ${who}가 방금 당신에게 말했습니다: "${last.text}" ${rule}`) };
    }
    // 이름이 나오면서 의심하는 말이면 그 사람이 반박
    if (SUSPECT_RE.test(last.text) && !TRUST_RE.test(last.text)) {
      const accused = alive.find((p) => p.id !== last.from && last.text.includes(p.name));
      if (accused && !recent.includes(accused.id)) {
        return { player: accused, reason: "accused", replyTo: last.id, hint: `[지목] ${who}가 방금 당신을 의심했습니다: "${last.text}" 근거를 들어 반박하거나 해명하세요. 짧게.` };
      }
    }
    // 누군가의 이름이 나오면 그 사람이 이어서 말한다
    // (둘이 이미 네 마디 넘게 주고받았으면 언급만으로는 다시 받아치지 않는다)
    const named = pairLen < 4 || !(pairA === null || [pairA, pairB].includes(mentionedIn(s, last)?.id ?? -1)) ? mentionedIn(s, last) : null;
    if (named && !named.isHuman) {
      return { player: named, reason: "mentioned", replyTo: last.id, hint: `[언급] ${who}가 방금 당신을 언급했습니다: "${last.text}" 그 말에 대한 당신의 생각을 짧게 말하세요. 동의하든 반박하든 분명하게.` };
    }
    if (named && named.isHuman && humanOk && last.from !== HUMAN_ID) {
      return { player: human, reason: "mentioned", proxy: true, replyTo: last.id, hint: proxyHint(s, `[언급] ${who}가 방금 당신을 언급했습니다: "${last.text}" 그 말에 대한 생각을 짧게 말하세요.`) };
    }
  }

  // 가끔은 직업에 따른 한 수를 둔다 (경찰 보고, 사칭 이어가기, 의사에게 보호 요청 등)
  const calm = moves.filter((m) => m.weight < 3 && !loopPair.includes(m.player.id) && !recent.includes(m.player.id));
  if (calm.length && rng() < 0.35) {
    const mv = weightedPick(calm, (m) => m.weight, rng);
    return { player: mv.player, reason: "move", move: mv, hint: mv.hint };
  }

  const spokenToday = (id: number) => talk.filter((m) => m.from === id).length;
  const everyone = humanOk ? [...alive, human] : alive;
  const pool = everyone.filter((p) => !recent.includes(p.id) && !loopPair.includes(p.id));
  const cands = pool.length ? pool : alive;
  const player = weightedPick(cands, (p) => (p.isHuman ? 0.9 : TALKATIVENESS[p.name] ?? 1) / (1 + spokenToday(p.id) * 0.6), rng);
  const lastName = last ? label(s, last) : "";
  const steer = pingPong
    ? ` [전환] ${loopPair.map((id) => (id === HUMAN_ID ? "플레이어" : s.players[id as number].name)).join("와(과) ")}가 같은 얘기를 계속 주고받고 있습니다. 그 얘기를 반복하지 말고, 다른 사람이나 다른 쟁점으로 대화를 넘기거나, 정리해서 결론(예: 누구에게 투표할지)을 제안하세요.`
    : overused
      ? ` [전환] ${overused.name} 이야기는 이미 충분히 나왔습니다. 새로운 근거가 없다면 다른 사람이나 다른 쟁점을 이야기하세요.`
      : "";
  const hint = last
    ? `[반응:${lastName}] 직전 발언(${lastName}: "${last.text}")에 자연스럽게 맞장구치거나, 반박하거나, 질문하거나, 새 의견을 내세요. 이미 나온 이야기(특히 밤 결과)와 이미 답이 나온 질문은 되풀이하지 마세요. 실제 단체 채팅처럼 보통 한 문장으로 짧게.${steer}`
    : `[시작] 오늘 낮 토론에서 하고 싶은 말을 짧게 하세요.`;
  if (player.isHuman) return { player, reason: "free", proxy: true, hint: proxyHint(s, hint) };
  return { player, reason: "free", hint };
}

function weightedPick<T>(items: T[], weight: (t: T) => number, rng: () => number): T {
  const ws = items.map((t) => Math.max(0.01, weight(t)));
  let r = rng() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}
