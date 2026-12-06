// AI 모델을 부를 때마다 잠깐 뜨는 토큰 사용량 알림
import { useEffect, useState } from 'react';
import { PURPOSE_LABEL, useUsage, type UsageEntry } from '../store/usage';
import { useSettings } from '../store/settings';

export function UsageToast() {
  const { latest } = useUsage();
  const st = useSettings();
  const [shown, setShown] = useState<UsageEntry | null>(null);
  useEffect(() => {
    if (!latest || !st.showTokenToast) return;
    setShown(latest);
    const t = setTimeout(() => setShown(null), 4500);
    return () => clearTimeout(t);
  }, [latest, st.showTokenToast]);
  if (!shown) return null;
  return (
    <div className={`usage-toast ${shown.ok ? '' : 'fail'}`} role="status">
      🔢 {shown.modelLabel} · {PURPOSE_LABEL[shown.purpose]} ·{' '}
      {shown.ok
        ? shown.unknown
          ? '토큰 수 정보 없음'
          : `입력 ${shown.input.toLocaleString()} · 출력 ${shown.output.toLocaleString()} 토큰`
        : '실패'}{' '}
      · {(shown.ms / 1000).toFixed(1)}초
    </div>
  );
}
