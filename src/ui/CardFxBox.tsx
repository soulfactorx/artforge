// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef } from 'react';
import { ELEMENT_COLOR } from '../engine/labels';
import type { Card } from '../engine/types';
import { defaultFx, resolveFx } from '../fx/battleFx';
import { burst, EFFECT_IDS, EFFECT_LABEL } from '../fx/effects';
import { playSound, SOUND_IDS, SOUND_LABEL } from '../fx/sound';
import { useSettings } from '../store/settings';
import { actions, useApp } from '../store/store';

/** 카드별 이펙트·사운드 고르기(샘플 카드도 가능, 이 기기에만 저장) */
export function CardFxBox({ card }: { card: Card }) {
  const app = useApp();
  const st = useSettings();
  const ref = useRef<HTMLDivElement>(null);
  const custom = app.cardFx[card.id] ?? {};
  const def = defaultFx(card);
  const fx = resolveFx(card, app.cardFx);
  const unit = card.category === 'character' || card.category === 'beast';
  const set = (patch: { effect?: string; sound?: string }) => {
    const next = { ...custom, ...patch };
    if (!next.effect) delete next.effect;
    if (!next.sound) delete next.sound;
    actions.setCardFx(card.id, next);
  };
  const preview = () => {
    const shown = ref.current?.closest('.modal')?.querySelector('.card');
    const r = (shown ?? ref.current)!.getBoundingClientRect();
    burst(fx.effect, r.left + r.width / 2, r.top + r.height / 2, ELEMENT_COLOR[card.element], st.fxIntensity);
    playSound(fx.sound, st.volume);
  };
  return (
    <div className="box card-fx" ref={ref}>
      <b>이펙트·사운드</b>
      <p className="muted small">{unit ? '이 카드가 공격할 때' : card.category === 'spell' ? '이 주문을 쓸 때' : '이 장비를 붙일 때'} 나오는 연출이에요. 기본값은 카드 종류·속성에 따라 정해집니다.</p>
      <div className="row wrap">
        <label>
          이펙트
          <select value={custom.effect ?? ''} onChange={(e) => set({ effect: e.target.value })}>
            <option value="">기본 ({EFFECT_LABEL[def.effect]})</option>
            {EFFECT_IDS.map((id) => (
              <option key={id} value={id}>
                {EFFECT_LABEL[id]}
              </option>
            ))}
          </select>
        </label>
        <label>
          사운드
          <select value={custom.sound ?? ''} onChange={(e) => set({ sound: e.target.value })}>
            <option value="">기본 ({SOUND_LABEL[def.sound]})</option>
            {SOUND_IDS.map((id) => (
              <option key={id} value={id}>
                {SOUND_LABEL[id]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row">
        <button onClick={preview}>▶ 미리보기</button>
        {(custom.effect || custom.sound) && <button onClick={() => actions.setCardFx(card.id, null)}>기본으로</button>}
      </div>
      {unit && <p className="muted small">소환할 때는 반짝임과 소환음이 나오고, 직접 고르면 고른 것이 나와요.</p>}
    </div>
  );
}
