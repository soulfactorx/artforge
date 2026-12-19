// SPDX-License-Identifier: AGPL-3.0-or-later
import { BUDGET, ELEMENT_INFO, ROLE_INFO } from '../game/hero';
import { RULES } from '../game/battle';
import { SKILL_IDS, SKILLS } from '../game/skills';
import type { Role } from '../game/types';
import { DECK_SIZE, MAX_COPIES } from '../summon/card';
import { SUMMON_RULES, SUMMON_SKILLS } from '../summon/engine';

export function RulesPage() {
  return (
    <div className="page rules">
      <h2>3인 지휘전 규칙</h2>
      <p>
        캐릭터 3명이 무대에 서고 1명이 대기석에서 기다려요. 매 라운드 두 사람이 무대 위 캐릭터마다 명령을 <b>몰래</b> 정하고, 동시에 공개해요. 상대 캐릭터 {RULES.koToWin}명을 먼저 쓰러뜨리면 이겨요.
      </p>
      <h3>명령</h3>
      <ul>
        <li>⚔ <b>공격</b>: 적 하나에게 POW만큼 피해</li>
        <li>🛡 <b>막기</b>: 자신이나 이웃 아군이 받는 첫 공격을 0으로 만들고 공격자에게 반격 1. 두 라운드 연속 막으면 지쳐서 절반만 막아요</li>
        <li>✦ <b>집중</b>: 기세 +{RULES.focusMomentum}, 다음 공격 +{RULES.focusCharge}. 모은 힘은 공격할 때까지 남아요. 대신 집중하는 라운드에 돌격 캐릭터에게 맞으면 +2 더 아파요</li>
        <li>★ <b>필살기</b>: 기세를 써서 고유 기술 사용</li>
        <li>↔ <b>교대</b>: 대기석 캐릭터와 바꿔요. 들어오는 캐릭터는 역할별 등장기를 써요. 대기석에서는 라운드마다 HP +{RULES.benchHeal}</li>
      </ul>
      <h3>해결 순서</h3>
      <ol>
        <li>교대와 등장기</li>
        <li>막기, 집중, 즉시 필살기(도발·반사·응원·응급처치) — 그래서 막기는 속도와 상관없이 늘 제때 작동해요</li>
        <li>공격과 나머지 필살기를 SPD 높은 순으로. 같은 SPD는 동시에. 자기 차례 전에 쓰러지면 행동하지 못해요</li>
        <li>쓰러진 자리는 대기석 캐릭터가 채워요. 내 캐릭터가 쓰러지면 기세 +{RULES.koMomentum}</li>
      </ol>
      <h3>심리전의 축</h3>
      <p>집중은 기세와 다음 공격 힘을 함께 쌓는 투자예요. 돌격은 집중하는 상대를 크게 때리고, 막기는 강해진 공격을 받아쳐요. 상대의 기세, 집중(✦), 지침(💤) 표시가 모두 보이니 다음 수를 읽어 보세요.</p>
      <h3>고유 특성</h3>
      <p>
        캐릭터마다 사진에서 나온 특성이 하나씩 있어요. "적을 쓰러뜨리면 기세 +2"처럼 조건과 효과의 조합이에요. 조건 10가지와 효과 7가지가 섞여서 사진마다 달라져요. 센 특성일수록 스탯 포인트를 더 써서, 강함의 총합은 비슷하게 유지돼요.
      </p>
      <h3>역할</h3>
      <ul>
        {(Object.keys(ROLE_INFO) as Role[]).map((r) => (
          <li key={r}>
            {ROLE_INFO[r].icon} <b>{ROLE_INFO[r].name}</b>: {ROLE_INFO[r].passive}. 등장기: {ROLE_INFO[r].entry}
          </li>
        ))}
      </ul>
      <h3>보너스</h3>
      <ul>
        <li><b>상성</b>: 🔥화염 &gt; 🌿숲 &gt; 🌊해류 &gt; 🔥화염, ✨광휘 ↔ 🌑그림자. 유리하면 피해 +1</li>
        <li><b>연계</b>: 같은 라운드에 같은 적을 두 번째로 때리는 공격부터 +1</li>
        <li><b>인연</b>: 태그가 같은 이웃 아군이 같은 적을 이어서 때리면 +2(연계 대신)</li>
        <li><b>각성</b>: HP가 처음 절반 이하가 되면 POW +1, 필살기 비용 -1</li>
        <li><b>배수진</b>: 한 명만 더 쓰러지면 지는 편은 모든 공격 +{RULES.lastStand}. 몰린 쪽이 뒤집을 기회예요</li>
        <li><b>클라이맥스</b>: {RULES.climaxRound}라운드부터 모든 공격 +1. {RULES.maxRounds}라운드가 끝나면 남은 HP 합으로 판정</li>
      </ul>
      <h3>기세와 필살기</h3>
      <p>기세는 팀 공용이고 0에서 시작해 최대 {RULES.maxMomentum}까지 쌓여요.</p>
      <table>
        <tbody>
          {[...SKILL_IDS].sort((a, b) => SKILLS[a].cost - SKILLS[b].cost).map((id) => (
            <tr key={id}>
              <td>{SKILLS[id].cost}</td>
              <td>
                {SKILLS[id].icon} {SKILLS[id].name}
              </td>
              <td>{SKILLS[id].text}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>같은 예산 규칙</h3>
      <p>
        모든 캐릭터는 HP 10, POW 2, SPD 1에서 시작해 {BUDGET}포인트를 나눠 받아요. HP +2는 1포인트, SPD +1은 1포인트(덤으로 HP +1), POW +1은 2포인트예요. 사진은 포인트를 어디에 쓸지만 정해요.
      </p>
      <p className="muted small">속성: {Object.values(ELEMENT_INFO).map((e) => `${e.icon}${e.name}`).join(' · ')}</p>

      <h2 id="summon-rules">✨ 소환 대전 규칙</h2>
      <p>
        캐릭터 {DECK_SIZE}장(같은 캐릭터 {MAX_COPIES}장까지)으로 짠 덱으로 1:1로 겨뤄요. 번갈아 턴을 진행하며 4칸 무대에 캐릭터를 소환하고, 상대 소환사의 HP {SUMMON_RULES.leaderHp}을 먼저 0으로 만들면 이겨요.
      </p>
      <h3>한 턴</h3>
      <ul>
        <li>준비: 소환력(⚡) 최대치 +1(최대 {SUMMON_RULES.maxEnergy})하고 가득 채움, 기세(✦) +{SUMMON_RULES.turnMomentum}, 카드 1장. 후공은 첫 {SUMMON_RULES.secondBonusTurns}턴 동안 소환력 +1</li>
        <li>소환: 카드의 코스트만큼 소환력을 써서 빈칸에 세워요. 소환한 턴에는 공격할 수 없어요(💨신속은 가능)</li>
        <li>공격: 캐릭터마다 턴에 1번. 캐릭터끼리 싸우면 서로 힘만큼 피해를 주고받아요</li>
        <li>필살기: 기세를 써서 캐릭터마다 턴에 1번</li>
        <li>각인: 손패 1장을 버리고 기세 +{SUMMON_RULES.engraveMomentum}(턴에 1번)</li>
        <li>자리 옮기기: 소환력 {SUMMON_RULES.moveCost}로 옆 빈칸으로</li>
      </ul>
      <h3>칸 규칙</h3>
      <ul>
        <li><b>맞섬</b>: 바로 맞은편 칸에 적이 있으면 상대 소환사를 칠 수 없어요</li>
        <li>⚔️ 돌격 — <b>돌파</b>: 맞은편 적을 쓰러뜨리면 남은 피해가 소환사에게</li>
        <li>🛡️ 수호 — <b>엄호</b>: 이웃 칸 아군은 대상으로 고를 수 없어요. 수호끼리는 서로 지켜 주지 않아서 수호는 언제나 칠 수 있어요</li>
        <li>🧭 책략 — <b>지략</b>: 소환할 때 기세 +1, 필살기 기세 -1</li>
        <li><b>인연</b>: 이웃 칸에 같은 태그 아군이 있으면 힘 +1. <b>상성</b> +1, <b>연계</b>(같은 턴 같은 적 두 번째) +1, <b>각성</b>(체력 절반 이하) 힘 +1</li>
        <li><b>클라이맥스</b>: {SUMMON_RULES.climaxRound}라운드부터 모든 공격 +1. 덱이 비면 뽑을 때마다 2, 3, 4… 피해</li>
      </ul>
      <h3>카드 만들기</h3>
      <p>같은 코스트 카드는 어떤 사진이든 예산(2 × 코스트 + 2)이 같아요. 힘 1, 체력 1이 각각 1포인트, 신속은 2포인트, 고유 특성은 0~2포인트. 사진은 예산을 힘·체력·신속 중 어디에 쓸지만 정해요.</p>
      <h3>소환 대전 필살기</h3>
      <table>
        <tbody>
          {[...SKILL_IDS].sort((a, b) => SUMMON_SKILLS[a].cost - SUMMON_SKILLS[b].cost).map((id) => (
            <tr key={id}>
              <td>✦{SUMMON_SKILLS[id].cost}</td>
              <td>
                {SKILLS[id].icon} {SKILLS[id].name}
              </td>
              <td>{SUMMON_SKILLS[id].text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
