# 아트포지 (ArtForge)

내 사진과 그림을 카드로 만들어 1:1 턴제 카드 배틀을 하는 오픈소스 게임입니다.
모든 카드는 같은 **스탯 예산 공식**을 거치므로, 어떤 사진이든 같은 코스트면 같은 총 가치를 가집니다. 이기는 건 좋은 사진이 아니라 좋은 덱과 판단입니다.

- **AI 없이도 동작**: 픽셀 분석(색상, 밝기, 채도, 대비, 경계, 구도)과 파일·EXIF 메타정보(해상도, 파일 크기, 촬영 시각, 카메라, 셔터, 초점거리, 플래시, GPS 유무)를 공식으로 카드 정보로 바꿉니다.
- **원하는 비전 모델을 플러그인처럼 등록**: Anthropic Claude, OpenAI 호환 API(OpenAI, OpenRouter, LM Studio, vLLM 등), Google Gemini, 로컬 Ollama. AI는 이미지 해석만 하고 수치는 항상 규칙 엔진이 정합니다.
- **웹 우선, 멀티플랫폼 확장**: TypeScript + React + Vite 정적 웹앱. 같은 빌드를 Capacitor(iOS/Android)와 Tauri(Windows/macOS/Linux)로 감쌀 수 있게 만들었습니다.

**바로 플레이:** https://soulfactorx.github.io/artforge/ (설치 없이 브라우저에서. 휴대폰·PC에서 '홈 화면에 추가' 또는 '앱 설치'로 PWA 앱처럼 쓸 수 있고, 한 번 연 뒤에는 오프라인에서도 동작합니다.)

## 빠른 시작

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 규칙 엔진·분석 테스트 (AI끼리 100판 시뮬레이션 포함)
npm run build      # dist/ 에 정적 파일 생성
```

Node.js 20 이상이 필요합니다.

## MVP에 들어 있는 것

| 영역 | 내용 |
|---|---|
| 카드 만들기 | 한 번에 최대 10장 업로드, 공식 모드 / AI 비전 모드, 미리보기 편집(이름·플레이버·카테고리·코스트 ±2·공격↔체력 배분·키워드 후보), 생성 근거 리포트 |
| 카드 | 카테고리 4종(캐릭터, 소환수, 아이템(장비), 마법), 속성 7종, 키워드 8종(수호, 돌격, 기습, 원거리, 방벽, 흡수, 위장, 성장), 효과 트리거(등장, 잔향) + 동료[태그] 조건, 희귀도 4단계 |
| 샘플 | 샘플 카드 118장, 샘플 리더 6명 (모두 예산 공식으로 계산), 미리 만든 샘플 덱 14종(복사해서 편집 가능) |
| 덱 | 리더 + 보조 속성 + 무색 제한, 장수 제한(같은 원본 이미지는 지각 해시로 같은 카드 취급), 코스트 곡선, 태그 대시보드, 자동 완성, 덱 코드 |
| 규칙 | 공식 프리셋 16종(스탠다드, 입문 연습, 스피드 배틀, 서든 데스, 앨범 대전, 하이랜더, 몬스터 파크, 마법 학교, 거인의 땅, 혼돈의 아레나, 작은 거인들, 뒤바뀜 세상, 드로우 축제, 마지막 빛, 유리 대포, 풍요의 샘) + 룰 편집기(숫자, 카테고리 금지·코스트 보정, 변이 규칙 7종) |
| 대전 | 전열 3칸 + 후열 3칸 보드, AI 대전(난이도 1), 핫시트 2인, 턴 타이머, 리더 스킬, 여명석 |
| 리더 | 내 캐릭터 카드로 리더 만들기(속성별 스킬 후보 3개 중 선택) |

다음 단계: 온라인 친구 대전(방 코드, 대전 서버), 필드·유물 카드, 보스 레이드, 포지 드래프트, 모바일·데스크톱 패키징.

## 카드가 만들어지는 방식

```
이미지 ─┬─ 픽셀 분석 (256px로 축소) ──┐
        ├─ 파일·EXIF 메타정보 ────────┼─▶ 카드 특성(CardTraits) ─▶ 카드 설계 엔진 + 밸런서 ─▶ 카드
        └─ (선택) AI 비전 모델 JSON ──┘    카테고리·속성·존재감·        예산 2c+1을 정확히 나눔
                                           공격 성향·독특함·키워드
                                           후보·태그·이름
```

- **예산 공식**: 코스트 `c`의 예산은 `2c + 1`. 유닛은 `공격 + 체력 + 키워드 비용 + Σ(효과 가치 × 조건 배율) = 예산`. 자세한 단가표는 앱의 '공식 안내' 화면과 [`src/engine/budget.ts`](src/engine/budget.ts)에 있습니다.
- **공식 모드 공식**: [`src/analysis/formula.ts`](src/analysis/formula.ts). 예) 코스트 = `1 + round(존재감 × 7)`, 존재감 = `0.45×가운데 집중 + 0.25×대비 + 0.15×원본 해상도 + 0.15×디테일(파일 크기 ÷ 픽셀 수)`. 빠른 셔터는 돌격, 망원은 원거리, 플래시는 방벽, 촬영 시각·ISO는 [밤] 태그, GPS 유무는 [여행] 태그가 됩니다.
- **결정론**: 지각 해시(dHash)를 시드로 쓰므로 같은 사진은 언제나 같은 카드가 됩니다.

## AI 비전 모델 고르기

앱의 'AI 모델' 화면에서 등록하고 '연결 테스트'로 확인할 수 있습니다.

1. **이미지 입력(비전, 멀티모달)을 지원하는 모델**이어야 합니다.
2. **JSON 출력**(구조화 출력 또는 JSON 모드)을 지원하면 좋습니다. 지원하지 않아도 앱이 응답을 검증하고, 실패하면 한 번 다시 요청한 뒤 공식 모드로 대신 만듭니다.
3. 이름과 플레이버를 한국어로 쓰므로 한국어를 잘하는 모델이 좋습니다.
4. 브라우저에서 직접 호출하므로 서비스가 CORS를 허용해야 합니다. Ollama는 `OLLAMA_ORIGINS` 설정이 필요합니다.

| 상황 | 추천 |
|---|---|
| 품질 우선 | Claude(예: `claude-opus-5-5`, 저렴하게는 `claude-haiku-5-5`), OpenAI·Google의 최신 비전 모델 |
| 비용 우선 | 각 회사의 소형·고속 비전 모델(Haiku, Flash, mini 계열) |
| 무료·오프라인 | Ollama 로컬 비전 모델(qwen2.5vl, llama3.2-vision, gemma3, llava 등) |

API 키는 사용자의 브라우저(localStorage)에만 저장되고 해당 서비스로만 전송됩니다. 여러 사람이 쓰는 공개 배포에서는 키를 서버 쪽 프록시에 두는 방식을 권장합니다.

## 개인정보

- 이미지와 카드는 모두 기기 안(IndexedDB)에만 저장됩니다. 서버로 보내지 않습니다(AI 비전 모드에서 사용자가 등록한 모델로 보내는 경우만 예외).
- 카드 썸네일은 캔버스로 다시 인코딩해 EXIF가 제거됩니다.
- GPS 좌표는 저장하지 않고 '있음/없음'과 고도(산 태그 판정)만 씁니다.

## 프로젝트 구조

```
src/
  engine/     규칙 엔진 (DOM 의존 없음: 웹·모바일·데스크톱·서버에서 재사용)
    types.ts      카드·효과 DSL·규칙 타입
    budget.ts     스탯 예산 공식과 밸런서
    designer.ts   카드 특성 → 카드
    game.ts       턴 진행, 전투, 효과 해석, 승패 (결정론적)
    ai.ts         AI 대전 상대
    deck.ts       덱 검증, 자동 완성, 덱 코드
  analysis/   AI 없는 이미지 분석 (픽셀 특성, EXIF, 공식)
  vision/     플러그형 비전 모델 (스키마, 공급자, 결과 병합)
  data/       샘플 카드·리더, 프리셋, 태그 사전
  store/      로컬 저장소 (IndexedDB, localStorage)
  ui/         React 화면
tests/        Vitest
```

## 배포 (GitHub Pages + PWA)

`main`에 푸시하면 [`.github/workflows/pages.yml`](.github/workflows/pages.yml)이 테스트 → 빌드(`BASE_PATH=/저장소이름/`) → GitHub Pages 배포를 합니다. 포크했다면 저장소 Settings → Pages → Source를 **GitHub Actions**로 바꾸면 됩니다.

PWA는 [vite-plugin-pwa](https://vite-pwa-org.netlify.app/)로 매니페스트와 서비스워커를 만들며, 새 버전이 배포되면 자동으로 갱신됩니다. 비전 모델 API 호출은 캐시하지 않습니다.

## 모바일·데스크톱으로 확장하기

빌드 결과(`dist/`)는 상대 경로(`base: './'`)를 쓰는 정적 파일이라 그대로 감쌀 수 있습니다.

- **모바일(iOS/Android)**: [Capacitor](https://capacitorjs.com/) — `npm i @capacitor/core @capacitor/cli && npx cap init ArtForge app.artforge --web-dir dist`, 이후 `npx cap add android` / `ios`. 사진첩 연동은 Camera 플러그인으로 추가합니다.
- **데스크톱(Windows/macOS/Linux)**: [Tauri](https://tauri.app/) — `npm create tauri-app` 대신 기존 프로젝트에 `npx tauri init`(frontendDist: `../dist`, devUrl: `http://localhost:5173`). 데스크톱에서는 CORS 제약 없이 비전 API를 부를 수 있도록 Tauri HTTP 플러그인으로 바꿀 수 있습니다.

## 기여

이슈와 PR을 환영합니다. 규칙 엔진을 바꿀 때는 `npm test`로 예산 검산과 AI 시뮬레이션이 통과하는지 확인해 주세요. 밸런스 패치는 개별 카드가 아니라 `src/engine/budget.ts`의 단가표를 고치는 방식입니다.

## 라이선스

[GNU Affero General Public License v3.0 or later](LICENSE) (AGPL-3.0-or-later).

이 프로그램을 수정해 네트워크 서비스로 제공하는 경우, AGPL 제13조에 따라 그 서비스를 이용하는 사용자에게 수정된 소스 코드를 제공해야 합니다.

Copyright (C) 2026 soulfactorx and ArtForge contributors.
