# Element Editor UI 통합

`@galacean/design-system-ui`는 React 폼과 HTML 미리보기를 제공합니다. `@galacean/design-system/element-editor`는 프레임워크 독립적인 스키마, 필드 바인딩, 편집 트랜잭션을 제공합니다. 호스트는 선택 범위, 전역 히스토리, 권한, 문서 영속성을 소유합니다.

## 비즈니스 요소 선택

`ElementEditorSchema`로 편집 가능한 필드와 선택 범위를 정의하세요. 패키지의 내장 패널을 변경할 필요는 없습니다. SVG 요소 예시:

```tsx
import { useEffect, useState } from 'react'
import { SchemaElementEditor } from '@galacean/design-system-ui'
import type { ElementEditorSchema } from '@galacean/design-system/element-editor'
import type { Artis } from '@galacean/artis'

const schema: ElementEditorSchema = {
  id: 'my-svg-editor',
  selection: { namespace: 'svg', excludeSelector: 'defs, clipPath, mask, symbol, metadata' },
  sections: [{ title: 'Appearance', fields: [
    { key: 'fill', label: 'Fill', control: 'color', binding: { kind: 'style', property: 'fill' } },
    { key: 'strokeWidth', label: 'Stroke width', control: 'number', min: 0,
      binding: { kind: 'attribute', name: 'stroke-width' } },
  ] }],
}

export function SvgEditor ({ artis, cardId }: { artis: Artis; cardId: string }) {
  const [element, setElement] = useState<Element | null>(null)
  useEffect(() => {
    const targeting = artis.htmlCard.elementTargeting
    const off = targeting.on('selectionchange', selection => setElement(selection?.element ?? null))
    const entered = targeting.enter(cardId, { ...schema.selection, selectableRoot: 'body' })
    if (!entered) off()
    return () => { off(); if (entered) targeting.exit() }
  }, [artis, cardId])
  return <SchemaElementEditor schema={schema} element={element} />
}
```

선택 규칙은 iframe 클릭/호버, 호스트 히트 테스트, 프로그래밍 방식의 `select()`, 반환 메시지 검증에 일관되게 적용됩니다. 카드의 규칙을 업데이트하면 해당 선택 세션이 재생성됩니다. HTML 및 SVG 비즈니스 흐름에는 명시적인 네임스페이스와 포함/제외 선택자를 지정하세요.

## 필드와 바인딩

필드는 `key`, `label`, `control`, `binding`와 함께 `options`, `min/max/step`, `defaultValue`, `validate`, `visibleWhen`를 선언할 수 있습니다.

| 바인딩 | 동작 |
| --- | --- |
| `{ kind: 'style', property }` | 작성되었거나 계산된 CSS를 읽고 씁니다. Tailwind가 값을 표현할 수 없을 때 인라인 CSS로 폴백할 수 있습니다 |
| `{ kind: 'attribute', name }` | 정확한 속성을 읽고 쓰며 대소문자를 보존합니다. `null` 또는 빈 문자열은 속성을 제거합니다 |
| `{ kind: 'text' }` | 리프 텍스트를 편집합니다. 구조를 보존하기 위해 자식 요소가 존재할 때 쓰기를 거부합니다 |
| `{ kind: 'handler', name }` | 호스트에 등록된 `ElementEditorFieldHandler`에 위임합니다 |

단위 없는 값에는 `number`를, CSS 길이에는 `length`를 사용하세요. `length` 필드는 단위, 프리셋, 사용자 정의 기본값을 정의할 수 있습니다. `auto`와 같은 키워드는 단위가 아닌 프리셋입니다. `calc()`, `var()`, 안전하게 파싱할 수 없는 값은 조용히 덮어쓰지 말고 보존하세요.

정확히 일치하는 경우에만 Token 제안을 표시하세요. Token, 고정 값, 분리된 값은 사용자가 명시적으로 선택한 후에만 기록하세요. `tailwindClassToken`, `detachToken`와 같은 편집 의도를 트랜잭션을 통해 전달하세요. 최종 CSS 값만 전송하지 마세요.

## 히스토리와 영속성

`SchemaElementEditor`는 기본적으로 로컬 실행 취소, 다시 실행, 초기화를 제공합니다. 호스트 전체 히스토리의 경우 `onMutation(mutation)`를 전달하고 호스트가 `undo/redo`를 호출하도록 하세요. 로컬 컨트롤을 숨기려면 `showActions={false}`를 설정하세요. `changed`가 false일 때는 새 히스토리 항목을 기록하지 마세요.

간단한 흐름의 경우 `schema`와 `element`를 전달하세요. 선택 변경이나 패널 언마운트 전반에 걸쳐 세션을 유지하려면 호스트가 `createElementEditorSession()`를 생성하고 캐시하도록 하세요. 렌더링할 때마다 새 세션을 생성하지 마세요. 세션 중에는 스키마를 안정적으로 유지하고 필드나 선택 규칙이 변경될 때 `schema.id` / `sessionKey`를 명시적으로 변경하세요.

영속성은 호스트에 속합니다. HTML 문서의 경우 폼 값만 저장하면 SVG/DOM 트리가 손실되므로 완전한 정규 문서를 직렬화하세요. 비동기 폰트 로딩에서 반환된 실행 취소/다시 실행 작업을 호스트 트랜잭션에 포함하세요.

## 사용자 정의 컨트롤과 폰트

복잡한 필드에는 `ElementEditorFieldHandler`를 등록하세요. 사용자 정의 컨트롤은 `renderField()`를 사용하며 연속 드래그/입력 후 히스토리 그룹을 닫기 위해 `onInteractionEnd()`를 호출합니다.

`HtmlElementQuickEditPanel`의 `renderField`는 일반 스타일 행의 컨트롤을 대체하고 `getFieldOptions`는 자리 표시자, 인라인 불투명도의 읽기 전용 상태, 취소 콜백을 설정합니다. `ElementEditorFieldControl`의 `dropdown`은 선택 필드에 드롭다운을 활성화하고 `opacityInputReadOnly`는 색상 필드의 인라인 불투명도 입력을 읽기 전용으로 만듭니다.

폰트 선택은 호스트 폰트 라이브러리와 시스템 폰트에서 가져옵니다. 웹 폰트를 로드하려면 호스트의 `resolveStylesheets`와 함께 `prepareElementFont()`를 사용하세요. 로딩이 성공한 후에만 스타일을 적용하세요. 실패 시 새로 추가된 스타일시트를 제거하고 원래 값을 보존하세요. 호스트는 폰트 URL, 프록시, 영속성을 구성합니다. SDK는 비즈니스 도메인을 내장하지 않습니다.

## 통합 체크리스트

- HTML/SVG 선택 범위가 격리되어 있고 포인터 선택이 프로그래밍 방식의 `select()`와 일치합니다.
- 폼을 열고, 기본값을 읽고, 요소를 전환해도 DOM에 쓰기가 발생하지 않습니다.
- 편집, 배치 트랜잭션, 실행 취소/다시 실행, 초기화가 값과 Token 바인딩을 복원합니다.
- 관련 없는 속성이 보존되고 텍스트 쓰기가 자식이 있는 요소를 대체할 수 없습니다.
- 전체 문서를 저장하고 다시 연 후에도 노드 트리, 속성, 스타일이 그대로 유지됩니다.
