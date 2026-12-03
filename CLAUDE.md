# Cera — 개발 메모

## 하네스: Cera 기능 체리피킹

**목표:** 다른 판서 · 미팅 · 도식 도구를 조사해 필요한 아이디어만 고르고(체리피킹), Cera 의 구조에 맞게 다시 설계해 넣는다(distill) — 조사 → 고르기 → 구현 → 리뷰 → UI/UX 시험 → 판정. 남의 코드 · 문장은 옮기지 않는다.

**트리거:** Cera 에 기능을 더하거나 다른 도구 기능을 가져오자는 요청이면 `board-orchestrator` 스킬을 사용하라. 단순 질문 · 작은 버그 수정은 직접 해도 된다(그때도 `board-implement` 의 함정 목록은 읽는다).

**변경 이력:**
| 날짜 | 변경 내용 | 대상 | 사유 |
|------|----------|------|------|
| 2026-11-20 | 초기 구성(조사 · 오케스트레이터 · 구현 · 리뷰 · UI/UX 시험) | 전체 | 판서 · 미팅 기능 체리피킹 요청 |
| 2026-11-20 | 구현 함정 7개 추가(폰 상자 글 · 동시 생성 id · 늦은 파일 · WebKit 글꼴 · 지연 청크 실패 · 창 초점 · 막대 폭) | skills/board-implement | WP-1–3 · 2 리뷰에서 같은 유형 반복 |
| 2026-11-20 | 시험 보드 start 가 이전 보드를 먼저 닫음 | skills/board-uiux-test/scripts/local_board.sh | 고아 보드 발생 |
| 2026-11-20 | 첫 실행 완료(WP 7 + 다듬기, 리뷰 r1–r2 · UI 시험 r1–r2) — 리뷰가 고침 뒤 다시 보지 않은 WP 는 UI 시험이 대신 확인하는 것으로 운영 | skills/board-orchestrator(운영 메모) | 비용 상한 |
| 2026-11-28 | 리뷰를 neon(ocx-gemini-4-neon) + Opus medium 적대적 다회차로, UI 시험을 자동 스모크 + 사람 UX 확인 요청으로, 효율 규칙(짧은 반환 · 보고 상한 · 이어 부르기 · 조사 선택) | skills/board-orchestrator · board-review · board-uiux-test, agents/board-reviewer · board-uiux-tester | 사용자 요청: 리뷰 모델 지정 · 컨텍스트 절약 · UX 는 사람이 판정 |
| 2026-11-28 | 용도 U1–U4 와 평가 축 A–D(코드 · 에이전트 상호작용 실측 · 처음 써 보는 사람 · 사람) 정의, 모델 대체 순서(neon → hydrogen + Luna → Codex, Haiku 안 씀), hydrogen · Luna 의 잡일 · 처음 써 보는 사람 리뷰 단계(5a · 5b) 추가 | skills/board-orchestrator(+ references/eval-goals.md) · board-review · board-uiux-test, agents/board-reviewer · board-uiux-tester | 사용자 요청: 무엇에 쓰는지와 평가 기준을 먼저 정하고, 모델을 못 쓸 때의 대체를 명시 |
| 2026-11-28 | 모델 경로 ocx → Fable + Opus: 구현 Opus, 리뷰 ① Fable · ② Opus medium, 잡일 Opus(또는 Fable) 하나, 처음 써 보는 사람 Fable + Opus 새 에이전트 둘, Codex 는 둘 다 막힐 때만, 다른 팀 하네스와 겹칠 때의 규칙 | skills/board-orchestrator(+ references/eval-goals.md) · board-review · board-uiux-test, agents/board-reviewer · board-uiux-tester | 작업 컴퓨터를 옮김 — 새 컴퓨터는 ocx(neon · hydrogen · Luna)를 쓰지 않는다 |
| 2026-11-28 | 스모크 스크립트가 브라우저 로캘을 ko-KR 로 고정(이름 칸을 한국어 레이블로 찾는데 영어 로캘 Playwright 에서 30초 시간 초과) | skills/board-uiux-test/scripts/ui_smoke.py | Phase 5a 에서 번들 스크립트가 그대로는 실패 |
| 2026-11-28 | 이어 부르기 예외: 누적 25만 토큰을 넘은 에이전트는 다음 라운드에 새 에이전트로 바꾸고 지적 파일 · 재현 스크립트 · 고친 diff 만 넘긴다 | skills/board-orchestrator | WP-8 리뷰 3라운드에서 리뷰어 · 구현자 컨텍스트가 30–48만 토큰까지 커져 사용 한도에 걸림 |
| 2026-12-03 | 독자 구현 규칙: 남의 코드 · 문장을 옮기지 않고(라이선스가 허용해도) 아이디어만 골라 다시 설계. 조사 카드는 '옮길 코드' 대신 '원리 → Cera 에서의 재설계', 리뷰 점검표에 독자 구현 항목 | CLAUDE.md, agents/board-orchestrator · board-scout, skills/board-implement · board-review · board-feature-scout · board-orchestrator | 사용자 요청: 깃허브의 다른 시스템을 그대로 베끼지 말고 체리피킹 · distill 로 독자 기술이 되게, README · 주석도 |
