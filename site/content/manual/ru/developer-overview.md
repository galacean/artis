# Обзор документации для разработчиков

Artis предоставляет редактируемый холст для AI-нативных творческих продуктов. Agent SDK связывает контекст холста и контролируемое выполнение с агентом. Используйте холст отдельно, подключите существующего агента или используйте `apps` в качестве полного справочника по рабочему пространству. Для работы с продуктом см. [руководство](../studio-quickstart/).

## Выбор пути интеграции

| Путь | Компоненты | Обязанности хоста | С чего начать |
| --- | --- | --- | --- |
| Только холст | `@galacean/artis`, опциональные модули UI/экспорта | Контейнер, элементы, инструменты, ресурсы, сохранение, жизненный цикл | [Интеграция Artis](../developer-artis/) |
| Холст + существующий агент | Artis + `@galacean/artis-agent-sdk` | Транспорт модели, UI подтверждения, квитанции, сессии, дедупликация | [Собственный агент](../developer-agent-integration/) |
| Полноценное творческое приложение | Справочные `apps/web`, `apps/daemon`, `packages/app-protocol` | Продукт, среды выполнения, рабочие процессы, хранилище, развёртывание | [Интеграция Studio](../developer-studio-integration/) |

Холсту не нужны модель, демон или протокол проекта Studio. Подключение агента не требует UI/медиарабочих процессов. Полные модули приложения — это справочники исходного кода, а не сервисы, автоматически предоставляемые публичным SDK.

## Выбор пакетов по назначению

Для встраивания только холста начните с `@galacean/artis`. Добавьте Agent SDK, чтобы ваш агент мог его изменять. Подключите App Service для сохранения проектов, общего холста или передачи файлов.

| Группа | Пакет или CLI | Назначение |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | Редактирование холста и анимационных сцен в браузере |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | Чтение холста агентом, проверка предложений и выполнение команд |
|  | [`@galacean/export-media`](../../api/export-media/) | Экспорт сцен в видео, анимацию или изображения |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | Разбор `DESIGN.md` и создание тем оформления |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | Просмотр и редактирование тем в React |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | Редактирование слайдов и SVG-элементов в React |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | Просмотр PDF, веб-страниц, таблиц и 3D-моделей в карточках документов |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | Общие форматы запросов, событий и файлов для клиента и сервера |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | Подключение к сервису проектов, подписка на события, отображение документов через `/renderer` |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | Сервисы проектов, совместной работы и задач с подключением своего агента |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | Объявление и проверка файлов рабочего пространства и передача работ; команда `artis-workspace` |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | Включение UI-дизайна, генерации медиа и SVG-слайдов; регистрация инструментов, режимов и просмотрщиков |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | Запуск локального сервиса и сопряжение веб-страницы со своим агентом |

## Системные связи

Galacean Effects обеспечивает рендеринг и выполнение сцены. Artis владеет элементами, взаимодействиями, командами и историей. Canvas Bridge читает снимки, проверяет и выполняет разрешённые команды. Хост владеет моделями, решениями пользователя, проектами и персистентностью. См. [AI-Native Creative Infrastructure](../developer-ai-native-architecture/).

## Рекомендуемый порядок

1. Выберите режим данных: Artis для бизнес-элементов; SceneArtis для существующих данных Effects JSONScene или анимации сцены.
2. Инициализируйте в ненулевом контейнере и подключите редактирование, сохранение и освобождение ресурсов.
3. При необходимости добавьте контекст Bridge, валидацию, подтверждение, выполнение и обратную связь через квитанции.
4. Добавьте генерацию, консультации, артефакты, совместную работу и восстановление для вашего бизнеса. Общие версии и авторизация хоста требуют явного проектирования.

## Справочники по холсту и расширениям

- [Холст Artis](../developer-artis/) и [сцены SceneArtis](../developer-scene/)
- [События и интеграция с хостом](../developer-events/) и [контракты данных](../developer-data/)
- [Расширения](../developer-extensions/), [горячие клавиши](../developer-keybindings/) и [конфигурация Gizmo](../developer-gizmo-config/)
- [UI редактора элементов](../developer-element-editor/) и [устранение неполадок](../developer-troubleshooting/)
- [Canvas Bridge](../canvas-agent/), [собственный агент](../developer-agent-integration/) и [Studio](../developer-studio-integration/)

Экспорты см. в [Artis API](../../api/artis/) и [Agent SDK API](../../api/agent-sdk/). Команды описаны в [руководстве по разработке](https://github.com/galacean/artis/blob/HEAD/docs/developing.md). Проверяйте версии и peer-зависимости для пакетов, которые вы фактически используете.
