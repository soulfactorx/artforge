// 처음 하는 사람을 위한 게임 설명
import { KEYWORD_LABEL, KEYWORD_RULE } from '../engine/labels';
import type { Keyword } from '../engine/types';
import { MUTATOR_IDS, MUTATORS } from '../data/mutators';
import type { Page } from './App';

const TOC: [string, string][] = [
  ['howto-overview', '한눈에 보기'],
  ['howto-start', '처음 시작하기'],
  ['howto-cards', '카드 종류'],
  ['howto-turn', '턴 진행'],
  ['howto-board', '전장과 공격'],
  ['howto-keywords', '키워드'],
  ['howto-effects', '효과 용어'],
  ['howto-deck', '덱 짜기'],
  ['howto-forge', '카드 만들기'],
  ['howto-ai', 'AI 상대·되돌리기'],
  ['howto-rules', '규칙 프리셋'],
  ['howto-controls', '조작법'],
  ['howto-settings', '꾸미기·백업·디버그'],
];

export function HowToPage({ go }: { go: (p: Page) => void }) {
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div className="page guide howto">
      <h2>게임 설명</h2>
      <div className="toc">
        {TOC.map(([id, label]) => (
          <button key={id} className="link" onClick={() => jump(id)}>
            {label}
          </button>
        ))}
      </div>

      <section id="howto-overview">
        <h3>한눈에 보기</h3>
        <p>
          아트포지는 <b>내 사진이나 그림이 카드가 되는</b> 1:1 턴제 카드 배틀입니다. 사진을 올리면 색·밝기·구도·촬영 정보로 카드의 종류, 속성,
          코스트, 능력이 정해지고, 그 카드로 덱을 짜서 AI나 친구와 대전합니다.
        </p>
        <p>
          <b>목표:</b> 상대 리더의 체력(기본 30)을 0으로 만들면 이깁니다. 모든 카드는 같은 <b>예산 공식</b>을 거치므로 “멋진 사진 = 센 카드”가 아닙니다.
          코스트가 높을수록 강하고, 같은 코스트끼리는 힘의 총량이 같습니다. 승부는 덱 구성과 판단으로 갈립니다.
        </p>
      </section>

      <section id="howto-start">
        <h3>처음 시작하기</h3>
        <ol>
          <li>
            사진 없이 바로 해 보기: <button className="link" onClick={() => go('battle')}>대전</button>에서 “AI 대전”과 샘플 덱을 고르고 “대전 시작”을 누르세요.
          </li>
          <li>
            내 카드 만들기: <button className="link" onClick={() => go('forge')}>카드 만들기</button>에 사진을 올리고, 미리보기에서 이름과 그림 위치를 다듬어 저장합니다.
          </li>
          <li>
            덱 짜기: <button className="link" onClick={() => go('decks')}>덱</button>에서 리더를 고르고 카드를 눌러 넣거나 “자동 완성”을 누릅니다.
          </li>
          <li>대전: 내 덱을 골라 AI 대전이나 한 기기에서 번갈아 하는 2인 대전(핫시트)을 합니다.</li>
        </ol>
      </section>

      <section id="howto-cards">
        <h3>카드 종류</h3>
        <table className="kv">
          <tbody>
            <tr>
              <th>캐릭터</th>
              <td>
                전장에 서는 유닛. 사람 사진에서 주로 나옵니다. 언제나 레어 이상이라 효과가 붙고, <b>장비를 장착할 수 있는 유일한 유닛</b>이라 키울수록 강해지는
                “영웅”입니다. 캐릭터 카드는 리더로 등록할 수도 있습니다.
              </td>
            </tr>
            <tr>
              <th>소환수</th>
              <td>
                전장에 서는 유닛. 동물·몬스터·사물 사진에서 나옵니다. 코스트 3 이하는 스탯이 1 더 많고, 토큰(분신)을 불러내는 효과가 자주 붙는 “물량” 담당입니다.
              </td>
            </tr>
            <tr>
              <th>아이템(장비)</th>
              <td>내 캐릭터 하나에게 장착해 공격력·체력을 올려 주고, 붙은 키워드를 그 캐릭터에게 줍니다. 장착할 캐릭터가 전장에 없으면 낼 수 없습니다.</td>
            </tr>
            <tr>
              <th>마법</th>
              <td>내면 효과가 바로 일어나고 사라집니다. 피해, 회복, 드로우, 빙결, 파괴 등.</td>
            </tr>
          </tbody>
        </table>
        <p>
          카드 왼쪽 위 파란 원이 <b>코스트</b>(필요한 에테르), 아래쪽 주황 숫자가 <b>공격력</b>, 초록 숫자가 <b>체력</b>입니다. 장비는 “+2 / +3”처럼 올려 주는 양이 표시됩니다.
        </p>
        <p>
          <b>속성</b>은 화염·해류·숲·광휘·그림자·강철·무색 7가지이고 사진의 주된 색으로 정해집니다. 속성마다 잘하는 일이 다릅니다: 화염은 직접 피해, 해류는 빙결과
          드로우, 숲은 성장과 토큰, 광휘는 회복과 방벽, 그림자는 제거와 잔향, 강철은 방어도와 수호.
        </p>
        <p>
          <b>희귀도</b>(일반·레어·에픽·레전드)는 힘이 아니라 키워드·효과 칸의 수를 정합니다. 레전드는 덱에 1장만 넣을 수 있습니다.
        </p>
      </section>

      <section id="howto-turn">
        <h3>턴 진행</h3>
        <ol>
          <li>시작 손패: 선공 3장, 후공 4장 + <b>여명석</b>(0코스트, 이번 턴 에테르 +1) 1장.</li>
          <li>
            내 턴이 시작되면 <b>에테르</b> 최대치가 1 오르고(최대 10) 모두 채워집니다. 그리고 카드 1장을 뽑습니다.
          </li>
          <li>에테르를 써서 카드를 내고, 유닛으로 공격하고, 리더 스킬(2 에테르, 턴당 1번)을 씁니다. 순서는 자유입니다.</li>
          <li>“턴 종료”를 누르면 상대 차례. 기본 규칙에서는 한 턴에 75초가 주어집니다.</li>
        </ol>
        <p className="muted">
          손패는 최대 10장이라 넘치면 뽑은 카드가 사라집니다. 덱이 다 떨어지면 뽑을 때마다 1, 2, 3… 점점 큰 피해를 받습니다.
        </p>
      </section>

      <section id="howto-board">
        <h3>전장과 공격</h3>
        <ul>
          <li>
            내 전장은 <b>전열 3칸 + 후열 3칸</b>입니다. 유닛을 낼 때 칸을 고릅니다.
          </li>
          <li>
            상대 <b>전열에 유닛이 있으면</b> 근접 공격으로는 상대 후열 유닛과 리더를 칠 수 없습니다. 먼저 전열을 뚫어야 합니다.
          </li>
          <li>후열 유닛은 공격하지 못합니다. 단, <b>원거리</b> 유닛은 후열에서도 아무나 공격하고 반격도 받지 않습니다.</li>
          <li>공격하면 서로 공격력만큼 피해를 주고받습니다. 체력이 0이 되면 쓰러집니다.</li>
          <li>새로 낸 유닛은 다음 턴부터 공격할 수 있습니다(돌격·기습은 예외).</li>
          <li>1 에테르를 내면 유닛을 다른 열의 빈칸으로 옮길 수 있습니다. 옮긴 턴에는 공격할 수 없습니다.</li>
        </ul>
      </section>

      <section id="howto-keywords">
        <h3>키워드</h3>
        <table className="kv">
          <tbody>
            {(Object.keys(KEYWORD_LABEL) as Keyword[]).map((k) => (
              <tr key={k}>
                <th>{KEYWORD_LABEL[k]}</th>
                <td>{KEYWORD_RULE[k]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section id="howto-effects">
        <h3>효과 용어</h3>
        <table className="kv">
          <tbody>
            <tr><th>등장</th><td>이 카드를 낼 때 일어납니다.</td></tr>
            <tr><th>잔향</th><td>이 유닛이 쓰러질 때 일어납니다.</td></tr>
            <tr><th>내 턴 시작 / 종료</th><td>이 유닛이 전장에 있는 동안 내 턴 시작 또는 끝마다 일어납니다.</td></tr>
            <tr><th>동료[태그]</th><td>같은 태그(예: [고양이], [밤])를 가진 다른 아군 유닛이 전장에 있을 때만 일어납니다. 비슷한 사진끼리 모으면 강해집니다.</td></tr>
            <tr><th>토큰(분신)</th><td>효과로 불려 나온 작은 유닛. 손패로 되돌리면 사라집니다.</td></tr>
            <tr><th>빙결</th><td>얼린 유닛은 다음 턴에 공격할 수 없습니다.</td></tr>
            <tr><th>방어도</th><td>리더가 받는 피해를 먼저 막아 줍니다.</td></tr>
          </tbody>
        </table>
      </section>

      <section id="howto-deck">
        <h3>덱 짜기</h3>
        <ul>
          <li>덱은 30장, 같은 카드는 2장까지(레전드는 1장).</li>
          <li>
            <b>리더</b>를 고르면 리더 속성 + 고른 <b>보조 속성</b> 1개 + 무색 카드만 넣을 수 있습니다. 리더마다 스킬이 다릅니다.
          </li>
          <li>낮은 코스트 유닛을 넉넉히 넣어야 초반에 밀리지 않습니다. 덱 편집 화면의 코스트 곡선과 경고를 참고하세요.</li>
          <li>검색과 카테고리·속성·코스트 필터로 원하는 카드를 빨리 찾을 수 있고, “자동 완성”이 남은 칸을 채워 줍니다.</li>
          <li>덱 코드를 복사해 친구에게 주거나 받아 올 수 있습니다.</li>
        </ul>
      </section>

      <section id="howto-forge">
        <h3>카드 만들기</h3>
        <ul>
          <li>
            <b>공식 모드</b>(AI 없음): 사진의 색, 밝기, 선명도, 구도와 촬영 정보(셔터 속도, 렌즈, 플래시, 시간 등)를 공식에 넣어 카드를 만듭니다. 같은 사진은
            언제나 같은 카드가 됩니다.
          </li>
          <li>
            <b>AI 비전 모드</b>: <button className="link" onClick={() => go('models')}>AI 모델</button>에 등록한 비전 모델이 사진 내용을 보고 이름과 종류를
            더 그럴듯하게 정합니다. 능력치는 똑같이 예산 공식을 거칩니다.
          </li>
          <li>미리보기에서 이름, 카테고리, 코스트(±2), 공격↔체력 배분, 키워드, 그림 자르기를 바꿀 수 있습니다. 저장한 뒤에도 컬렉션에서 “카드 고치기”로 다시 바꿀 수 있습니다.</li>
          <li>사진은 서버로 올라가지 않고 이 기기 안에만 저장됩니다. 위치(GPS) 좌표는 저장하지 않습니다.</li>
        </ul>
        <p>
          공식이 정확히 어떻게 계산되는지는 <button className="link" onClick={() => go('guide')}>공식 안내</button>에 있습니다.
        </p>
      </section>

      <section id="howto-ai">
        <h3>AI 상대와 되돌리기</h3>
        <ul>
          <li>
            <b>플레이어:</b> 열혈 꼬마 대장, 도박사 고양이 등 프리셋 8명과 내가 만든 플레이어 중에서 고르거나 랜덤으로 만납니다. 플레이어마다 말투, 대사, 쓰는 덱이 다릅니다.
            <button className="link" onClick={() => go('players')}>플레이어</button> 화면에서 새로 만들고, 파일로 내보내 친구에게 주거나 친구가 만든 플레이어를 가져올 수 있습니다(덱과 카드 그림까지 함께).
          </li>
          <li>
            <b>플레이 유형:</b> 균형형, 공격형(리더 얼굴 우선), 수비형(보드 정리·체력 관리), 콤보형(같은 태그 모으기), 도박형(비싼 카드·한 방). 성격에 맞게 두거나 따로 지정할 수 있습니다.
          </li>
          <li>
            <b>난이도:</b> 쉬움은 자주 실수하고, 보통은 가끔 흔들리고, 어려움은 매 수마다 가장 좋은 수를 고릅니다.
          </li>
          <li>
            <b>두뇌:</b> 기본 AI는 무료로 바로 둡니다. <button className="link" onClick={() => go('models')}>AI 모델</button>을 등록했다면 그 모델이 매 수마다 판을 보고
            가능한 행동 중 하나를 고르며 성격대로 말합니다. 한 수에 몇 초씩 걸리고 사용료가 들며, 응답이 없거나 이상하면 그 수는 기본 AI가 대신 둡니다.
          </li>
          <li>
            <b>되돌리기:</b> 대전 설정에서 “되돌리기 허용”을 켜면 ↶로 방금 한 수를, “지난 턴으로”로 내 지난 턴 시작으로 돌아갈 수 있습니다. 판 전체를 그대로 저장해 두는
            방식이라 다시 해도 같은 카드를 뽑고 무작위 결과도 같습니다.
          </li>
        </ul>
      </section>

      <section id="howto-rules">
        <h3>규칙 프리셋</h3>
        <p>
          <button className="link" onClick={() => go('rules')}>규칙</button>에서 스탠다드 외에 짧은 스피드 배틀, 거인의 땅, 하이랜더 같은 공식 프리셋을 고르거나 숫자를
          바꿔 나만의 규칙을 만들 수 있습니다. 대전을 시작할 때 프리셋을 고릅니다.
        </p>
        <p>일부 프리셋에는 판을 뒤흔드는 <b>변이 규칙</b>이 켜져 있습니다.</p>
        <table className="kv">
          <tbody>
            {MUTATOR_IDS.map((m) => (
              <tr key={m}>
                <th>{MUTATORS[m].name}</th>
                <td>{MUTATORS[m].rule}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section id="howto-controls">
        <h3>조작법</h3>
        <ul>
          <li><b>카드 내기:</b> 손패의 카드를 누르고, 놓을 칸(유닛)이나 대상(마법·장비)을 누릅니다.</li>
          <li><b>공격:</b> 초록 테두리로 빛나는 내 유닛을 누르고, 빨간 테두리가 된 상대 유닛이나 리더를 누릅니다.</li>
          <li><b>이동:</b> 내 유닛을 누른 뒤 “이동”이라고 표시된 빈칸을 누릅니다(1 에테르).</li>
          <li><b>리더 스킬:</b> 내 리더 옆 스킬 버튼을 누릅니다.</li>
          <li>PC에서는 카드에 마우스를 올리면 키워드와 효과 설명이 나옵니다. 키워드 뜻은 이 페이지의 키워드 표를 참고하세요.</li>
        </ul>
      </section>

      <section id="howto-settings">
        <h3>꾸미기·백업·디버그</h3>
        <ul>
          <li>
            <b>배경:</b> <button className="link" onClick={() => go('settings')}>설정</button>에서 대전 배경 프리셋(별밤, 숲속 빈터, 깊은 바다 등)을 고르거나 내 그림을 올릴 수 있어요. 대전 시작 화면에서도 바꿀 수 있습니다.
          </li>
          <li>
            <b>이펙트·효과음:</b> 공격하면 카드 종류에 따라 베기(캐릭터)·할퀴기(소환수)·충격(토큰) 이펙트와 소리가 나고, 주문은 속성에 맞는 효과(불꽃, 얼음, 치유, 빛, 어둠…)가 나옵니다. 피해 숫자, 맞은 카드 번쩍임,
            큰 피해(5 이상)의 화면 흔들림도 있어요. 컬렉션에서 카드를 눌러 카드마다 이펙트와 소리를 바꿀 수 있고, 설정에서 세기·음량을 조절하거나 끌 수 있습니다.
          </li>
          <li>
            <b>전체 백업:</b> 설정의 “전체 게임 세트 내보내기”로 내 카드·덱·규칙·리더·플레이어·카드 이펙트·배경·설정을 한 파일로 저장하고, 다른 기기에서 “가져오기”로 합치거나 통째로 바꿀 수 있어요. API 키는 들어가지 않습니다.
          </li>
          <li>
            <b>토큰 사용량:</b> AI 모델을 쓸 때마다 화면 위쪽에 입력·출력 토큰이 잠깐 표시되고, <button className="link" onClick={() => go('models')}>AI 모델</button> 화면 아래에서 일자·시간·용도·모델별 합계와 전체 기록(CSV)을 볼 수 있어요.
          </li>
          <li>
            <b>디버그 모드:</b> 설정에서 켜면 대전 화면에 덱 다음 카드, 상대 손패, AI가 매긴 수 점수, 카드 뽑기·에테르 채우기 같은 치트와 상태 JSON이 나옵니다. 규칙을 시험하거나 AI를 살펴볼 때 쓰세요.
          </li>
        </ul>
      </section>
    </div>
  );
}
