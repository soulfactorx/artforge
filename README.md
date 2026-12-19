# 아트포지 (ArtForge) · 3인 지휘전

내 사진이 캐릭터가 되는 오픈소스 심리전 카드 배틀입니다.
사진 3장이 무대에 서고, 매 라운드 캐릭터마다 명령을 **몰래** 정해 동시에 공개합니다. 승패는 카드가 얼마나 센지가 아니라 상대의 수를 얼마나 잘 읽었는지로 갈립니다.

- **같은 예산 규칙**: 모든 캐릭터는 HP 10, POW 2, SPD 1에서 시작해 9포인트를 나눠 받습니다(HP +2 = 1포인트, SPD +1 = 1포인트에 HP +1 덤, POW +1 = 2포인트). 사진은 포인트를 어디에 쓸지(탱커, 속도형, 한방형)만 정합니다.
- **AI 없이도 동작**: 사진의 색, 밝기, 구도, 선명도, EXIF 촬영일로 속성·역할·스탯 모양·인연 태그를 정합니다. 같은 사진이면 언제나 같은 캐릭터가 나옵니다.
- **원하는 비전 모델 등록**: Anthropic Claude, OpenAI 호환 API, Google Gemini, 로컬 Ollama. AI는 사진을 해석만 하고, 스탯 총합은 언제나 같습니다.

**바로 플레이:** https://soulfactorx.github.io/artforge/ (휴대폰·PC에서 '홈 화면에 추가' 또는 '앱 설치'로 PWA 앱처럼 쓸 수 있고, 한 번 연 뒤에는 오프라인에서도 동작합니다.)

> v0.30에서 게임을 처음부터 다시 만들었습니다. 예전 카드 배틀(하스스톤형 대전, 한 장 대결, 진형 대전, 모험)은 git 기록(v0.29.1, `aa6671c`)에 남아 있고, 예전 버전에서 만든 사진 카드는 처음 실행할 때 새 캐릭터로 자동으로 옮겨집니다.

## 빠른 시작

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 규칙 엔진·캐릭터 생성 테스트
npm run build      # dist/ 에 정적 파일 생성
N=600 npx vitest run scripts/balance.test.ts --silent=false   # 밸런스 리포트(AI끼리 자동 대전)
```

Node.js 20 이상이 필요합니다.

## 규칙 요약

| 단계 | 내용 |
|---|---|
| 팀 | 캐릭터 6명. 서로 상대 팀을 보고 1명씩 밴, 남은 5명 중 4명 출전(무대 3칸 + 대기석 1) |
| 명령 | 무대 위 캐릭터마다 ⚔ 공격 · 🛡 막기(자신 또는 이웃) · ✦ 집중(기세 +2, 다음 공격 +3, 공격할 때까지 유지) · ★ 필살기(기세 소모) · ↔ 교대(등장기) |
| 해결 | 교대·등장기 → 막기·집중·즉시 필살기 → 공격과 필살기를 SPD 높은 순(같으면 동시) → 정리 |
| 고유 특성 | 사진마다 조건(처음 등장, 처치, 피격, 각성 등 10가지) × 효과(기세, 회복, 피해, 힘, 보호막 등 7가지). 센 특성은 스탯 포인트 0~2를 씀 (`src/game/traits.ts`, `scripts/traits.test.ts`) |
| 역할 | 돌격(집중한 적에게 +2) · 수호(막기 성공 시 POW만큼 반격) · 책략(집중 시 기세 +3) |
| 보너스 | 상성 +1, 연계(같은 적 두 번째 공격) +1, 인연(같은 태그 이웃) +2, 각성(HP 절반 이하: POW +1, 필살기 -1), 배수진(한 명만 더 쓰러지면 지는 편 공격 +2), 8라운드부터 클라이맥스 +1 |
| 승리 | 상대 3명을 먼저 쓰러뜨리기. 12라운드가 끝나면 남은 HP 합 |

필살기는 12종(기세 3~5)이고, 쓰러질 때 기세 +2와 배수진으로 지는 쪽에 역전 기회가 생깁니다.

대전 화면은 스크롤 없이 한 화면에 들어오고, 명령을 고르면 예상 피해(상대가 막을 때 포함), 처치 여부, 내 캐릭터가 받을 수 있는 최대 피해(⚠)를 미리 보여 줍니다. 초보자용 상황 힌트와 첫 대전 안내도 있습니다(☰ 메뉴에서 끄고 켤 수 있음).

## 밸런스

AI끼리 자동 대전으로 확인합니다(`scripts/balance.test.ts`, 보통 AI끼리 600판 기준). 필살기별 승률은 캐릭터마다 필살기를 무작위로 다시 붙여서 캐릭터 스탯의 영향을 뺀 값입니다(`scripts/skills.test.ts`, 3,000판).

| 지표 | 결과 |
|---|---|
| 보통 AI vs 쉬움 AI | 95% 승 (실력이 승패를 가름) |
| 어려움 AI vs 보통 AI | 73% 승 |
| 역할별 승률 | 49~51% |
| 필살기별 승률 | 47~53% (v0.40: 45~59%) |
| 스탯 모양별 승률 | 49~51% |
| 역전승(쓰러진 수로 뒤지다 이김) | 약 29% (v0.40: 약 24%) |
| 평균 라운드 | 약 7.8 |
| 집중을 쓰는 AI vs 집중을 안 쓰는 AI | 50~56% (v0.31: 44%, `scripts/focus.test.ts`) |

## AI 비전 모델 고르기

앱의 '설정' 화면에서 등록하고 '연결 테스트'로 확인할 수 있습니다.

1. **이미지 입력(비전, 멀티모달)을 지원하는 모델**이어야 합니다.
2. **JSON 출력**(구조화 출력 또는 JSON 모드)을 지원하면 좋습니다. 지원하지 않아도 앱이 응답을 검증하고, 실패하면 한 번 다시 요청하고, 그래도 안 되면 공식으로 만든 캐릭터가 남습니다.
3. 이름과 소개를 한국어로 쓰므로 한국어를 잘하는 모델이 좋습니다.
4. 브라우저에서 직접 호출하므로 서비스가 CORS를 허용해야 합니다. Ollama는 `OLLAMA_ORIGINS` 설정이 필요합니다.

| 상황 | 추천 |
|---|---|
| 품질 우선 | Claude(예: `claude-opus-5-5`, 저렴하게는 `claude-haiku-5-5`), OpenAI·Google의 최신 비전 모델 |
| 비용 우선 | 각 회사의 소형·고속 비전 모델(Haiku, Flash, mini 계열) |
| 무료·오프라인 | Ollama 로컬 비전 모델(qwen2.5vl, llama3.2-vision, gemma3, llava 등) |

API 키는 사용자의 브라우저(localStorage)에만 저장되고 해당 서비스로만 전송됩니다. 여러 사람이 쓰는 공개 배포에서는 키를 서버 쪽 프록시에 두는 방식을 권장합니다.

## 개인정보

- 사진과 캐릭터는 모두 기기 안(IndexedDB)에만 저장됩니다. 서버로 보내지 않습니다(AI 비전 모드에서 사용자가 등록한 모델로 보내는 경우만 예외).
- 캐릭터 그림은 캔버스로 다시 인코딩해 EXIF가 제거됩니다.
- GPS 좌표는 저장하지 않습니다.

## 프로젝트 구조

```
src/
  game/       규칙 엔진 (DOM 의존 없음)
    types.ts      캐릭터 타입
    hero.ts       같은 예산 규칙, 역할·속성
    skills.ts     필살기 12종
    battle.ts     라운드 해결(순수 함수)
    ai.ts         AI 상대(후보 수 × 상대 예측 탐색, 습관 읽기)
    predict.ts    명령 예상치(엔진으로 미리 돌려 보기)
    hints.ts      초보자 힌트
    samples.ts    샘플 캐릭터 24명
    sim.ts        자동 대전 시뮬레이션
  forge/      사진 → 캐릭터 (공식, 비전 모델 결과 섞기)
  analysis/   AI 없는 이미지 분석 (픽셀 특성, EXIF)
  vision/     플러그형 비전 모델
  store/      로컬 저장소 (IndexedDB, localStorage)
  ui/         React 화면
tests/        Vitest
scripts/      밸런스 리포트
```

## 배포 (GitHub Pages + PWA)

`main`에 푸시하면 [`.github/workflows/pages.yml`](.github/workflows/pages.yml)이 테스트 → 빌드(`BASE_PATH=/저장소이름/`) → GitHub Pages 배포를 합니다. 포크했다면 저장소 Settings → Pages → Source를 **GitHub Actions**로 바꾸면 됩니다.

PWA는 [vite-plugin-pwa](https://vite-pwa-org.netlify.app/)로 매니페스트와 서비스워커를 만들며, 새 버전이 배포되면 자동으로 갱신됩니다. 비전 모델 API 호출은 캐시하지 않습니다.

## 모바일·데스크톱으로 확장하기

빌드 결과(`dist/`)는 상대 경로(`base: './'`)를 쓰는 정적 파일이라 그대로 감쌀 수 있습니다.

- **모바일(iOS/Android)**: [Capacitor](https://capacitorjs.com/) — `npm i @capacitor/core @capacitor/cli && npx cap init ArtForge app.artforge --web-dir dist`, 이후 `npx cap add android` / `ios`. 사진첩 연동은 Camera 플러그인으로 추가합니다.
- **데스크톱(Windows/macOS/Linux)**: [Tauri](https://tauri.app/) — `npm create tauri-app` 대신 기존 프로젝트에 `npx tauri init`(frontendDist: `../dist`, devUrl: `http://localhost:5173`). 데스크톱에서는 CORS 제약 없이 비전 API를 부를 수 있도록 Tauri HTTP 플러그인으로 바꿀 수 있습니다.

## 기여

이슈와 PR을 환영합니다. 규칙을 바꿀 때는 `npm test`와 밸런스 리포트로 역할·필살기·스탯 모양별 승률이 45~55% 안에 있는지 확인해 주세요. 밸런스 패치는 개별 캐릭터가 아니라 `src/game/hero.ts`의 포인트 가격이나 `src/game/skills.ts`의 필살기 수치를 고치는 방식입니다.

## 라이선스

[GNU Affero General Public License v3.0 or later](LICENSE) (AGPL-3.0-or-later).

이 프로그램을 수정해 네트워크 서비스로 제공하는 경우, AGPL 제13조에 따라 그 서비스를 이용하는 사용자에게 수정된 소스 코드를 제공해야 합니다.

Copyright (C) 2026 soulfactorx and ArtForge contributors.
