# 데이터 계약, 아키텍처 및 런타임 요구사항

Artis는 비즈니스 데이터, Command/History, State 기반 캔버스 상호작용, Player 프로젝션 및 장면 내보내기를 하나의 인스턴스에 결합합니다. 호스트는 UI, 권한, 업로드 및 네트워크 지속성을 소유하며, Artis는 편집 세션 내에서 일관성을 유지합니다. 읽기 전용 State와 재생은 상호작용 제약 조건이며 서버 측 권한 부여가 아닙니다.

## Artis 및 SceneArtis의 진실 공급원

| 모드 | 초기 입력 | 편집 진실 공급원 | 지속성 출력 |
| --- | --- | --- | --- |
| `Artis` | `ArtisRunInput` | `items` / `ruler` | `artis.item.getItemSchemas(undefined, true)` + `artis.operations.rulerData` |
| `SceneArtis` | `JSONScene`, URL 또는 여러 소스 | `JSONScene` + `items` / `ruler` | `exportSnapshot()` |

Artis는 요소 배열을 소유하는 제품에 적합합니다. SceneArtis는 재사용된 Effects 출력, 여러 장면 및 크기 변형에 적합합니다. 두 모드 모두 Command를 사용하여 History와 런타임 동기화를 유지합니다. JSONScene, Store 및 Player를 함께 직접 변경하지 마십시오.

## ID 및 쓰기 경계

Artis에는 비즈니스 Item ID, Effects 런타임 Item ID 및 Scene ID가 있습니다. 공개 선택, 이벤트, Command 인수 및 item API는 비즈니스 ID를 사용합니다. Player ID는 런타임 매핑이며 지속되어서는 안 됩니다. Scene ID는 `activeSceneId`, 장면 전환 및 장면별 내보내기를 지원합니다. 배열 인덱스는 현재 스냅샷에만 유효합니다.

실행 취소, 재실행 및 지속성이 필요한 경로 변경은 Command를 통해 라우팅합니다:

```ts
const command = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [280, 180] },
})
await command.completion
```

Store, Player 또는 객체 속성에 대한 직접 쓰기는 자동으로 History에 입력되지 않습니다. 비동기 리소스 변경을 서버에 커밋하기 전에 `completion`를 기다리십시오.

## 이벤트 및 지속성

- `scene.datachange`를 사용하여 지속성을 트리거하되, 드래그 및 비동기 리소스 업데이트 중에 자주 발생할 수 있으므로 버전별로 디바운스, 스로틀 또는 병합하십시오.
- 로컬 속성 패널 새로 고침에는 `item.propertychange`를, 선택 UI에는 `selection.change`를 사용하십시오.
- `SceneArtis`: `scene.datachange`의 페이로드는 `ArtisData`입니다. 눈금자를 포함한 편집 상태는 `exportSnapshot()`으로 저장하고 `reproduce()`로 복원하세요. `exportScene*()`는 눈금자를 제외한 재생용 JSON을 내보냅니다.
- `exportScene*()`는 격리된 복사본을 반환합니다. 이를 수정해도 내부 Store는 변경되지 않습니다.

## Agent Studio 공유 캔버스 경계

Agent Studio는 애플리케이션 계층에서 Yjs 문서를 사용하여 동일한 프로젝트의 창을 동기화하며, 지속성은 데몬에서 처리됩니다. 브라우저 바인딩은 공유 항목을 Artis로 프로젝션합니다. 뷰포트, 선택 및 렌더 캐시는 로컬로 유지됩니다. 실행 취소는 현재 창에서 시작된 변경을 추적합니다.

데몬은 캔버스 문서, 버전 및 조건부 커밋 영수증을 `app.sqlite`에 저장합니다. 데이터베이스는 스키마 1을 사용하며 프로젝트 및 대화 제목의 출처를 기록합니다. 개발 검증에는 별도의 `ARTIS_AGENT_DATA_DIR`를 사용하십시오. 배포 및 저장 세부 정보는 [데몬 참조](https://github.com/galacean/artis/blob/HEAD/apps/daemon/README.md)를 참조하십시오.

이는 Agent Studio 통합이며 Artis 또는 공개 Canvas Bridge의 자동 멀티플레이어 지원이 아닙니다. 사용자 정의 호스트는 여전히 전송, 지속성, 권한 및 기록 정책을 구현합니다. Agent Studio 제안 커밋은 저장된 버전과 콘텐츠 해시를 확인합니다. 수동 편집 병합은 제안 유효성 검사를 우회하지 않습니다.

## 수명 주기 및 시스템 경계

`BaseArtis` 컴포지션 루트는 Item, Command, History, State, Gizmo, Selection, View, Preferences 및 선택적 기능을 조립합니다. Effects Player는 런타임 프로젝션입니다. SceneArtis는 Command 및 실행 취소/재실행 후 편집을 JSONScene으로 다시 동기화합니다. 폐기는 Player, Gizmo, DOM 리스너, 구독 및 GPU 리소스를 해제합니다. 인스턴스는 `dispose()` 후에 재사용할 수 없습니다.

비즈니스 확장은 Store, Renderer, Player 어댑터 또는 내부 배선이 아닌 패키지 루트 API에 의존해야 합니다. 공개 유형 및 멤버는 [Artis API](../../api/artis/)를 참조하십시오.

## 브라우저 및 리소스 요구사항

Artis는 최신 ES 모듈, DOM, Canvas 및 WebGL을 요구합니다. 구성 전에 컨테이너를 0이 아닌 크기로 마운트하십시오. 숨겨진 컨테이너가 표시되면 레이아웃을 재평가하십시오. 브라우저 정책 또는 드라이버는 WebGL 컨텍스트 생성 또는 복구를 방지할 수 있습니다.

원격 이미지, 비디오, 글꼴 및 JSONScene 리소스는 브라우저 CORS 및 MIME 요구사항을 충족해야 합니다. 호스트는 리소스 시간 초과, 폴백, 컨텍스트 손실 복구, 메모리 압력 및 폐기를 처리해야 합니다. 저장소 Browserslist는 정적 린트 기준선이며 호환성 보장이 아닙니다. 릴리스 전에 실제 대상 브라우저, 장치, DPR, 네트워크 조건 및 WebGL 복구를 검증하십시오.

## 에이전트 및 애플리케이션 데이터 경계

공개 Canvas 스냅샷, 제안 및 결과는 완전한 프로젝트 데이터베이스가 아닌 JSON 안전 전송 계약입니다. 스냅샷은 잘릴 수 있으며 무손실 백업이 아닙니다. 비즈니스 데이터 계약을 통해 작업을 지속하십시오.

Bridge 개정, 공유 캔버스 버전, 브리프/상호작용 버전 및 아티팩트 개정은 서로 다른 경계를 보호합니다. 동시성과 지속성을 별도로 처리하십시오. [아키텍처](../developer-ai-native-architecture/) 및 [Studio 데이터 흐름](../developer-studio-integration/)을 참조하십시오.
