# Artis 및 캔버스 상호작용 확장

Artis 공개 네임스페이스를 조합하는 방식을 우선하세요. Store, Player, `GizmoManager.activeGizmos` 또는 내부 연결을 수정하지 마세요. 내장 Commands, States, Gizmos, Configs와의 충돌을 피하기 위해 확장 ID에 비즈니스 네임스페이스 접두사를 붙이세요(예: `vendor.review.set`).

## 확장 지점 선택

| 요구 사항 | 확장 지점 | History |
| --- | --- | --- |
| 항목에 비즈니스 메타데이터 저장 | `item.updateExtension` Command | 실행 취소 가능 |
| 실행 취소 가능한 비즈니스 액션 추가 | `artis.command.registerCommand` | Command에 의해 정의됨 |
| 로컬 이미지, 비디오 또는 Effects 가져오기 | `ArtisOptions.assetImportProvider` + `asset.import` | 실행 취소 가능 |
| HTML Card 유형 추가 | `artis.htmlCard.registry.register` | Card 편집 명령에 의해 정의됨 |
| 도구 State 또는 캔버스 상호작용 추가 | `artis.states` + `artis.gizmos` | State가 History를 격리할 수 있음 |
| 키보드 단축키 추가 | `artis.keybinding.register` | 바인딩된 Command에 따라 다름 |
| 언로드 가능한 확장 번들 관리 | 호스트 수명 주기 또는 `PluginSystem<Artis>` | 확장에 의해 정의됨 |
| 내장 도구 모양 변경 | `ArtisOptions.gizmoConfigs` | 아니요 |

`ArtisItemMap`을 확장하고 `run()` 전에 `item.registerItemAdapter()`를 호출하면 기존 명령과 이력 흐름을 사용하여 새 요소 유형을 추가할 수 있습니다.

### 편집기 상속 계약

사용자 정의 편집기는 `BaseArtis`를 상속하고 `createStore()`와 `createInstance()`를 구현합니다. 사용자 정의 `BaseStore`는 `items`와 `unbind()`를 구현합니다. `Artis`나 `SceneArtis`를 직접 사용할 때는 공개 확장 지점으로 기능을 조합합니다.

기본 클래스의 `run()` 흐름을 재사용하세요. 생성 훅은 파생 클래스 필드가 초기화되기 전에 `super()` 안에서 실행됩니다. 인스턴스마다 독립적인 State 객체를 만들고, `prepareGizmo()` 또는 `onReady()`를 재정의할 때 해당 `super` 메서드를 호출하세요.

`recreate()`에서는 `createInstance()`로 같은 종류의 인스턴스를 만들고 인스턴스 확장을 다시 설치합니다. 해제 전에 `captureRecreationInitializer()`로 편집 데이터를 보존하고, `disposeVariantResources()`에서 자체 리소스를 해제한 뒤 정리 작업의 Promise를 반환하세요.

## 메타데이터 및 Commands

`ItemSchema.extension`는 렌더 속성이 아닌 JSON 안전 비즈니스 데이터를 저장합니다. 변경 사항이 History에 기록되고, 데이터 동기화를 트리거하며, SceneArtis JSON에 다시 기록되어야 하는 경우 내장 Command를 사용하세요:

```ts
const command = artis.command.execute('item.updateExtension', {
  itemId: 'title',
  extension: { 'vendor.review': { status: 'approved' } },
  mode: 'merge',
})
await command.completion
```

`merge`는 1단계 필드를 병합하고, `replace`는 확장 객체 전체를 교체합니다. DOM 노드, 함수, 순환 참조, Player Items 또는 대용량 바이너리 객체를 저장하지 마세요. `operations.setItemExtension()` 및 `deleteItemExtensions()`는 직접 기록하며 History 항목을 생성하지 않습니다.

사용자 정의 Command는 실행 전 스냅샷을 캡처하고 `execute()`, `undo()`, `redo()`를 구현해야 합니다. 실행을 타입이 지정된 비즈니스 함수로 감싸세요: 사용자 정의 팩토리의 매개변수 어노테이션은 다른 호출 지점에서 임의의 문자열 Command ID를 제약하지 않습니다. 내장 ID를 재정의하지 마세요. 사용자 정의 Commands는 기본적으로 진단 추적에 기록됩니다. 내부 기술 명령의 경우 `recordable: false`를 설정하세요. `cancelBatch()`는 History 집계만 취소하며, 실행된 하위 명령을 롤백하지 않습니다.

## 로컬 에셋 가져오기

로컬 `File` 가져오기는 생성 중에 `assetImportProvider`가 필요합니다:

```ts
const provider: ArtisAssetImportProvider = {
  async uploadAsset ({ kind, file, signal }) {
    const form = new FormData()
    form.append('kind', kind)
    form.append('file', file)
    const response = await fetch('/api/assets', { method: 'POST', body: form, signal })
    if (!response.ok) throw new Error(`upload failed: ${response.status}`)
    return await response.json() as { url: string }
  },
  async prepareEffect ({ file }) {
    return { file, warnings: [] }
  },
}
```

취소 또는 인스턴스 폐기가 I/O를 중단할 수 있도록 네트워크 요청에 `signal`를 전달하세요. 비어 있지 않은 영구 URL을 반환하세요. 현재 페이지에서만 유효한 임시 URL을 영구 저장하지 마세요. Effect 준비는 대체 파일, 크기 및 경고를 반환할 수 있습니다.

## HTML Cards

Card Types는 영구 저장된 `cardType`를 런타임 HTML에 매핑하며, 해당 Card Item을 생성하기 전에 등록해야 합니다. 콘텐츠 모드는 `inline`, `dom` 및 다중 파일 `document`입니다. `artis.htmlCard.patch()`로 업데이트를 적용하고, 패치 핸들러를 사용할 수 없는 경우 `refresh()`를 호출하세요. iframe 메시지에서 합의된 `source`를 검증하세요. 신뢰할 수 없는 HTML을 샌드박스 처리하고 DOM에 삽입하기 전에 정제하세요.

Card Type 등록을 해제하기 전에 해당 유형의 인스턴스가 캔버스에 남아 있지 않은지 확인한 후 `artis.htmlCard.registry.unregister(type)`를 호출하세요.

## States 및 Gizmos

`options.states`로 사용자 정의 `BaseState`를 추가하고 `defaultState`로 초기 State ID를 지정합니다. State ID는 고유해야 합니다. `Artis`는 내장 도구 `imageCut`, `imageExpand`, `imageMask`, `imageTextEdit`을 제공합니다.

State는 도구 수명 주기를 관리하고, Gizmo는 그리기, 히트 테스트 및 입력을 처리합니다. 간단한 확장은 State와 Gizmo 팩토리를 원자적으로 등록할 수 있습니다:

```ts
const registration = artis.states.registerBundle({
  gizmos: [['vendor.review-guide', ({ owner }) => new ReviewGuideGizmo(owner)]],
  states: [new BaseState('vendor.review', 'Review', {
    gizmos: ['vendor.review-guide'],
  })],
})

artis.states.activate('vendor.review')
// Leave the bundle's State before disposing the registration.
artis.states.activate('move')
registration.dispose()
```

`registerBundle()`는 등록 단계 중 하나라도 실패하면 롤백합니다. 기존 ID에는 `replace()`를 명시적으로 사용하세요. 수명 주기에 바인딩된 Gizmo 인스턴스를 재사용하지 마세요. 복잡한 도구는 `BaseState`를 확장하고 `onEnter/onExit/onSuspend/onResume`를 구현할 수 있으며, 임시 재정의에는 `push()/pop()`를 사용하세요. State/Gizmo 순서, 도구 수명 주기 및 SceneArtis 차이점은 [Artis API](../../api/artis/)를 참조하세요.

## 플러그인 수명 주기

호스트 측에서 제품 플러그인을 조합하세요. 플러그인은 종속성을 선언하고 `activate/deactivate`를 구현할 수 있으며, Artis를 폐기하기 전에 비활성화하세요. 새로운 데이터 소스 변형을 구현하고 전체 Renderer, Item, State, Gizmo, 이벤트, 복구 및 폐기 계약을 유지하는 경우에만 `BaseArtis`를 확장하세요.

관련 통합 세부 사항은 [키보드 단축키](../developer-keybindings/), [GizmoConfig](../developer-gizmo-config/) 및 [이벤트](../developer-events/)를 참조하세요.

## 구현 참고 사항

### 사용자 정의 Commands

내장 Command ID의 경우 `registerCommand()`는 팩토리의 인수와 구체적인 반환 타입을 `CommandRegistry`에 대해 검사합니다. 사용자 정의 ID의 경우 팩토리에 `(args: Args) => ...` 또는 `CommandFactory<Args, Result>`를 어노테이션하세요.

사용자 정의 Command는 실행 전 스냅샷을 캡처하고 `execute()`, `undo()` 및 `redo()`를 구현해야 합니다. 등록 후 실행을 타입이 지정된 비즈니스 함수로 감싸세요:

```ts
type SetReviewArgs = { itemId: string; reviewed: boolean }

function setReviewed (artis: Artis, args: SetReviewArgs): Command {
  return artis.command.execute('vendor.review.set', args)
}
```

사용자 정의 팩토리의 매개변수 어노테이션은 다른 호출 지점에서 임의의 문자열 Command ID를 제약하지 않습니다. 내장 ID를 재정의하지 마세요. 사용자 정의 Commands는 기본적으로 진단 추적에 기록됩니다. 내부 기술 명령의 경우 `recordable: false`를 설정하세요. `cancelBatch()`는 History 집계만 취소하며 실행된 하위 명령을 롤백하지 않습니다.

### 에셋 가져오기

로컬 File을 업로드할 때 취소 또는 인스턴스 폐기가 I/O를 중단할 수 있도록 네트워크 요청에 `signal`를 전달하세요. 비어 있지 않은 영구 URL을 반환하세요. 페이지 범위 임시 URL을 비즈니스 에셋으로 영구 저장하지 마세요. Effect 준비는 대체 파일, 크기 및 경고를 반환할 수 있습니다. `asset.import`를 통해 가져오기를 시작하고 완료를 기다리세요:

```ts
const command = artis.command.execute('asset.import', {
  kind: 'image',
  source: { type: 'file', file },
  select: true,
})
await command.completion
```

### State 및 Gizmo 수명 주기

State 전환은 이전 State 종료 및 새 State 진입 훅을 커밋하기 전에 완전한 대상 Gizmo 그래프를 빌드합니다. 실패 시 이전 State와 Gizmos는 계속 사용할 수 있습니다. 확인/취소 도구에 자체 History 세션을 부여하려면 `isolated = true`를 설정하세요.

Gizmos가 인스턴스, 구성 종속성 또는 동적 도구 그래프를 공유해야 하는 경우 `GizmoTool`를 사용하세요. 일반 확장에는 등록 그래프를 선호하세요. 구성, 검사 및 원자적 언로드가 더 쉽기 때문입니다. Gizmo가 포인터를 캡처한 경우 이전 세트의 런타임 파괴는 입력 시퀀스가 완료될 때까지 지연됩니다.

## 에이전트에 확장 Commands 노출

Artis 등록과 에이전트 권한 부여는 별개입니다. 실행 가능하고 실행 취소 가능한 명령을 등록한 다음 `createArtisCanvasBridge`의 `agentCommandMetadata`를 통해 정책을 제공하세요. 팩토리만으로는 에이전트 권한이 부여되지 않으며, 프로덕션 SDK 코드는 Skill 파일을 읽지 않습니다.

| 메타데이터 필드 | 호스트 정의 |
| --- | --- |
| `agentCallable` | 에이전트가 호출할 수 있는지 여부 |
| `risk` / `requiresConfirmation` | 모델이 약화할 수 없는 위험 및 확인 정책 |
| `changesDocument` | 실행이 문서를 수정하는지 여부 |
| `argsSchema` | 외부 인수 검증 |
| `resolveTargetIds` | 중첩 및 부모/자식 참조를 포함한 모든 읽기/쓰기 대상 |

검색 및 실행은 메타데이터를 등록된 명령과 교차하고 대상, 잠금, 읽기 전용 및 리소스 검사를 적용합니다. 이름에는 비즈니스 접두사를 사용하되, 해당 접두사에서 권한이나 쓰기를 추론하지 마세요. [Canvas Bridge](../canvas-agent/) 및 [호스트 예제](../developer-agent-integration/)를 참조하세요.
