# Gizmo 모양 및 상호작용 구성

GizmoConfig는 `preferences`와 별도의 설정 API를 통해 선 너비, 색상, 브러시, 마스크, 확대/축소 간격 및 핸들을 설정합니다. 내장 정의, 기본값 및 타입은 `@galacean/effects-plugin-editor-gizmo`의 2D 내보내기와 [Artis API](../../api/artis/)를 따릅니다.

## 생성 시 기본값

`gizmoConfig(definition, partial)`를 사용하여 정의와 재정의를 결합합니다:

```ts
import { Artis, gizmoConfig, maskConfig, viewportNavigationConfig } from '@galacean/artis'

const artis = new Artis(container, {
  gizmoConfigs: [
    gizmoConfig(maskConfig, { brushSize: 30 }),
    gizmoConfig(viewportNavigationConfig, { zoomStep: 0.05 }),
  ],
})
```

재정의는 `ConfigManager.set` 병합 의미론을 재사용합니다: 부분 값에 존재하는 필드만 대체되며, 다른 필드는 기본값을 유지합니다. 하나의 토큰에 대한 여러 재정의는 배열 순서대로 병합됩니다. 생성 시 재정의는 제품 기본 기준선이며 잠금이 아닙니다.

`preferences`와 `gizmoConfigs`는 별개입니다: 전자는 최종 사용자 환경설정을 저장하고, 후자는 제품 상호작용 및 시각적 기본값을 정의합니다. 초기화 시 눈금자의 `enabled`와 `linesVisible`은 `preferences.ruler`의 값을 사용합니다.

## 런타임에서 읽기 및 업데이트

```ts
const configs = artis.gizmoManager.configs
const current = configs.get(maskConfig)
configs.set(maskConfig, { brushSize: current.brushSize + 4 })

const off = configs.onChange(maskConfig, change => {
  console.log(change.partial, change.previous, change.current)
})

configs.reset(maskConfig)
off()
```

| API | 동작 |
| --- | --- |
| `get(definition)` | 첫 읽기 시 기본값을 초기화하고 동결된 읽기 전용 복사본을 반환합니다 |
| `set(definition, partial)` | 부분 값을 얕은 병합하며, 값이 변경되지 않으면 이벤트를 발생시키지 않습니다 |
| `reset(definition)` | 정의 기본값을 복원합니다 |
| `onChange(definition, listener)` | 하나의 토큰을 구독하고 구독 해제 함수를 반환합니다 |

`get()`에서 반환된 객체나 그 중첩 값을 변경하지 마십시오. 내장 구성은 주로 필드 검사를 위해 TypeScript를 사용하며, 추가 런타임 검증은 정의가 `validate`를 선언할 때만 실행됩니다.

## 내장 구성 패밀리

주요 내장 토큰은 다음과 같습니다:

| 용도 | 구성 |
| --- | --- |
| 휠 확대/축소 및 패닝 | `viewportNavigationConfig` |
| 눈금자 표시, 안내선 상호작용과 스냅 | `rulerConfig` |
| 뷰포트 경계, 외부 마스크 및 안전 영역 | `viewportOverlayConfig` |
| 사전 선택, 영역 선택 및 비디오 미리보기 | `selectionPreviewConfig` |
| 이동/크기 조정 스냅 가이드 | `selectionSnapConfig` |
| 변형 와이어프레임, 핸들, 레이블 및 항목 아이콘 | `resizeSelectionConfig` |
| 이미지 자르기 및 확장 그리드 | `imageCutConfig`, `imageExpandConfig` |
| 브러시 마스크 | `maskConfig` |
| 정밀 Sprite 텍스트 편집 상자 | `spriteTextEditConfig` |
| 비디오/생성기 피드백 아이콘 | `iconConfig` |
| 항목 생성 와이어프레임 | `itemCreateConfig` |
| 로딩 셰이더 | `loadingConfig` |
| Effects 자식 항목 편집 | `effectsEditModeConfig` |

정확한 필드, 기본값 및 타입은 매뉴얼에서 두 번째 전체 필드 표를 유지하는 대신 [Artis API](../../api/artis/)의 구성 타입을 사용하십시오.

## SceneArtis 차이점

생성 후 SceneArtis는 `viewportOverlayConfig.outerMaskEnabled`를 `false`로 강제합니다. 이 필드에 대한 생성 시 재정의는 유지되지 않습니다. 제품에 외부 마스크가 필요한 경우 인스턴스를 생성한 후 런타임 ConfigManager를 통해 설정하십시오.

## 사용자 정의 구성

사용자 정의 Gizmo는 `defineConfig`로 비즈니스 접두사가 붙은 토큰을 정의하고 이를 `ArtisOptions.gizmoConfigs`에 추가할 수 있습니다. 동일한 ID를 가진 서로 다른 정의는 충돌합니다. 내장 Gizmo의 색상은 `0xRRGGBBAA` 형식입니다(예: 불투명한 파란색 `0x3B82F6FF`). 마지막 두 자리는 알파 값으로, `00`은 완전 투명, `FF`는 불투명을 뜻합니다. 반투명 채우기는 색상 값에 알파를 지정하며, 별도의 알파 설정 필드는 더 이상 사용하지 않습니다. 다양한 DPR 및 확대/축소 수준에서 선 너비, 히트 거리 및 핸들 크기를 검증하십시오.

사용자 정의 Gizmo 및 State 수명 주기 지침은 [Extensions](../developer-extensions/)를 참조하십시오.
