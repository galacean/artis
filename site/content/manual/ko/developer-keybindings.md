# Artis 키보드 단축키 구성

Artis는 키 조합을 Command 또는 사용자 정의 핸들러에 매핑하는 `artis.keybinding`를 제공합니다. Command는 History에 진입할 수 있습니다. 핸들러는 실행 취소/다시 실행, 편집 모드 종료와 같은 비명령 작업이나 런타임 컨텍스트가 필요한 작업에 적합합니다.

## 기본 제공 단축키

기본 프로필은 `default`입니다. `Cmd`는 플랫폼 독립적입니다. macOS에서는 `metaKey`와, Windows/Linux에서는 `ctrlKey`와 일치합니다.

| Command | 기본 단축키 | 동작 |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | 실행 취소 / 다시 실행 |
| `item.delete` | `Delete` | 선택한 항목 삭제 |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | 그룹화 / 그룹 해제 |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | 정렬 |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | 가로 / 세로 가운데 정렬 |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | 가로 / 세로 균등 배분 |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | 맨 앞으로 가져오기 / 맨 뒤로 보내기 |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | 한 레이어 앞으로 / 뒤로 이동 |
| `selection.all` | `Cmd+A` | 모두 선택 |
| `state.exitToMove` | `Esc` | 현재 State를 나가 Move로 전환 |
| `text.exit` | 텍스트 편집 중 `Esc` | 텍스트 편집 종료 |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | 확대 / 축소 |
| `viewport.resetZoom` | `Cmd+0` | 확대/축소 초기화 |
| `viewport.fit` | `Cmd+Shift+0` | 뷰포트에 맞추기 |

`Esc`는 상호 배타적인 범위에서 재사용할 수 있습니다. 텍스트 편집 외부에서는 Move로 나가고, 텍스트 편집 중에는 텍스트 편집을 종료합니다. textarea/input에 포커스가 있을 때는 `global` 바인딩을 건너뛰고 `editing` 바인딩만 허용됩니다.

## 바인딩 등록 및 관리

`commandId` 또는 `handler`를 등록합니다.

```ts
artis.keybinding.register({
  id: 'vendor.panRight',
  combo: { key: 'arrowright', alt: true },
  commandId: 'viewport.move',
  args: { deltaX: 16, deltaY: 0 },
})

artis.keybinding.register({
  id: 'vendor.save',
  combo: { key: 's', ctrl: true },
  handler: () => saveCurrentScene(),
  label: 'Save',
})

artis.keybinding.setKey('item.delete', { key: 'x', ctrl: true })
artis.keybinding.disable('item.delete')
artis.keybinding.enable('item.delete')
artis.keybinding.unregister('vendor.save')
```

기본 제공 command를 선택하면 해당 `args`에 대한 완성 및 타입 검사가 활성화됩니다. command가 빈 객체를 허용하는 경우 `args`를 생략합니다. 바인딩을 별도로 선언할 때 command의 매개변수 타입을 유지하려면 `KeyBindingSpec<'viewport.move'>`를 사용합니다.

기본 제공 바인딩 등록을 해제하면 삭제되지 않고 비활성화됩니다. 사용자 정의 바인딩은 제거됩니다. `getAll()`는 활성 프로필의 바인딩을 읽습니다. `on()`는 등록, 키 변경, 활성화 상태, 프로필 변경을 구독하고 구독 해제 함수를 반환합니다.

## 충돌 및 프로필

- `register` / `setKey`는 다른 ID가 동일한 범위에서 같은 조합을 사용할 때 `DuplicateComboError`를 발생시킵니다.
- 서로 다른 범위는 Escape와 같이 상호 배타적인 상태에 대해 동일한 조합을 재사용할 수 있습니다.
- `force` 재정의는 없습니다. 먼저 현재 소유자의 등록을 해제하거나 변경하십시오.
- 사용자 정의 프로필에는 `saveProfile(id)`, `switchProfile(id)`, `deleteProfile(id)`를 사용합니다. `default` 프로필은 삭제할 수 없습니다.

키 재정의 및 비활성화 상태는 localStorage에 저장되며, 활성 프로필은 별도로 저장됩니다. 프라이버시 모드나 SSR을 포함하여 localStorage가 없는 환경에서는 메모리 내 저장소로 대체됩니다. 핸들러와 command ID는 유지되지 않습니다. `pauseAll()`는 런타임 전용입니다. `artis.keybinding`는 현재 `LocalStorageKeyBindingStore`를 사용하며 공개된 사용자 정의 저장소 주입 지점이 없습니다.

키보드 이벤트는 런타임 `Control`에서 발생합니다. 일치하는 바인딩은 이벤트를 수락하므로 Gizmo에도 함께 디스패치되지 않습니다. 일치하지 않는 이벤트는 원래 경로를 따릅니다(예: 스페이스로 팬).

전체 `KeyBindingStore` 및 바인딩 타입은 [Artis API reference](../../api/artis/)를 참조하십시오.
