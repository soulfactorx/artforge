// 4.2 태그 사전(축소판). 비슷한 표기를 하나로 모으고, 상위 태그를 붙여 동료 시너지가 실제로 나게 합니다.
const SYNONYMS: Record<string, string> = {
  냥이: '고양이', 고양이사진: '고양이', 새끼고양이: '고양이', 캣: '고양이',
  멍멍이: '강아지', 개: '강아지', 댕댕이: '강아지', 반려견: '강아지',
  바닷가: '바다', 해변: '바다', 파도: '바다',
  나무: '식물', 꽃: '식물', 풀: '식물', 화분: '식물',
  야경: '밤', 밤하늘: '밤', 달: '밤',
  빌딩: '도시', 거리: '도시', 골목: '도시',
  요리: '음식', 디저트: '음식', 간식: '음식', 라멘: '음식', 빵: '음식',
  인물: '사람', 셀카: '사람', 아이: '사람', 소녀: '사람', 소년: '사람',
  구름: '하늘', 노을: '하늘',
  자동차: '탈것', 자전거: '탈것', 기차: '탈것',
  로봇: '기계', 카메라: '기계',
  일러스트: '그림', 낙서: '그림', 스케치: '그림',
};

const PARENT: Record<string, string> = {
  고양이: '동물', 강아지: '동물', 새: '동물', 물고기: '동물', 곰: '동물', 여우: '동물',
};

export function normalizeTag(t: string): string {
  const k = t.replace(/\s+/g, '').replace(/[[\]#]/g, '');
  return SYNONYMS[k] ?? k;
}

/** 최대 3개로 정리. 첫 태그의 상위 태그(예: 고양이 → 동물)는 바로 뒤에 붙여 시너지가 나게 합니다 */
export function normalizeTags(tags: string[]): string[] {
  const out: string[] = [];
  const push = (t: string) => t && !out.includes(t) && out.push(t);
  tags.map(normalizeTag).forEach((t, i) => {
    push(t);
    if (i === 0 && PARENT[t]) push(PARENT[t]);
  });
  return out.slice(0, 3);
}
