// 기본 프리셋에서는 뺐지만 규칙 편집기로 만들 수 있는 규칙들(룰 모듈·코스트 보정·변이 규칙 기능 테스트용)
import { STANDARD_RULES } from '../src/data/presets';
import { defaultModule, MULT_TABLES, type ModuleConfig, type ModuleId } from '../src/engine/modules';
import type { Rules } from '../src/engine/types';

const mod = (id: ModuleId, over: Partial<ModuleConfig> = {}): ModuleConfig => ({ ...defaultModule(id), ...over });
const R = (over: Partial<Rules>): Rules => ({ ...STANDARD_RULES, ...over });

export const CUSTOM_RULES = {
  diceArena: R({ modules: [mod('initiative'), mod('combat-dice'), mod('luck-token')] }),
  fateDuel: R({
    modules: [
      mod('duel', { dice: '2d20', read: { type: 'high' }, table: [{ min: -99, max: -6, effect: { kind: 'damage', value: -2 }, label: '완벽한 방어' }, { min: -5, max: -1, effect: { kind: 'damage', value: -1 }, label: '막힘' }, { min: 0, max: 5, effect: null, label: '접전' }, { min: 6, max: 99, effect: { kind: 'damage', value: 2 }, label: '일격' }] }),
      mod('no-counter'),
    ],
  }),
  upsetArena: R({ modules: [mod('mult-dice', { mode: 'dramatic', table: structuredClone(MULT_TABLES.dramatic), comeback: 'strong' })] }),
  elementDice: R({
    enforceElements: false,
    modules: [
      mod('combat-dice', { dice: '2d[el-fire]', read: { type: 'symbol', symbol: 'sword' }, table: [{ min: 0, max: 0, effect: { kind: 'damage', value: -1 }, label: '헛손질' }, { min: 1, max: 1, effect: null }, { min: 2, max: 2, effect: { kind: 'damage', value: 2 }, label: '쌍검' }] }),
      mod('dice-draw'),
    ],
  }),
  magicSchool: R({ maxUnits: 10, costMod: { spell: -1 }, handLimit: 12 }),
  monsterPark: R({ bannedCategories: ['character'], frontSlots: 4, costMod: { spell: 1 } }),
  chaos: R({ chaosEvery: 3 }),
  smallGiants: R({ mutators: ['smallGiants'] }),
} satisfies Record<string, Rules>;
