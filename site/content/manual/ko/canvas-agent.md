# Canvas Bridge 통합

Canvas Bridge는 스냅샷, 구독, 제안 검증 및 실행을 위한 공개 `@galacean/artis-agent-sdk` 연결 계층입니다. 호스트 예시는 [자체 에이전트 연결](../developer-agent-integration/)을, 제품 동작은 [제안 검토](../agent-proposals/)를 참조하세요.

## 진입점 및 수명 주기

| 진입점 | 목적 |
| --- | --- |
| `@galacean/artis-agent-sdk` | Bridge 및 프로토콜의 브라우저 진입점 |
| `@galacean/artis-agent-sdk/bridge` | Bridge API 및 정책 타입 |
| `@galacean/artis-agent-sdk/protocol` | Artis 런타임을 로드하지 않는 JSON 안전 DTO 및 파서 |

Artis를 실행한 후 Bridge를 만듭니다. 교체나 마운트 해제 시 호스트 요청을 취소하고 구독을 해제한 뒤 `bridge.dispose()`를 호출하고 마지막으로 Artis를 해제합니다. 이전 세션의 늦은 제안이 새 캔버스에 적용되지 않게 하세요.

| 메서드 | 목적 |
| --- | --- |
| `getSnapshot()` | 작업을 전송하기 전에 현재 컨텍스트를 다시 읽기 |
| `subscribe(listener)` | 문서, 선택, 뷰포트 및 가용성 추적; 구독 해제 함수 반환 |
| `validate(proposal)` | 현재 상태와 정책 확인; 상태 및 확인 요구 사항 반환 |
| `execute(proposal)` | 재검증 및 실행; 호스트 확인 UI를 표시하지 않음 |
| `locate(target)` | 관련 캔버스 대상 찾기 |
| `dispose()` | Bridge 리스너 및 수명 주기 리소스 해제 |

## 외부 입력 우선 파싱

모델/네트워크 경계에서 `parseCanvasCommandProposal()`를 사용하세요. 검증되지 않은 페이로드를 실행하는 대신 파싱 실패를 보고하세요. 백엔드 소비자는 `parseCanvasSnapshot()` 및 `parseCanvasCommandResult()`도 사용할 수 있습니다.

검증은 `valid/rejected/stale/unsupported`를 반환합니다. `valid`만이 실행 결정에 진입하며, `requiresConfirmation`가 true일 때 사용자 확인을 받으세요. 검증은 동의를 확립하지 않습니다. 파싱, 거부 영수증 및 실행은 [호스트 루프](../developer-agent-integration/)를 참조하세요.

## 컨텍스트 및 기능 탐색

스냅샷에는 요소, 선택, 뷰포트, 리비전, 기능이 포함되며 일부가 잘릴 수 있습니다. `document.changed` 델타는 합쳐지고 디바운스되지만 리비전은 대기 전에 증가해 최근 편집을 보호합니다. 선택 변경은 문서 리비전을 증가시키지 않습니다.

`capabilities.commands`는 등록된 Artis 명령과 에이전트 정책을 교차합니다. `atomicCommands`, `maxCommands`, 읽기 전용 상태 및 리소스 정책이 실행을 추가로 제한합니다. 모든 SDK 명령을 모델에 무조건 노출하지 마세요.

## 정책은 SDK와 호스트에 속함

`CommandAgentMetadata`는 `agentCallable`, `risk`, `changesDocument`, `requiresConfirmation`, `argsSchema` 및 `resolveTargetIds`를 정의합니다. Artis 레지스트리는 명령을 등록, 실행 및 실행 취소하지만 에이전트 권한 부여 정책을 저장하지 않습니다.

`agentCommandMetadata`를 통해 사용자 정의 메타데이터를 제공하고, `getBuiltInAgentCommandMetadata()`로 내장 항목을 검사하세요. 중첩 참조를 포함한 모든 읽기/쓰기 대상을 해석하여 존재 여부, 잠금 및 읽기 전용 검사가 적용되도록 하세요. 모델이 제공한 위험은 호스트 정책을 약화시킬 수 없습니다. [Artis 확장](../developer-extensions/)을 참조하세요.

명시적 HTTPS 도메인 허용 목록을 사용하고, 인수에서 토큰, 쿠키 및 비밀을 제외하세요. `allowedResourceDomains`는 리소스를 제한하지만 서버 권한 부여나 에셋 수명 주기 관리를 대체하지 않습니다.

## 영수증, 동시성 및 복구

`baseCanvasRevision`이 다르면 `stale`을 반환합니다. 최신 상태를 읽고 새 제안을 요청하세요. `execute()`가 재검증하므로 확인 중 편집으로 실행이 거절될 수 있습니다. 오래된 제안의 리비전을 바꿔 강제 실행하지 마세요.

실행 결과에는 명령 결과, 영향받은 요소, 스냅샷이 포함됩니다. 실패 후에도 변경이 남거나 롤백이 불완전할 수 있으므로 `persistent`, `documentDiff`, `recovery`를 확인합니다. `failed`만으로 아무 변화가 없었다고 판단하지 마세요.

영수증 캐싱은 제한적이며 인스턴스 로컬입니다. 서로 다른 콘텐츠에 `proposalId`를 재사용하지 마세요. 호스트는 내구성 있는 중복 제거, 지속성 및 결과 보고를 소유합니다. 보고가 실패하면 적용된 변경을 반복하기 전에 영수증을 재시도하세요.

원자적 계획은 2–4개의 적격 동기 명령만을 하나의 실행 취소 가능한 기록 트랜잭션으로 지원합니다. 외부 미디어 효과는 이에 포함되지 않습니다. 다중 사용자 호스트는 공유 버전과 조건부 커밋이 필요합니다. [아키텍처 경계](../developer-ai-native-architecture/)를 참조하세요.

[Agent SDK API](../../api/agent-sdk/), [에이전트 튜토리얼](../developer-agent-integration/) 및 [Studio 구현](../developer-studio-integration/)을 읽어보세요.
