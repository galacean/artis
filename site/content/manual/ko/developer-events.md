# Artis 이벤트 및 호스트 통합

최상위 Artis 이벤트는 `<domain>.<action>` 명명 규칙을 사용합니다. `BaseArtisEvents`는 Artis와 SceneArtis가 공유하며, 일반 Artis는 편집 State 이벤트도 노출합니다. 전체 페이로드 타입은 [Artis API](../../api/artis/)를 참조하세요.

## 구독 및 정리

초기화 또는 로딩을 관찰할 때는 `run()` 이전에 구독하세요. `on()`와 `off()`에 동일한 함수 참조를 전달하세요. 언마운트 시에는 `dispose()`를 호출하기 전에 호스트 리스너를 제거하세요. 인스턴스는 자체 구독을 정리하지만, 호스트도 클로저, 타이머, 영속성 큐를 함께 정리해야 합니다.

```ts
import type { Artis, ArtisEvents } from '@galacean/artis'

export function bindEditorEvents (artis: Artis): () => void {
  const onSelection = (ids: ArtisEvents['selection.change'][0]): void => {
    updateSelectionPanel(ids)
  }
  const onReady = (): void => hideEditorLoading()

  artis.on('selection.change', onSelection)
  artis.on('artis.ready', onReady)
  return () => {
    artis.off('selection.change', onSelection)
    artis.off('artis.ready', onReady)
  }
}
```

`artis.init`는 생성 중에 동기적으로 발생하며, 일반적으로 호출자가 인스턴스를 받기 전입니다. 애플리케이션 초기화에는 `artis.ready`를 사용하세요.

## 영속성 및 로컬 UI

`scene.datachange`는 명령 동기화, 비동기 리소스 업데이트, 실행 취소/재실행 이후에 발생합니다. 드래그 중에는 자주 발생할 수 있습니다. 이벤트 페이로드는 `ArtisData`입니다. 편집 상태 저장 방법은 [데이터 가이드](../developer-data/)를 참고하세요.

모든 이벤트마다 네트워크 요청을 보내는 대신 디바운스, 스로틀 또는 버전별 쓰기를 사용하세요. 로컬 UI 업데이트와 전체 영속성을 분리하세요: 속성 패널에는 `item.propertychange`를, 선택 및 호버에는 `selection.change` / `selection.preselectchange`를, 확대/축소 및 이동에는 `view.transform`를 사용하세요.

## 히스토리, 오류 및 WebGL 복구

`history.change`는 실행, 실행 취소, 재실행 및 기타 히스토리 변경을 보고합니다. `item.dragstart`, `item.drag`, `item.dragend`의 페이로드는 Item ID가 아닌 상호작용 타입 문자열입니다. 선택된 요소는 선택 API를 조회하세요.

`artis.error`는 실제 실패를 나타내며 진단 스냅샷을 포함합니다. `artis.warning`는 런타임이 성능 저하 상태로 계속 동작했음을 의미합니다. 이 둘을 동일한 오류 정책으로 취급하지 마세요. `renderer.contextlost`와 `renderer.contextrestored`는 WebGL 복구를 보고하며, 복구된 이벤트에는 동기화 실패가 포함될 수 있습니다. 생성자 옵션 `contextRecovery`가 활성화된 경우 해당 콜백은 복구 오케스트레이션에 적합하고, 최상위 렌더러 이벤트는 UI 업데이트에 적합합니다.

| 이벤트 | 페이로드 | 목적 |
| --- | --- | --- |
| `artis.ready` | 없음 | 인스턴스가 상호작용할 준비를 마치면 발생합니다. `run()`의 Promise는 그 이후에 이행됩니다. |
| `scene.loaded` | 없음 | 플레이어 씬 로드됨; SceneArtis가 씬을 전환할 때 반복 발생 가능 |
| `scene.datachange` | `ArtisData` | 편집 데이터 변경됨 |
| `selection.change` | `string[]` | 비즈니스 요소 ID 선택됨 |
| `selection.preselectchange` | `string \| undefined` | 호버 사전 선택 변경됨 |
| `item.propertychange` | `{ id, propertyKeys }` | 변경된 항목 및 필드 |
| `history.change` | `HistoryOperation` | 히스토리 상태 변경됨 |
| `renderer.contextlost` | 없음 | WebGL 컨텍스트 손실 |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | 컨텍스트 복구 및 동기화 결과 |
| `artis.error` / `artis.warning` | 진단 데이터 | 실패와 복구 가능한 문제를 별도로 처리 |
| `font.loadfailed` | `FontLoadFailedEventInfo` | 모든 폰트 로드 시도 실패 후 복구 |

`item.errorCreate`는 항목 생성 중 리소스 실패에만 적용됩니다. 이 이벤트가 발생하면 오류 상태가 설정되고 로딩은 계속 활성 상태로 유지됩니다. 오류 상태는 런타임 전용이며 Schema에 저장되지 않습니다. 사용자 지정 오류 텍스트는 저장됩니다. 폰트 폴백을 적용하기 전에 항목이 여전히 존재하고 폰트 값이 변경되지 않았는지 확인하세요. 늦은 폴백이 이후 사용자 편집을 덮어쓰지 않도록 동일한 명령을 사용하세요.

`item.errorCreate`와 `font.loadfailed`는 선택적 HTTP 상태 및 리소스 URL을 포함할 수 있습니다. 명령은 또한 `failure` / `failures`(`CommandFailureInfo`)를 스테이지, 분류, 항목 및 요청 컨텍스트와 함께 노출합니다. 일반 미디어 실패가 반드시 `completion`를 거부하는 것은 아닙니다. 영속화하거나 성공을 보고하기 전에 진단을 검사하세요. [리소스 실패 문제 해결](../developer-troubleshooting/)을 참조하세요.

## Artis 전용 이벤트

일반 Artis는 State 및 이미지 편집 이벤트도 노출합니다:

| 이벤트 | 페이로드 | 목적 |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | 편집 State 변경됨 |
| `image-cut.change` | `{ box: Box2 }` | 이미지 자르기 픽셀 경계 변경됨 |
| `image-expand.change` | `{ box: Box2 }` | 이미지 확장 픽셀 경계 변경됨 |

`source`는 `states.activate/push/pop`에 전달되는 호스트 컨텍스트입니다. 초기 State는 생성 중에 활성화되므로 외부 소비자는 일반적으로 이후 전환만 수신합니다.

SceneArtis는 이러한 최상위 State 이벤트를 전달하지 않습니다. 고급 State/Gizmo 확장을 구현할 때만 공개 `StateManager`를 구독하세요:

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

재생, 중지 및 읽기 전용 씬 전환도 StateManager 이벤트를 트리거할 수 있습니다. 전체 이벤트 형태는 [Artis API](../../api/artis/)를 참조하세요.

## 폰트 로드 실패로부터 복구

`fontLoadMaxAttempts`는 첫 번째 요청을 포함하여 기본적으로 세 번 시도합니다. `font.loadfailed`는 모든 시도가 실패한 후에만 발생합니다. 폴백 URL을 확인한 후 동일한 폰트 명령을 실행하고 해당 `completion`를 기다리세요:

```ts
artis.on('font.loadfailed', async info => {
  const item = artis.item.getArtisItem(info.itemId)
  if (item?.type !== ArtisItemType.TEXT ||
      item.property.fontFamily !== info.fontFamily ||
      item.property.fontUrl !== info.fontUrl) return

  const fontUrl = await resolveFallbackFont(info)
  const current = artis.item.getArtisItem(info.itemId)
  if (current?.type !== ArtisItemType.TEXT ||
      current.property.fontFamily !== info.fontFamily ||
      current.property.fontUrl !== info.fontUrl) return

  const command = artis.command.execute('item.setFontFamily', {
    itemId: info.itemId,
    fontFamily: info.fontFamily,
    fontUrl,
  })
  await command.completion
})
```

늦은 응답이 이후 편집을 덮어쓰지 않도록 비동기 폴백을 적용하기 전에 항목과 폰트 값을 다시 확인하세요. 실행 취소/재실행이 여전히 참조할 수 있는 동안 `blob:` URL을 해제하지 마세요.

## 다른 객체의 이벤트

다음은 최상위 Artis 이벤트가 아닙니다:

- `artis.operations.exporter`의 진행 및 완료 이벤트.
- `artis.states`의 StateManager `stateChange`, `transitionError` 및 레지스트리 이벤트.
- 사용자 지정 `PluginSystem`의 `activate/deactivate` 콜백.
- 네이티브 DOM, Effects Player 및 사용자 지정 Gizmo 이벤트.

## Artis와 SceneArtis의 차이

일반 Artis는 `state.change`, `image-cut.change`, `image-expand.change`를 전달합니다. SceneArtis는 이러한 최상위 이벤트를 전달하지 않습니다. 고급 State/Gizmo 확장은 `sceneArtis.states`를 구독할 수 있습니다. 재생, 씬 로딩 및 데이터 변경에는 공개 네임스페이스와 공유 이벤트를 사용하는 것이 좋습니다.

키보드 바인딩 및 State/Command 통합은 [확장 및 상호작용](../developer-extensions/)을, 전체 이벤트 타입은 [Artis API](../../api/artis/)를 참조하세요.

## 이벤트를 Agent 컨텍스트에 연결

캔버스 이벤트는 호스트 컨텍스트와 저장 큐를 트리거합니다. Bridge `subscribe()`는 정규화된 변경 사항을 제공합니다. 작업 전에 최신 스냅샷을 읽고 작업 후에 영수증을 처리하세요. 선택/보기 이벤트는 저장을 확립하지 않으며, 각 이벤트가 새로운 모델 작업을 시작해서는 안 됩니다.

언마운트 시 진행 중인 호스트 요청을 취소하고, 구독을 해제하고, Bridge를 폐기한 다음 Artis를 폐기하세요. 재구성 후 다시 바인딩하고 이전 응답이 새 캔버스에 도달하지 않도록 하세요. [agent 통합](../developer-agent-integration/)을 참조하세요.
