# 개발자 문서 개요

Artis는 AI 네이티브 크리에이티브 제품을 위한 편집 가능한 캔버스를 제공합니다. Agent SDK는 캔버스 컨텍스트와 제어된 실행을 에이전트에 연결합니다. 캔버스만 도입하거나, 기존 에이전트를 연결하거나, `apps`를 완전한 워크스페이스 참조로 사용할 수 있습니다. 제품 운영에 대해서는 [튜토리얼](../studio-quickstart/)을 참조하세요.

## 통합 경로 선택

| 경로 | 구성 요소 | 호스트 책임 | 시작 지점 |
| --- | --- | --- | --- |
| 캔버스 전용 | `@galacean/artis`, 선택적 UI/내보내기 모듈 | 컨테이너, 요소, 도구, 에셋, 저장, 라이프사이클 | [Artis 통합](../developer-artis/) |
| 캔버스 + 기존 에이전트 | Artis + `@galacean/artis-agent-sdk` | 모델 전송, 확인 UI, 영수증, 세션, 중복 제거 | [자체 에이전트](../developer-agent-integration/) |
| 완전한 크리에이티브 애플리케이션 | 참조 `apps/web`, `apps/daemon`, `packages/app-protocol` | 제품, 런타임, 워크플로, 스토리지, 배포 | [Studio 통합](../developer-studio-integration/) |

캔버스에는 모델, 데몬 또는 Studio 프로젝트 프로토콜이 필요하지 않습니다. 에이전트 연결에는 UI/미디어 워크플로가 필요하지 않습니다. 완전한 애플리케이션 모듈은 소스 참조이며, 공개 SDK가 자동으로 제공하는 서비스가 아닙니다.

## 용도에 따라 패키지 선택

캔버스만 포함하려면 `@galacean/artis`로 시작합니다. 자체 에이전트가 캔버스를 수정하게 하려면 Agent SDK를 추가합니다. 프로젝트 저장, 캔버스 공유, 파일 전달이 필요하면 App Service를 연결합니다.

| 그룹 | 패키지 또는 CLI | 용도 |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | 브라우저에서 캔버스와 애니메이션 장면 편집 |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | 에이전트의 캔버스 읽기, 제안 검증, 명령 실행 |
|  | [`@galacean/export-media`](../../api/export-media/) | 장면을 동영상, 애니메이션, 이미지로 내보내기 |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | `DESIGN.md`를 해석해 디자인 테마 생성 |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | React에서 테마 미리 보기와 편집 |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | React에서 슬라이드와 SVG 요소 편집 |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | 문서 카드에 PDF, 웹페이지, 스프레드시트, 3D 모델 뷰어 제공 |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | 클라이언트와 서버의 요청, 이벤트, 파일 형식 공유 |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | 프로젝트 서비스 연결, 이벤트 구독, `/renderer`로 문서 표시 |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | 프로젝트, 협업, 작업 서비스를 제공하고 자체 에이전트 연결 |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | 작업 공간 파일 선언·검사와 작품 전달, `artis-workspace` 명령 제공 |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | 필요한 UI 디자인, 미디어 생성, SVG 슬라이드를 활성화하고 도구, 창작 모드, 뷰어 등록 |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | 로컬 서비스를 시작하고 웹페이지를 자체 에이전트와 페어링 |

## 시스템 관계

Galacean Effects는 렌더링과 장면 실행을 제공합니다. Artis는 요소, 상호작용, 명령, 히스토리를 담당합니다. Canvas Bridge는 스냅샷을 읽고 허용된 명령을 검증하고 실행합니다. 호스트는 모델, 사용자 결정, 프로젝트, 영속성을 담당합니다. [AI 네이티브 크리에이티브 인프라](../developer-ai-native-architecture/)를 참조하세요.

## 권장 순서

1. 데이터 모드를 선택합니다: 비즈니스 요소에는 Artis를, 기존 Effects JSONScene 데이터나 장면 애니메이션에는 SceneArtis를 사용합니다.
2. 0이 아닌 컨테이너에서 초기화하고 편집, 저장, 해제를 연결합니다.
3. 필요할 때 Bridge 컨텍스트, 검증, 확인, 실행, 영수증 피드백을 추가합니다.
4. 비즈니스에 맞게 생성, 상담, 아티팩트, 협업, 복구를 추가합니다. 공유 버전과 호스트 권한 부여는 명시적으로 설계해야 합니다.

## 캔버스 및 확장 참조

- [Artis 캔버스](../developer-artis/) 및 [SceneArtis 장면](../developer-scene/)
- [이벤트 및 호스트 통합](../developer-events/) 및 [데이터 계약](../developer-data/)
- [확장](../developer-extensions/), [키보드 단축키](../developer-keybindings/), [Gizmo 구성](../developer-gizmo-config/)
- [요소 편집기 UI](../developer-element-editor/) 및 [문제 해결](../developer-troubleshooting/)
- [Canvas Bridge](../canvas-agent/), [자체 에이전트](../developer-agent-integration/), [Studio](../developer-studio-integration/)

내보내기에 대해서는 [Artis API](../../api/artis/) 및 [Agent SDK API](../../api/agent-sdk/)를 참조하세요. 명령은 [개발 가이드](https://github.com/galacean/artis/blob/HEAD/docs/developing.md)에 있습니다. 실제로 사용하는 패키지에 대해 버전과 피어 의존성을 확인하세요.
