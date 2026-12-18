# 그린톡 (GreenTalk)

수업 주제 **"기업은 환경과 이윤 중 무엇을 우선해야 할까요?"** 의 3~5차시를 돕는 웹앱입니다.

- **AI 토론**: 학생이 입장(환경 보호 / 이윤 추구)을 고르고 **한국어로** 주장·근거를 말하면, 고양이 AI '모모'가 반대 입장에서 되묻고 **근거 충분 / 근거 불충분**을 판정합니다. 판정은 6개 항목 루브릭(객관성·신뢰성·관련성·충분성·논리적 타당성·균형성, 항목당 2/1/0점, 총 12점)으로 Gemini가 채점하고, 최종 판정은 서버가 계산합니다: 10~12 **근거 충분함**, 7~9 **부분적으로 충분함**, 0~6 **근거 불충분함** (신뢰성 또는 관련성이 0점이면 충분함 불가). 교사는 쪽지함 팀 카드에서 학생별 항목 점수를 봅니다. 루브릭은 수업용으로 IPCC/NGSS 원칙을 참고해 만든 것으로 공식 기준이 아닙니다. 키 없는 데모 모드는 근거 표현(통계·출처·사례·인과 표현 등)을 규칙으로 점수화합니다. `+` 버튼에서 *전체 대화문 돌아보기*, *요약 대화문 보기*를 볼 수 있습니다.
- **역할극 대본**: `인물 이름 : 대사` 줄을 Enter로 추가하고, **피드백**을 누르면 오른쪽에 AI 피드백(문법·어휘)이 나타납니다. 틀린 문장마다 **힌트(3단계) / 내 글 유지 / 확인**.
- **선생님께 쪽지 보내기** → 관리자 화면의 쪽지함(팀별 4개 탭)에 쌓이고, 교사가 답장하면 학생의 **내 쪽지함**에서 확인합니다.
- **관리자 화면**: 시작 화면 오른쪽 위 버튼 → 비밀번호 입력. 안 읽은 쪽지는 진한 검정, 읽은 쪽지는 연한 회색, 답변 완료/미완료 상태, 우상단 빨간 숫자 배지(미완료 개수).

## 실행

Node.js 22.13 이상 필요 (외부 패키지 없이 동작).

```
cp .env.example .env     # Windows: copy .env.example .env
node server.js           # 또는 npm start
```

http://localhost:3000 을 엽니다. `.env`는 **절대 커밋하지 마세요**(`.gitignore`에 포함됨).

## 환경변수 (`.env`)

| 이름 | 설명 |
|---|---|
| `ADMIN_PASSWORD` | 관리자 비밀번호 (기본 `teacher1234` → 꼭 바꾸세요) |
| `LLM_PROVIDER` | `gemini`(기본, 키가 있을 때) / `openai`(OpenAI 호환, 예: Groq) / `mock` |
| `GEMINI_API_KEY` | [Google AI Studio](https://aistudio.google.com/apikey)에서 무료 발급. 서버에서만 사용, 브라우저로 노출되지 않음 |
| `GEMINI_MODEL` | 기본 `gemini-2.5-flash` |
| `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL` | 다른 무료 제공자 사용 시 |
| `SCRIPT_LANG` | 대본 언어 (기본 `en-US`) |
| `LANGUAGETOOL_URL` | 기본 공개 API. 직접 호스팅 시 변경 |
| `DATABASE_URL` | 배포용 Postgres 주소(Supabase Session pooler). 비우면 로컬 SQLite |
| `PORT`, `DATA_DIR` | 포트 / SQLite 저장 폴더(`data/`) |

키가 없으면 **내장 모의(mock) 모드**로 동작해 데모는 가능하지만 판정이 단순합니다.

## 피드백에 쓰이는 자료 (정직한 설명)

- **LanguageTool 공개 API**: 규칙 기반 문법 검사 (코퍼스 기반 아님). 놓치는 흔한 오류(예: `Our company need`)는 내장 규칙으로 보완합니다.
- **Datamuse API `rel_bga`**: 구글 북스 n-gram 코퍼스에서 뽑은 "바로 뒤에 자주 오는 단어" → 힌트 2단계의 **코퍼스 근거**(예: `invest` 뒤에는 `in`이 흔함). 이것만이 실제 코퍼스 기반입니다.
- **LLM(Gemini 등)**: 토론 판정과 힌트 문장 다듬기에 사용 (코퍼스 기반 아님). 힌트 3단계에는 항상 고친 문장이 들어갑니다.
- 외부 API가 실패하면 내장 규칙으로 자동 대체됩니다.
- 가정: 역할극 대본은 **영어**, 설명은 한국어.

## 무료 배포 (Render + Supabase)

**왜 이 조합?** Render 무료 웹 서비스는 Node 서버를 https로 그대로 돌려 주지만 디스크가 재시작 때 초기화됩니다. 그래서 쪽지·대화는 무료 Postgres(Supabase)에 저장합니다(`DATABASE_URL`이 있으면 자동 사용, 없으면 로컬 SQLite). Vercel은 서버리스라 이 구조(상시 서버)와 맞지 않습니다.

### 1) 무료 DB 준비 (Supabase)
1. https://supabase.com/dashboard → 프로젝트 선택(또는 New project, 무료 플랜은 활성 프로젝트 2개까지).
2. 상단 **Connect** → **Session pooler** 탭 → URI 복사 (포트 **5432**). `[YOUR-PASSWORD]` 자리에 DB 비밀번호 입력 (모르면 Project Settings → Database → Reset database password).
3. 앱이 처음 실행될 때 `greentalk` 전용 스키마와 테이블을 자동 생성합니다(다른 테이블과 섞이지 않음).

### 2) Render 배포
1. https://render.com 에서 GitHub로 가입 → **New + → Blueprint** → 저장소 `GatheringPGD/AI-Agent` 연결 → `render.yaml`이 읽힙니다.
2. 입력창에 값 3개: `ADMIN_PASSWORD`(교사 비밀번호), `GEMINI_API_KEY`(AI Studio 무료 키), `DATABASE_URL`(위 1-2의 URI).
3. **Apply** → 배포가 끝나면 `https://greentalk-xxxx.onrender.com` 주소가 학생용 링크입니다. 확인: `주소/healthz` 가 `{"ok":true,"db":"postgres"}`.

### 주의
- 무료 플랜은 15분간 접속이 없으면 잠들고, 다음 첫 접속에 30~60초 걸립니다. **수업 시작 5~10분 전에 링크를 한 번 열어 두세요.** (UptimeRobot 같은 무료 서비스로 `주소/healthz`를 5분마다 호출하면 계속 깨어 있습니다.)
- Supabase 무료 프로젝트는 7일 이상 접속이 없으면 일시 중지됩니다(대시보드에서 Restore).
- 시크릿은 Render 대시보드 환경변수에만 넣고 저장소에는 절대 올리지 마세요.

## 테스트

`npm i` 후 `npm test` — Edge/Chrome으로 전체 흐름(입장 선택 → 토론 → 요약/전체 대화문 → 대본 → 피드백 힌트 → 쪽지 → 관리자 답장 → 학생 확인)을 자동 검증합니다.
