# Огляд документації для розробників

Artis надає редаговане полотно для AI-нативних творчих продуктів. Agent SDK з'єднує контекст полотна та контрольоване виконання з агентом. Використовуйте полотно окремо, підключіть наявний агент або застосуйте `apps` як повний робочий довідник. Щодо продуктових операцій дивіться [посібник](../studio-quickstart/).

## Вибір шляху інтеграції

| Шлях | Компоненти | Обов'язки хоста | Початок роботи |
| --- | --- | --- | --- |
| Лише полотно | `@galacean/artis`, опціональні модулі UI/експорту | Контейнер, елементи, інструменти, активи, збереження, життєвий цикл | [Інтеграція Artis](../developer-artis/) |
| Полотно + наявний агент | Artis + `@galacean/artis-agent-sdk` | Транспорт моделі, UI підтвердження, квитанції, сесії, дедуплікація | [Власний агент](../developer-agent-integration/) |
| Повний творчий застосунок | Довідкові `apps/web`, `apps/daemon`, `packages/app-protocol` | Продукт, середовища виконання, робочі процеси, сховище, розгортання | [Інтеграція Studio](../developer-studio-integration/) |

Полотну не потрібні модель, демон або протокол проєкту Studio. Підключення агента не вимагає робочих процесів UI/медіа. Повні модулі застосунку є довідковим вихідним кодом, а не сервісами, що автоматично надаються публічним SDK.

## Вибір пакетів за призначенням

Для вбудовування лише полотна почніть із `@galacean/artis`. Додайте Agent SDK, щоб ваш агент міг його редагувати. Підключіть App Service для збереження проєктів, спільного полотна або передавання файлів.

| Група | Пакет або CLI | Призначення |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | Редагування полотна й анімаційних сцен у браузері |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | Читання полотна агентом, перевірка пропозицій і виконання команд |
|  | [`@galacean/export-media`](../../api/export-media/) | Експорт сцен у відео, анімацію або зображення |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | Розбір `DESIGN.md` і створення тем оформлення |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | Перегляд і редагування тем у React |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | Редагування слайдів та SVG-елементів у React |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | Переглядачі PDF, вебсторінок, таблиць і 3D-моделей у картках документів |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | Спільні формати запитів, подій і файлів для клієнта та сервера |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | Підключення до сервісу проєктів, підписка на події, відображення документів через `/renderer` |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | Сервіси проєктів, співпраці й завдань із підключенням власного агента |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | Оголошення та перевірка файлів робочого простору й передавання робіт; команда `artis-workspace` |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | Увімкнення UI-дизайну, генерації медіа та SVG-слайдів; реєстрація інструментів, режимів і переглядачів |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | Запуск локального сервісу й сполучення вебсторінки з власним агентом |

## Системні зв'язки

Galacean Effects забезпечує рендеринг і виконання сцени. Artis володіє елементами, взаємодіями, командами та історією. Canvas Bridge зчитує знімки стану, перевіряє та виконує дозволені команди. Хост володіє моделями, рішеннями користувача, проєктами та збереженням. Дивіться [AI-нативну творчу інфраструктуру](../developer-ai-native-architecture/).

## Рекомендований порядок

1. Виберіть режим даних: Artis для бізнес-елементів; SceneArtis для наявних даних Effects JSONScene або анімації сцени.
2. Ініціалізуйте в ненульовому контейнері та підключіть редагування, збереження й очищення.
3. За потреби додайте контекст Bridge, валідацію, підтвердження, виконання та зворотний зв'язок квитанцій.
4. Додайте генерацію, консультації, артефакти, співпрацю та відновлення для вашого бізнесу. Спільні версії та авторизація хоста потребують явного проєктування.

## Довідники полотна та розширень

- [Полотно Artis](../developer-artis/) та [сцени SceneArtis](../developer-scene/)
- [Події та інтеграція хоста](../developer-events/) і [контракти даних](../developer-data/)
- [Розширення](../developer-extensions/), [клавіатурні скорочення](../developer-keybindings/) та [конфігурація Gizmo](../developer-gizmo-config/)
- [UI редактора елементів](../developer-element-editor/) і [усунення несправностей](../developer-troubleshooting/)
- [Canvas Bridge](../canvas-agent/), [власний агент](../developer-agent-integration/) і [Studio](../developer-studio-integration/)

Дивіться [Artis API](../../api/artis/) та [Agent SDK API](../../api/agent-sdk/) щодо експортів. Команди описані в [посібнику з розробки](https://github.com/galacean/artis/blob/HEAD/docs/developing.md). Перевіряйте версії та peer-залежності відповідно до пакетів, які ви фактично використовуєте.
