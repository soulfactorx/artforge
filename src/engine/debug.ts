// 디버그 모드 치트(연습용). 원래 상태는 건드리지 않고 복사본을 고쳐 돌려줍니다.
import type { GameState, PlayerId } from './game';

export type DebugCmd = 'draw' | 'ether' | 'healMe' | 'hurtFoe' | 'clearFoe' | 'refreshUnits';

export const DEBUG_LABEL: Record<DebugCmd, string> = {
  draw: '카드 1장 뽑기',
  ether: '에테르 최대(10)',
  healMe: '내 리더 체력 +10',
  hurtFoe: '상대 리더 체력 −10',
  clearFoe: '상대 유닛 모두 제거',
  refreshUnits: '내 유닛 다시 공격 가능',
};

export function applyDebug(prev: GameState, me: PlayerId, cmd: DebugCmd): GameState {
  const s = structuredClone(prev);
  const P = s.players[me];
  const F = s.players[me === 0 ? 1 : 0];
  switch (cmd) {
    case 'draw': {
      const c = P.deck.shift();
      if (c && P.hand.length < s.rules.handLimit) P.hand.push(c);
      break;
    }
    case 'ether':
      P.maxEther = Math.max(P.maxEther, 10);
      P.ether = 10;
      break;
    case 'healMe':
      P.hp = Math.min(P.maxHp + 10, P.hp + 10);
      break;
    case 'hurtFoe':
      F.hp -= 10;
      if (F.hp <= 0) s.winner = me;
      break;
    case 'clearFoe':
      F.front = F.front.map(() => null);
      F.back = F.back.map(() => null);
      break;
    case 'refreshUnits':
      for (const u of [...P.front, ...P.back]) {
        if (!u) continue;
        u.attacksUsed = 0;
        u.summonedTurn = -10;
        u.frozenUntil = 0;
      }
      break;
  }
  s.log.push(`🐞 디버그: ${DEBUG_LABEL[cmd]}`);
  return s;
}
