# 자체 에이전트 연결

기존 채팅 및 모델 서비스를 보유한 제품은 Artis와 공개 Agent SDK만 도입할 수 있습니다. 이 튜토리얼은 Studio 데몬, SQLite 또는 `packages/app-protocol`를 필요로 하지 않습니다. 먼저 [캔버스를 마운트](../developer-artis/)한 다음 [Bridge 계약](../canvas-agent/)을 검토하세요.

## 클라이언트와 서버 책임 할당

브라우저는 Artis, 스냅샷, 검증, 확인 및 실행을 담당합니다. 귀하의 서비스는 모델 자격 증명, 프롬프트, 도구 호출 및 대화 기록을 담당합니다. 컨텍스트, 제안 및 영수증을 JSON으로 교환합니다.

![캔버스 스냅샷, 제안, 검증, 호스트 결정, 실행, 결과](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> 캔버스 스냅샷, 제안, 검증, 호스트 결정, 실행, 결과

백엔드에는 메시지와 스냅샷으로부터 제안을 얻고, 실행 영수증을 수락하여 모델 작업을 계속하는 작업이 필요합니다. 이는 호스트 정의 작업이며 SDK HTTP 엔드포인트가 아닙니다.

## Bridge 생성 및 컨텍스트 추적

Artis가 `run()`를 성공적으로 완료한 후 Bridge를 생성합니다:

```ts
import { createArtisCanvasBridge } from '@galacean/artis-agent-sdk'

const bridge = createArtisCanvasBridge(artis, {
  allowedResourceDomains: ['assets.example.com'],
})

const snapshot = await bridge.getSnapshot()
const unsubscribe = bridge.subscribe(delta => {
  // Notify the host context store; send a fresh snapshot before each task.
})

// On unmount: unsubscribe(), bridge.dispose(), then artis.dispose().
```

`assets.example.com`를 귀하의 HTTPS 자산 도메인으로 교체하고 액세스, 리디렉션 및 수명 주기를 처리하세요. 모델 키를 프론트엔드, 스냅샷 및 도구 인수에 포함하지 마세요.

스냅샷에는 요소, 선택, 뷰포트, 리비전 및 명령 기능이 포함됩니다. ID와 프로토콜 필드를 유지하면서 컨텍스트를 제한하세요. 잘린 스냅샷은 완전한 문서가 아닙니다. 선택 변경은 문서 리비전을 증가시키지 않으며, 구독은 전송 전 새로 읽기를 대체하지 않습니다.

## 파싱, 검토 및 실행

아래 `HostAgentTransport`는 귀하의 애플리케이션에 의해 구현됩니다. 예제는 하나의 제안을 처리하며, `confirm()`는 귀하의 검토 UI를 제공합니다. 모델은 먼저 일반 답변을 반환할 수 있으므로 주변 애플리케이션에서 답변과 제안을 구분하세요.

```ts
import type { createArtisCanvasBridge, CanvasCommandValidation } from '@galacean/artis-agent-sdk'
import { parseCanvasCommandProposal } from '@galacean/artis-agent-sdk/protocol'
import type { CanvasCommandProposal, CanvasCommandResult, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol'

type HostAgentTransport = {
  requestProposal(input: { message: string; snapshot: CanvasSnapshot }): Promise<unknown>
  confirm(proposal: CanvasCommandProposal, validation: CanvasCommandValidation): Promise<boolean>
  recordResult(result: CanvasCommandResult): Promise<void>
}

export async function runCanvasTask (
  bridge: ReturnType<typeof createArtisCanvasBridge>,
  host: HostAgentTransport,
  message: string,
): Promise<CanvasCommandResult> {
  const snapshot = await bridge.getSnapshot()
  const raw = await host.requestProposal({ message, snapshot })
  const proposal = parseCanvasCommandProposal(raw)
  const validation = await bridge.validate(proposal)

  async function reportWithoutExecution (
    status: 'rejected' | 'stale' | 'unsupported',
    errorCode: string,
  ): Promise<CanvasCommandResult> {
    const current = await bridge.getSnapshot()
    const result: CanvasCommandResult = {
      proposalId: proposal.proposalId,
      status,
      previousCanvasRevision: current.canvasRevision,
      canvasRevision: current.canvasRevision,
      commands: proposal.commands.map(command => ({
        commandInstanceId: command.commandInstanceId, status, errorCode,
      })),
      affectedElementIds: [],
      snapshot: current,
      errorCode,
    }
    await host.recordResult(result)
    return result
  }

  if (validation.status !== 'valid') {
    return reportWithoutExecution(validation.status, 'HOST_VALIDATION_FAILED')
  }
  if (validation.requiresConfirmation && !await host.confirm(proposal, validation)) {
    return reportWithoutExecution('rejected', 'USER_REJECTED')
  }

  // execute() checks the current canvas again; confirmation is owned by the host.
  const result = await bridge.execute(proposal)
  await host.recordResult(result)
  return result
}
```

예제는 확인이 필요 없는 작업을 자동으로 실행합니다. 모든 작업에 확인을 요구할 수 있지만 `validation.requiresConfirmation`를 절대 건너뛰어서는 안 됩니다. 모델의 요약만이 아니라 대상, 범위 및 검증된 변경 사항을 표시하세요.

프로덕션 호스트는 들어오는 응답을 현재 사용자, 프로젝트, 실행 및 대기 중인 제안에 바인딩해야 합니다. 파싱은 비즈니스 신원을 확립하지 않습니다. 확인 중 정책이나 대상이 변경되면 다시 검토하세요: 실행 시 검증은 추가 사용자 권한을 얻지 않습니다.

## 제안 형태 및 모델 도구

공개 `CanvasCommandProposal` 유형과 파서를 도구 계약으로 사용하세요. 이 단일 명령 예제는 현재 스냅샷의 헤드라인을 대상으로 합니다:

```ts
const proposal: CanvasCommandProposal = {
  proposalId: crypto.randomUUID(),
  runId: 'host-run-1',
  baseCanvasRevision: snapshot.canvasRevision,
  intent: 'Move the existing headline',
  risk: 'low',
  requiresConfirmation: false,
  commands: [{
    commandInstanceId: crypto.randomUUID(),
    commandId: 'transform.move',
    args: { itemIds: ['title'], deltaPosition: [24, 0] },
  }],
}
```

`title`가 존재해야 합니다. 스냅샷 기능에서 허용된 명령을 발견하세요; 모델이 이를 발명하게 하지 마세요. SDK/호스트 정책은 위험, 대상, 인수 및 확인을 검증합니다. 답변, 도구 호출 및 영수증을 분리하세요: 캔버스가 변경되었다는 주장은 실행 영수증이 아닙니다.

## 실패, 동시성 및 재시도 처리

| 결과 | 호스트 조치 |
| --- | --- |
| `stale` | 새 스냅샷을 읽고 업데이트된 제안을 요청하세요; 리비전을 변경하여 이전 제안을 강제하지 마세요 |
| `unsupported` / `rejected` | 결과를 설명하고 명령이나 대상을 조정하세요; 모델이 계속 대기하지 않도록 사용자 거부를 보고하세요 |
| `failed` | 변경 또는 불완전한 롤백에 대해 스냅샷, `persistent` 및 `recovery`를 검사하세요 |
| 보고 실패와 함께 `applied` | 작업을 재생성하는 대신 영수증을 보유하고 보고를 재시도하세요 |

`proposalId`로 중복 제거하세요; 서로 다른 페이로드에 ID를 재사용하지 마세요. Bridge 캐싱은 제한적이며 인스턴스에 로컬입니다. 제안/영수증 기록을 유지하고, 로컬 쓰기를 직렬화하며, 필요한 경우 작업 기록이나 아웃박스를 사용하세요. 취소, 연결 해제, 프로젝트 전환 및 마운트 해제도 요청을 취소하거나 늦은 응답을 폐기해야 합니다.

여러 명령은 기능이 허용하는 경우에만 원자적 계획을 형성합니다; 임의의 비동기 효과는 트랜잭션이 아닙니다. 다중 사용자 호스트는 브라우저 로컬 `canvasRevision` 이상의 공유 리비전과 조건부 커밋도 필요합니다.

## 추가 확장

사용자 정의 명령은 Artis 등록과 SDK/호스트 메타데이터 모두 필요합니다; [Artis 확장](../developer-extensions/)을 참조하세요. 상담 카드, UI 리비전, 미디어 및 프로젝트 서비스는 [Studio 통합](../developer-studio-integration/)을 읽어보세요. 이러한 모듈은 기본 에이전트 연결에 선택 사항입니다.
