import { HUMAN_ID } from "./data";
import { detectClaims, detectReports } from "./context";
import { mafiaPartners } from "./engine";
import type { GameState, Meaning, Player } from "./types";

/**
 * 직업에 따른 "한 수": 경찰의 정체 공개와 조사 보고, 마피아의 경찰 사칭, 의사에게 보호 요청 같은
 * 판을 움직이는 발언. 대화 진행자가 다음 화자를 고를 때 섞어 넣는다.
 */
export interface Move {
  player: Player;
  kind: "police-reveal" | "police-report" | "police-counter" | "fake-claim" | "fake-counter" | "fake-report" | "ask-doctor" | "guard-police" | "two-police";
  weight: number; // 3 이상이면 급한 수 (바로 끼어든다)
  hint: string; // LLM에게 주는 지시 (예시 대사 포함)
  example: string; // 오프라인 대사이자 LLM이 지시를 어겼을 때 대신 쓰는 대사
  mustMention: number[]; // 대사에 반드시 들어가야 하는 사람
  meaning?: Meaning; // 이 발언의 구조적 해석 (직업 주장, 조사 보고)
}

const informal = (p: Player) => /(반말|털털|가벼운|단호|평어)/.test(p.speech);
const nm = (s: GameState, id: number) => s.players[id].name;
const pick = <T,>(xs: T[], rng: () => number) => xs[Math.floor(rng() * xs.length)];

/** 오늘 이 사람이 한 말 */
const saidToday = (s: GameState, id: number) => s.log.filter((m) => m.from === id && m.day === s.day && m.phase === "day").map((m) => m.text);
const askedDoctorToday = (s: GameState) => s.log.some((m) => m.day === s.day && m.phase === "day" && m.from !== "system" && /의사/.test(m.text) && /(지켜|보호)/.test(m.text));

export function roleMoves(s: GameState, rng: () => number = Math.random): Move[] {
  if (s.phase !== "day") return [];
  const out: Move[] = [];
  const claims = detectClaims(s);
  const reports = detectReports(s);
  const aliveIds = s.players.filter((p) => p.alive).map((p) => p.id);
  const policeClaimers = aliveIds.filter((id) => claims[id] === "police");
  const doctorAsked = askedDoctorToday(s);

  for (const p of s.players) {
    if (!p.alive || p.isHuman) continue;
    const casual = informal(p);
    const mine = reports.filter((r) => r.by === p.id).map((r) => r.target);
    const claimed = claims[p.id] === "police";
    const others = policeClaimers.filter((id) => id !== p.id);
    const today = saidToday(s, p.id);

    if (p.role === "police") {
      const rec = (s.policeLog[p.id] ?? []).filter((r) => !mine.includes(r.target));
      const bad = rec.find((r) => r.isMafia && s.players[r.target].alive);
      const good = rec.find((r) => !r.isMafia);
      if (!claimed && others.length) {
        // 누가 경찰을 사칭했다: 바로 반박하고 결과를 내놓는다
        const fake = others[0];
        const r = bad ?? good;
        const tail = r ? (casual ? ` 내가 ${nm(s, r.target)} 조사했는데 ${r.isMafia ? "마피아였어" : "마피아 아니었어"}.` : ` 제가 ${nm(s, r.target)}님을 조사했는데 ${r.isMafia ? "마피아였어요" : "마피아가 아니었어요"}.`) : "";
        out.push({
          player: p, kind: "police-counter", weight: 6,
          hint: `[전략:경찰반박] ${nm(s, fake)}이(가) 경찰이라고 주장했지만 진짜 경찰은 당신입니다. 지금 당신이 진짜 경찰이라고 밝히고 ${nm(s, fake)}은(는) 가짜라고 단호하게 말하세요.${r ? ` 그리고 당신의 조사 결과 "${nm(s, r.target)} = ${r.isMafia ? "마피아" : "마피아 아님"}"을 함께 공개하세요.` : ""} 예: "${casual ? `경찰은 나야. ${nm(s, fake)}는 가짜다.` : `경찰은 저예요. ${nm(s, fake)}님은 가짜입니다.`}${tail}"`,
          example: (casual ? `잠깐, 경찰은 나야. ${nm(s, fake)}는 가짜다.` : `잠깐만요, 진짜 경찰은 저예요. ${nm(s, fake)}님은 가짜입니다.`) + tail,
          mustMention: [fake],
          meaning: { claim: "police", reports: r ? [{ target: r.target, result: r.isMafia ? "mafia" : "clean" }] : undefined, summary: `경찰 주장(${nm(s, fake)}은 가짜)` },
        });
        continue;
      }
      if (bad) {
        const t = nm(s, bad.target);
        const ex = claimed
          ? (casual ? pick([`어젯밤 ${t} 조사했다. 마피아다. 오늘 표는 ${t}한테 몰아.`, `${t} 마피아 맞아. 내가 직접 조사했어.`], rng) : pick([`어젯밤 ${t}님을 조사했어요. 마피아입니다. 오늘은 ${t}님에게 투표해 주세요.`, `${t}님, 조사 결과 마피아로 나왔어요. 해명해 보세요.`], rng))
          : (casual ? pick([`이제 말할게. 나 경찰이야. ${t} 조사했는데 마피아다.`, `숨기고 있었는데 나 경찰이다. ${t}가 마피아야. 확실해.`], rng) : pick([`이제 밝힐게요. 저 경찰이에요. ${t}님을 조사했는데 마피아였어요.`, `저 사실 경찰입니다. ${t}님이 마피아예요. 오늘 꼭 잡아야 해요.`], rng));
        out.push({
          player: p, kind: claimed ? "police-report" : "police-reveal", weight: claimed ? 4 : 3.5,
          hint: `[전략:경찰공개] 당신은 진짜 경찰이고 ${t}을(를) 조사한 결과 마피아였습니다. ${claimed ? "이미 경찰임을 밝혔으니" : "지금 경찰임을 밝히고"} 이 결과를 분명하게 공개하며 사람들에게 ${t}에게 투표하자고 강하게 호소하세요. 예: "${ex}"`,
          example: ex, mustMention: [bad.target],
          meaning: { claim: "police", reports: [{ target: bad.target, result: "mafia" }], summary: `경찰 주장, ${t} 마피아 보고` },
        });
        continue;
      }
      if (good && (claimed || s.day >= 2)) {
        const t = nm(s, good.target);
        const ex = claimed
          ? (casual ? `${t}도 조사해 봤는데 마피아 아니야. ${t}는 믿어도 된다.` : `${t}님도 조사했는데 마피아가 아니었어요. ${t}님은 믿으셔도 돼요.`)
          : (casual ? `나 경찰이야. ${t} 조사했는데 마피아 아니다. 의심은 딴 데로 돌려.` : `저 경찰이에요. ${t}님은 조사해 보니 마피아가 아니었어요. 다른 분을 보죠.`);
        out.push({
          player: p, kind: claimed ? "police-report" : "police-reveal", weight: claimed ? 1.6 : 0.6,
          hint: `[전략:경찰공개] 당신은 진짜 경찰이고 ${t}을(를) 조사한 결과 마피아가 아니었습니다. ${claimed ? "" : "경찰임을 밝히고 "}이 결과를 공개하세요. 예: "${ex}"`,
          example: ex, mustMention: [good.target],
          meaning: { claim: "police", reports: [{ target: good.target, result: "clean" }], summary: `경찰 주장, ${t} 마피아 아님 보고` },
        });
      }
    }

    if (p.role === "mafia") {
      const team = new Set([p.id, ...mafiaPartners(s, p.id).map((x) => x.id)]);
      const teamFaker = aliveIds.find((id) => team.has(id) && claims[id] === "police");
      const realClaims = policeClaimers.filter((id) => !team.has(id));
      const fakeOk = teamFaker === undefined || teamFaker === p.id; // 사칭은 마피아 한 명만
      const victims = aliveIds.filter((id) => !team.has(id) && !mine.includes(id));
      if (fakeOk && !claimed && realClaims.length) {
        // 진짜 경찰이 나왔다: 내가 진짜라고 맞불을 놓고 그 사람을 마피아로 몬다
        const real = realClaims[0];
        const ex = casual ? `웃기지 마. 경찰은 나다. 어젯밤 ${nm(s, real)} 조사했는데 마피아였어.` : `아니에요, 진짜 경찰은 저예요. 어젯밤 ${nm(s, real)}님을 조사했는데 마피아였어요.`;
        out.push({
          player: p, kind: "fake-counter", weight: 3.2,
          hint: `[전략:경찰사칭] 당신은 마피아입니다. ${nm(s, real)}이(가) 경찰이라고 나섰으니, 당신이 진짜 경찰이고 ${nm(s, real)}을(를) 조사했더니 마피아였다고 맞서세요. 자신 있게, 진짜 경찰처럼. 절대 마피아임을 드러내지 마세요. 예: "${ex}"`,
          example: ex, mustMention: [real],
          meaning: { claim: "police", reports: [{ target: real, result: "mafia" }], summary: `경찰 주장, ${nm(s, real)} 마피아 보고` },
        });
        continue;
      }
      if (fakeOk && !claimed && !policeClaimers.length && s.day >= 2 && victims.length) {
        const t = pick(victims, rng);
        const ex = casual ? `이제 말한다. 나 경찰이야. ${nm(s, t)} 조사했더니 마피아로 나왔다.` : `이제 말씀드릴게요. 저 경찰이에요. ${nm(s, t)}님을 조사했더니 마피아였어요.`;
        out.push({
          player: p, kind: "fake-claim", weight: 0.5,
          hint: `[전략:경찰사칭] 당신은 마피아지만 지금 경찰을 사칭합니다. 경찰이라고 밝히고 ${nm(s, t)}을(를) 조사했더니 마피아였다고 말하세요. 진짜 경찰처럼 차분하고 확신 있게. 예: "${ex}"`,
          example: ex, mustMention: [t],
          meaning: { claim: "police", reports: [{ target: t, result: "mafia" }], summary: `경찰 주장, ${nm(s, t)} 마피아 보고` },
        });
      }
      if (claimed && victims.length && !today.some((x) => /조사/.test(x))) {
        // 사칭을 이어간다: 오늘의 거짓 조사 결과
        const t = pick(victims, rng);
        const ex = casual ? `어젯밤엔 ${nm(s, t)} 조사했다. 마피아 아니야.` : `어젯밤엔 ${nm(s, t)}님을 조사했어요. 마피아는 아니었어요.`;
        out.push({
          player: p, kind: "fake-report", weight: 1.4,
          hint: `[전략:거짓보고] 당신은 경찰을 사칭 중인 마피아입니다. 어젯밤 ${nm(s, t)}을(를) 조사했더니 마피아가 아니었다고 보고해 믿음을 얻으세요. 예: "${ex}"`,
          example: ex, mustMention: [t],
          meaning: { claim: "police", reports: [{ target: t, result: "clean" }], summary: `경찰 주장, ${nm(s, t)} 마피아 아님 보고` },
        });
      }
    }

    // 경찰이라고 밝힌 사람(진짜든 사칭이든)은 의사에게 보호를 부탁한다
    if (claimed && !doctorAsked) {
      const ex = casual ? pick(["의사 있으면 오늘 밤 나 좀 지켜 줘. 내가 죽으면 조사도 끝이다.", "의사, 오늘은 나 지켜. 마피아가 날 노릴 거다."], rng) : pick(["의사분 계시면 오늘 밤 저 좀 지켜 주세요. 제가 죽으면 조사 결과도 끝이에요.", "의사분, 오늘 밤은 저를 보호해 주세요. 마피아가 분명 저를 노릴 거예요."], rng);
      out.push({ player: p, kind: "ask-doctor", weight: 1.3, hint: `[전략:보호요청] 당신은 경찰이라고 밝힌 상태라 오늘 밤 마피아의 표적이 될 겁니다. 의사에게 오늘 밤 당신을 지켜 달라고 부탁하세요(의사가 누군지는 모르니 "의사분"이라고 부르세요). 예: "${ex}"`, example: ex, mustMention: [] });
    }
    // 다른 사람이 경찰을 주장했으면: 의사에게 그 사람을 지켜 달라고 하거나, 둘이면 누가 가짜인지 따진다
    if (!claimed && p.role !== "police" && !(p.role === "mafia")) {
      if (others.length === 1 && !doctorAsked) {
        const c = nm(s, others[0]);
        const ex = casual ? `${c} 말이 맞으면 의사가 오늘 밤 ${c} 지켜야 한다.` : `${c}님 말이 사실이라면 의사분은 오늘 밤 ${c}님을 꼭 지켜 주세요.`;
        out.push({ player: p, kind: "guard-police", weight: 0.9, hint: `[전략:보호요청] ${c}이(가) 경찰이라고 밝혔습니다. 그 말을 믿는다면 의사에게 오늘 밤 ${c}을(를) 지켜 달라고 말하세요. 예: "${ex}"`, example: ex, mustMention: [others[0]] });
      }
      const [a, b] = others;
      const discussed = others.length >= 2 && s.log.some((m) => m.day === s.day && m.phase === "day" && m.from !== a && m.from !== b && /가짜/.test(m.text) && m.text.includes(nm(s, a)) && m.text.includes(nm(s, b)));
      if (others.length >= 2 && !discussed) {
        const ex = casual ? `경찰이 둘이네. ${nm(s, a)}하고 ${nm(s, b)} 중 하나는 가짜다. 보고 결과부터 맞춰 보자.` : `경찰이 두 명이네요. ${nm(s, a)}님과 ${nm(s, b)}님 중 한 분은 가짜예요. 보고가 어디서 엇갈리는지 보죠.`;
        out.push({ player: p, kind: "two-police", weight: 1.2, hint: `[전략:맞불판단] ${nm(s, a)}와(과) ${nm(s, b)}가 둘 다 경찰이라고 주장합니다. 둘 중 하나는 가짜입니다. 지금까지 나온 보고와 행동을 근거로 누가 더 진짜 같은지 당신의 판단을 말하세요. 예: "${ex}"`, example: ex, mustMention: [a, b] });
      }
    }
  }
  return out.filter((m) => m.player.id !== HUMAN_ID);
}
