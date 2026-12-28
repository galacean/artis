# Artis Canvas 통합

Artis는 브라우저에서 실행되며, 0이 아닌 크기를 가진 마운트된 컨테이너가 필요합니다. 이 예제는 최소한의 생명주기를 보여줍니다: 인스턴스 생성, 항목 로드, 그리고 폐기입니다.

## 통합 참고 사항

- 클라이언트에서 인스턴스를 생성하세요. SSR 페이지에서는 컨테이너가 마운트될 때까지 기다리세요.
- 생성 전에 컨테이너에 안정적이고 0이 아닌 크기를 부여하세요.
- 인스턴스당 한 번 `run()`를 호출하세요. 전체 문서를 교체하려면 이전 인스턴스를 폐기하고 새 인스턴스를 생성하세요.
- 실행 취소 가능한 쓰기에는 Commands/Operations를 사용하세요. 런타임 Player ID가 아닌 비즈니스 Schema를 영속화하세요.
- 컴포넌트가 언마운트되거나 라우트가 변경될 때 `dispose()`를 호출하고 호스트 이벤트 리스너를 제거하세요.

모드 선택 및 실행 입력은 [Artis API](../../api/artis/) 및 [SceneArtis 통합 주제](../developer-scene/)를 참조하세요.

## 설치 및 브라우저 환경

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math`는 피어 의존성입니다. 패키지에서 선언한 버전을 사용하세요. Artis는 브라우저 DOM, Canvas, WebGL이 필요합니다. SSR 애플리케이션에서는 클라이언트 컨테이너가 마운트된 후 인스턴스를 생성하세요. 컨테이너에 안정적이고 0이 아닌 크기를 부여하세요:

```css
.artis-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 1px;
  min-height: 1px;
  overflow: hidden;
}
```

## 최소 통합

필요한 이벤트는 `run()` 전에 구독합니다. 인스턴스마다 `run()`은 한 번만 호출하고 문서 전체를 바꿀 때는 기존 인스턴스를 해제한 뒤 새로 만듭니다.

```ts
import { Artis, ArtisItemType } from '@galacean/artis'
import type { ItemSchema } from '@galacean/artis'

const items: ItemSchema[] = [{
  type: ArtisItemType.TEXT,
  id: 'title',
  name: 'Title',
  property: {
    position: [120, 80],
    width: 320,
    text: 'Hello Artis',
    fontSize: 48,
    fontFamily: 'sans-serif',
    lineHeight: 56,
    color: [0, 0, 0, 1],
  },
}]

export async function mountCanvas (container: HTMLElement): Promise<() => void> {
  const artis = new Artis(container, { enableHistory: true })
  const onReady = (): void => console.info('Artis ready')
  artis.on('artis.ready', onReady)
  try {
    await artis.run({ items })
  } catch (error) {
    artis.dispose()
    throw error
  }

  return () => {
    artis.off('artis.ready', onReady)
    artis.dispose()
  }
}
```

초기화가 실패한 경우와 언마운트 시 모두 인스턴스를 폐기하세요.

## 생성 옵션

초기 인스턴스 상태에는 `ArtisOptions`를 사용하세요. 런타임 변경에는 해당 네임스페이스를 사용하세요.

| 필드 | 기본값 | 용도 |
| --- | --- | --- |
| `background` | 미설정 | `color`, `image`, `chess-board` 또는 `dot-board` 배경 |
| `enableHistory` | `true` | 실행 취소 가능한 명령 기록 |
| `maxHistoryLength` | `100` | 히스토리 제한; 1 이상의 정수여야 함 |
| `states` / `defaultState` | `[]` / `move` | 추가 State 및 초기 State ID |
| `preferences` | 내장 기본값 | 초기 페이지, 항목, 눈금자, 스크린샷, 크기 적응 및 비동기 로딩 환경설정 |
| `gizmoConfigs` | `[]` | 제품 수준 Gizmo 재정의; 배열 순서대로 병합됨 |
| `perf` | `false` | 생성 중 성능 수집 활성화; 보고서를 받으려면 모니터가 여전히 필요함 |
| `fallbackSize` | `[1024, 1024]` | 누락되거나 유효하지 않은 리소스 크기에 대한 대체값; 두 값 모두 양의 유한수여야 함 |
| `fontLoadMaxAttempts` | `3` | 첫 번째를 포함한 최대 폰트 로드 시도 횟수; 최소값은 1 |
| `editGotoPlaying` | `true` | 편집 새로고침 후 Renderer가 재생을 계속할지 여부 |
| `assetImportProvider` | 미설정 | 호스트 파일 업로드 및 Effect 전처리 기능 |
| `contextRecovery` | 미설정 | WebGL 컨텍스트 손실 및 복구 콜백; 설정하면 복구가 활성화됨 |

`preferences`는 최종 사용자 환경설정이고, `gizmoConfigs`는 제품 상호작용 기본값입니다. 이 둘은 서로 교환할 수 없습니다. [Gizmo 구성](../developer-gizmo-config/) 및 [Artis API](../../api/artis/)를 참조하세요.

## 쓰기, 히스토리 및 영속화

History에 들어가야 하는 변경은 `artis.command` 또는 Command 기반 `artis.operations` 메서드를 통해 라우팅하고, 비동기 Command `completion`를 await하세요:

```ts
const create = artis.command.execute('item.create', { schemas: [schema] })
await create.completion

const update = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [160, 80] },
})
await update.completion

if (artis.history.canUndo()) artis.history.undo()
```

`artis.command.executePlan()`는 지원되는 동기 명령 두 개에서 네 개를 하나의 실행 취소 가능한 트랜잭션으로 그룹화합니다. 각 단계의 `commandId`가 `args`의 완료 및 타입 검사를 결정합니다. 단계 배열의 타입을 지정하려면 `AtomicCommandStep`를 사용하고, 현재 인스턴스에 등록된 지원 명령을 찾으려면 `getAtomicPlanCommands()`를 사용하세요.

```ts
artis.command.executePlan([
  { commandId: 'transform.move', args: { itemIds: ['title'], deltaPosition: [24, 0] } },
  { commandId: 'item.setVisibility', args: { itemIds: ['label'], visible: true } },
])
```

`artis.item.getItemSchemas(undefined, true)`로 가져온 `items`와 `artis.operations.rulerData`로 가져온 `ruler`를 함께 영속화하세요. 저수준 Elements, Items, Store 또는 Player 객체를 직접 수정하면 History에 들어가지 않으며 동기화를 우회할 수 있습니다. `scene.datachange`는 드래그 및 비동기 리소스 업데이트 중에 자주 발생할 수 있습니다. 디바운스, 스로틀 또는 버전별 영속화를 사용하세요.

비즈니스 ID는 Player 런타임 ID와 다를 수 있습니다. 안정적이고 고유한 비즈니스 ID만 영속화하세요. 일반적인 네임스페이스에는 `element`, `operations`, `item`, `command`, `history`, `selection`, `view`, `states`, `gizmos`, `preferences`, `keybinding` 및 `screenshot`가 포함됩니다. 전체 심볼과 타입은 [API 참조](../../api/artis/)를 참조하세요.

## 이벤트, 오류 및 복구

`run()`를 호출하기 전에 `artis.ready`, `scene.loaded` 및 비즈니스 이벤트를 구독하세요. 영속화를 큐에 넣으려면 `scene.datachange`를 사용하고, 호스트 진단에는 `artis.error` / `artis.warning`를 사용하세요. 페이로드, 타이밍 및 복구 동작은 [이벤트 및 상태](../developer-events/)를 참조하세요.

`contextRecovery`가 구성되면 Artis가 WebGL 컨텍스트 손실 및 복구를 처리합니다. 복구 중에는 쓰기가 차단될 수 있습니다. `recreate()`는 새 인스턴스를 반환합니다. 비즈니스 리스너는 이전 인스턴스에서 이전되지 않으므로 참조를 교체하고 다시 바인딩하세요. 재생성 전에 명령과 비동기 리소스 작업이 완료될 때까지 기다리세요.

## 에셋, 스크린샷 및 UMD

호스트는 로컬 이미지, 비디오 및 Effect 가져오기를 위해 `assetImportProvider`를 제공합니다. 부분 스크린샷에는 `artis.screenshot.generateByItemIds()`를 사용하세요. HTML Cards는 다른 요소와 결합되기 전에 현재 크기로 래스터화됩니다.

### 카드 캡처

포스터를 내보낼 때는 캔버스의 회전과 자르기를 반영하고, 웹 버튼에 주석을 달 때는 클릭 시 카드에 보이는 영역을 사용합니다. 두 경우 모두 `artis.screenshot` 으로 캡처합니다.

```ts
const card = await artis.screenshot.captureCard(id, {
  cardCaptureMode: 'viewport',
  cardPixelRatio: 2,
});

const preview = await artis.screenshot.generateByItemIds(ids, {
  cardCaptureMode: 'viewport',
  onCardCaptureFailure: 'placeholder',
});
```

`captureCard` 는 장면 변환 전의 PNG 데이터 URL을 반환합니다. 기본 정책 `fail` 에서는 카드 캡처가 실패한 그룹이 `undefined` 를 반환하고 다른 그룹은 계속 내보낼 수 있습니다. `placeholder` 는 원래 위치에 누락 표시를 그립니다. `cardCaptureStyle` 은 캡처 중에만 적용됩니다.

SDK가 만든 격리 HTML 카드에는 스크립트와 Blob 모듈을 허용하세요. ESM에서는 첫 캡처 시 로드하는 `dist/capture/` 를 유지하세요. 자체 HTTP 미리보기를 제공하는 Node 호스트는 `@galacean/artis/capture` 에서 `captureAssets` 를 가져와 iframe 진입 응답 끝에 `bridge` 내용을 인라인 스크립트로 추가합니다. 같은 주소의 `?__artis_capture=v1` 요청에는 `renderer` 를 JavaScript 모듈로 제공합니다. 두 파일 모두 미리보기의 접근 제어와 CSP를 따릅니다. 격리된 외부 페이지에는 캡처 스크립트가 필요합니다.

UMD 배포의 경우 GE 런타임을 먼저 로드한 다음 의존성 순서대로 플러그인을 로드하고, Artis를 마지막에 로드하세요. `editor-gizmo`는 GUI, 리치 텍스트 및 멀티미디어 플러그인에 의존합니다. 전역 이름과 전체 스크립트 예제는 [패키지 UMD 참조](https://github.com/galacean/artis/blob/HEAD/packages/artis/README.md#load-the-umd-build-from-a-cdn)를 참조하세요. 프로덕션에서는 CDN 에셋을 자체 호스팅하세요.

### Artis App 뷰어에 주석 연결하기

신뢰할 수 있는 뷰어의 마운트 함수에서 선택적 `DocumentContext.annotation` 을 사용합니다. 캔버스에서 현재 슬라이드를 선택하거나 뷰어 버튼으로 `request()` 를 호출해 편집 가능한 초안을 엽니다. 사용자가 전송해야 작업이 생성됩니다.

```ts
const current = () => ({
  id: pages[index],
  label: title,
  role: 'slide',
  metadata: { page: index + 1, source: pages[index] },
});
const surface = context.annotation?.registerSurface({
  id: 'slides.page',
  hitTest: () => current(),
});
button.onclick = () => surface?.request({ target: current() });
return () => surface?.dispose();
```

카드마다 Surface 하나를 등록하고 같은 문서 버전에서 개체 ID를 유지합니다. `hitTest([x, y], signal)` 의 상대 좌표는 가시 영역의 왼쪽 위 `[0, 0]` 부터 오른쪽 아래 `[1, 1]` 까지입니다. 비동기 응답이 350밀리초 안에 없으면 일반 캔버스 주석으로 전환합니다. 선택 사항인 `rect` 의 왼쪽, 위쪽, 너비, 높이도 같은 단위입니다. `metadata` 에는 사용자가 공유할 정보만 넣으세요.

결과의 `controls` 로 색상, 범위, 목록, 스위치를 정의합니다. `applyControl(id, value, phase)` 에서 `preview`, `preview-original`, `reset` 을 처리해 미리 보기, 원본 비교, 복원을 지원하세요. 미리보기는 작품에 저장하지 않습니다. 메시지에는 변경된 항목의 이전 값과 제안 값이 담깁니다.

## 통합 체크리스트

- 컨테이너가 마운트되어 있고 생성 전에 0이 아닌 크기를 가집니다.
- 항목 ID는 고유하고 안정적입니다. 비즈니스 영속화는 Player ID를 저장하지 않습니다.
- 쓰기는 Commands/Operations를 통해 이루어지며, 비동기 작업은 await됩니다.
- 고빈도 데이터 이벤트는 병합됩니다.
- 호스트 리스너가 제거되고 언마운트 시 `dispose()`가 호출됩니다.
- 가져오기는 `@galacean/artis` 패키지 루트에서 이루어집니다.

## Canvas 전용 제품에 여전히 필요한 것

위의 생명주기는 에이전트, 데몬, 모델 자격 증명 또는 Studio 협업 서비스가 필요하지 않습니다. 필요에 따라 자체 도구, 영속화, 에셋 및 내보내기를 추가하세요.

`items`와 `ruler`를 서비스에 저장하고 다시 열 때 `run({ items, ruler })`를 통해 새 인스턴스에 전달하여 비즈니스 항목과 눈금자 데이터를 복원하세요. `scene.datachange` 이벤트는 백엔드가 저장했음을 증명하지 않습니다. 스로틀링, 실패한 요청 및 버전 순서를 처리하고 저장 상태를 표시하세요.

안정적인 리소스 URL을 사용하세요. 스크린샷은 편집 가능한 스키마를 대체하지 않습니다. 모델을 도입하지 않고 요소 유형별로 내보내기 기능을 구성하세요. 나중에 [에이전트 통합](../developer-agent-integration/)을 따라 제품 셸을 재구축하지 않고 Bridge를 추가하세요.
