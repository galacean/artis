# SceneArtis 장면 통합

입력이 Galacean Effects `JSONScene`이거나, 하나의 인스턴스가 장면을 전환하거나, 뷰포트 변형을 관리하거나, 장면 수준 재생을 제어해야 할 때 `SceneArtis`를 사용하세요. 비즈니스 소유의 `ItemSchema[]`에는 [Artis Canvas 통합](../developer-artis/)을 사용하세요.

## 최소 통합

```ts
import { SceneArtis } from '@galacean/artis'
import type { SceneArtisRunInput, spec } from '@galacean/artis'

export async function mountScene (
  container: HTMLElement,
  scene: spec.JSONScene,
): Promise<() => void> {
  const artis = new SceneArtis(container)
  const input: SceneArtisRunInput = {
    sources: [{ url: scene, views: [{ viewSize: [1080, 1920] }] }],
  }
  try {
    await artis.run(input)
  } catch (error) {
    artis.dispose()
    throw error
  }
  return () => artis.dispose()
}
```

컨테이너는 마운트되어 있어야 하며 0이 아닌 크기를 가져야 합니다. 원격 URL은 브라우저가 가져오며 CORS를 허용해야 합니다. 두 번째 요청을 피하려면 이미 로드된 JSONScene 객체를 전달하세요.

## 입력 및 뷰포트 변형

`run()`은 하나 이상의 소스를 허용합니다:

```ts
type SceneArtisRunInput = {
  sources: SceneSourceInput[]
  activeSceneId?: string
  typeTable?: ArtisItemTypeTable
  showStandardProduct?: boolean
}

type SceneSourceInput = {
  url: spec.JSONScene | string
  ruler?: Partial<RulerSceneData>
  views?: SceneView[]
}
```

각 소스는 원본 장면을 생성합니다. 각 `views` 항목은 크기 변형을 추가하므로, 하나의 소스는 `1 + views.length`개의 장면을 생성합니다. `activeSceneId`는 기본적으로 첫 번째 장면으로 설정됩니다. Generator, Card, Effects 및 유사한 항목의 타입 모호성을 해결하려면 `typeTable`을 사용하세요. `showStandardProduct`는 첫 번째 원본 장면을 읽기 전용으로 표시할 수 있습니다.

| `SceneView` 필드 | 설명 |
| --- | --- |
| `viewSize` | 캔버스 크기 `[width, height]` |
| `safeArea` | 인셋 `[top, bottom, left, right]` |
| `direction` | 크기 적응 방향, `x` 또는 `y` |
| `tick` | 생성 후 `gotoAndStop`에 전달되는 샘플 시간 |
| `ruler` | 이 뷰의 눈금자. 기본값은 비어 있으며 원본 장면의 안내선을 상속하지 않음 |

SizeAdapt 리플로우는 `run()` 옵션이 아닌 `preferences.sizeAdapt.enabled`로 제어됩니다.

## 재생, 전환 및 편집

| API | 용도 |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | 활성 장면 또는 장면 목록의 격리된 복사본 읽기 |
| `switchScene(sceneId)` | 장면 전환을 대기열에 추가하고 실행 취소/다시 실행에 포함 |
| `play(time?)` / `stop(time?)` / `seek(time)` | 장면 재생, 정지 또는 탐색 |
| `setPlaying(playing)` | 재생 설정; 시간이 필요하면 먼저 `seek()` 호출 |
| `setSafeAreaEnabled(enabled)` | 안전 영역 표시 또는 숨기기 |
| `exportScene*()` | 복제된 현재, 선택된 또는 모든 JSONScene 데이터 내보내기 |
| `recreate()` / `reproduce(input)` | 현재 상태 또는 캡처된 스냅샷에서 재구성 |

`switchScene()`은 `Promise<SceneSwitchResult>`를 반환합니다. 완료를 기다린 뒤 `result.ok`를 확인하세요. 장면 전환은 내부 대기열에서 순서대로 실행됩니다. `run()`과 `reproduce()`를 동시에 호출하지 마세요.

Store나 런타임 Player에 직접 쓰지 말고 `command.execute()` 또는 `operations`를 사용하여 데이터를 편집하세요. SceneArtis는 실행 취소/다시 실행을 포함하여 Item 편집을 JSONScene에 다시 동기화합니다.

## 지속성, 복구 및 정리

`scene.datachange`의 페이로드는 `ArtisData`입니다. 눈금자를 포함한 편집 상태는 `exportSnapshot()`으로 저장하고 `reproduce()`로 복원하세요. `exportScene*()`는 눈금자를 제외한 재생용 JSON을 내보냅니다. 빈번한 저장에는 디바운스, 병합 또는 버전 관리를 적용하세요.

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

`run()` 전에 `scene.loaded`, `artis.ready`, `artis.error`, `renderer.contextlost`를 구독하세요. 초기화 오류 후 또는 언마운트 시 `dispose()`를 호출하고 호스트 리스너를 제거하세요. 재생 및 읽기 전용 표시는 호스트 권한 부여를 대체하지 않습니다.

## 통합 체크리스트

- `sources`: 하나 이상의 소스를 제공하세요. 원격 자산에 대해 CORS를 허용하거나 파싱된 객체를 전달하세요.
- `safeArea` 순서는 `[top, bottom, left, right]`입니다.
- Commands/Operations를 통해 편집하고 `exportSnapshot()`로 지속하세요.
- `run()`과 `reproduce()`를 동시에 실행하지 마세요. 해제 시 dispose하세요.

전체 타입은 [Artis API 참조](../../api/artis/)를 참조하세요.
