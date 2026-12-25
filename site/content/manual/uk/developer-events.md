# Події Artis та інтеграція з хостом

Події верхнього рівня Artis використовують угоду про іменування `<domain>.<action>`. `BaseArtisEvents` є спільним для Artis і SceneArtis; звичайний Artis також надає події редагування State. Повні типи корисного навантаження дивіться в [Artis API](../../api/artis/).

## Підписка та очищення

Підписуйтеся до `run()`, коли спостерігаєте за ініціалізацією або завантаженням. Передавайте той самий посилання на функцію до `on()` і `off()`. Під час демонтажу видаляйте слухачі хоста перед викликом `dispose()`. Екземпляр очищає власні підписки; хост також повинен очистити замикання, таймери та черги збереження.

```ts
import type { Artis, ArtisEvents } from '@galacean/artis'

export function bindEditorEvents (artis: Artis): () => void {
  const onSelection = (ids: ArtisEvents['selection.change'][0]): void => {
    updateSelectionPanel(ids)
  }
  const onReady = (): void => hideEditorLoading()

  artis.on('selection.change', onSelection)
  artis.on('artis.ready', onReady)
  return () => {
    artis.off('selection.change', onSelection)
    artis.off('artis.ready', onReady)
  }
}
```

`artis.init` спрацьовує синхронно під час конструювання, перш ніж виклики зазвичай отримують екземпляр. Використовуйте `artis.ready` для ініціалізації застосунку.

## Збереження та локальний UI

`scene.datachange` спрацьовує після синхронізації команд, асинхронних оновлень ресурсів і скасування/повторення. Він може спрацьовувати часто під час перетягування. Подія передає `ArtisData`. Спосіб збереження стану редагування описано в [посібнику з даних](../developer-data/).

Використовуйте debounce, throttle або запис за версією замість надсилання мережевого запиту на кожну подію. Відокремлюйте локальні оновлення UI від повного збереження: використовуйте `item.propertychange` для панелей властивостей, `selection.change` / `selection.preselectchange` для виділення та наведення, а `view.transform` для масштабування та переміщення.

## Історія, помилки та відновлення WebGL

`history.change` повідомляє про виконання, скасування, повторення та інші зміни історії. Корисні навантаження для `item.dragstart`, `item.drag` і `item.dragend` — це рядки типу взаємодії, а не ідентифікатори елементів; запитуйте API виділення для вибраних елементів.

`artis.error` представляє фактичний збій і включає діагностичний знімок. `artis.warning` означає, що середовище виконання деградувало та продовжило роботу; не розглядайте їх як однакову політику помилок. `renderer.contextlost` і `renderer.contextrestored` повідомляють про відновлення WebGL; відновлена подія може включати збої синхронізації. Коли ввімкнено опцію конструктора `contextRecovery`, її зворотні виклики підходять для оркестрації відновлення, тоді як події рендерера верхнього рівня підходять для оновлень UI.

| Подія | Корисне навантаження | Призначення |
| --- | --- | --- |
| `artis.ready` | Немає | Екземпляр готовий до взаємодії. Подія спрацьовує до виконання промісу `run()`. |
| `scene.loaded` | Немає | Сцену плеєра завантажено; може спрацьовувати повторно, коли SceneArtis перемикає сцени |
| `scene.datachange` | `ArtisData` | Відредаговані дані змінено |
| `selection.change` | `string[]` | Вибрано ідентифікатори бізнес-елементів |
| `selection.preselectchange` | `string \| undefined` | Змінено попереднє виділення при наведенні |
| `item.propertychange` | `{ id, propertyKeys }` | Змінений елемент і поля |
| `history.change` | `HistoryOperation` | Змінено стан історії |
| `renderer.contextlost` | Немає | Втрачено контекст WebGL |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | Відновлення контексту та результат синхронізації |
| `artis.error` / `artis.warning` | Діагностичні дані | Обробляйте збої та відновлювані проблеми окремо |
| `font.loadfailed` | `FontLoadFailedEventInfo` | Відновлення після невдачі всіх спроб завантаження шрифту |

`item.errorCreate` застосовується лише до збоїв ресурсів під час створення елемента. Стан помилки встановлюється, і завантаження залишається активним, коли він спрацьовує. Стан помилки існує лише під час виконання і не зберігається в Schema; користувацький текст помилки зберігається. Перед застосуванням резервного шрифту переконайтеся, що елемент ще існує, а значення шрифту не змінилися. Використовуйте ту саму команду, щоб пізній резервний варіант не міг перезаписати пізнішу користувацьку правку.

`item.errorCreate` і `font.loadfailed` можуть включати необов'язковий HTTP-статус і URL-адреси ресурсів. Команди також надають `failure` / `failures` (`CommandFailureInfo`) з етапом, класифікацією, елементом і контекстом запиту. Звичайні збої медіа не обов'язково відхиляють `completion`; перевіряйте діагностику перед збереженням або повідомленням про успіх. Дивіться [Усунення несправностей збоїв ресурсів](../developer-troubleshooting/).

## Події лише для Artis

Звичайний Artis також надає події State та редагування зображень:

| Подія | Корисне навантаження | Призначення |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | Змінено State редагування |
| `image-cut.change` | `{ box: Box2 }` | Змінено піксельні межі обрізання зображення |
| `image-expand.change` | `{ box: Box2 }` | Змінено піксельні межі розширення зображення |

`source` — це контекст хоста, що передається до `states.activate/push/pop`. Початковий State активується під час конструювання, тому зовнішні споживачі зазвичай отримують лише пізніші переходи.

SceneArtis не пересилає ці події State верхнього рівня. Підписуйтеся на публічний `StateManager` лише під час реалізації розширених розширень State/Gizmo:

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

Відтворення, зупинка та перемикання сцени в режимі лише для читання також можуть запускати події StateManager. Повну форму події дивіться в [Artis API](../../api/artis/).

## Відновлення після збою завантаження шрифту

`fontLoadMaxAttempts` за замовчуванням виконує три спроби, включаючи перший запит. `font.loadfailed` спрацьовує лише після невдачі всіх спроб. Після визначення резервної URL-адреси виконайте ту саму команду шрифту та дочекайтеся її `completion`:

```ts
artis.on('font.loadfailed', async info => {
  const item = artis.item.getArtisItem(info.itemId)
  if (item?.type !== ArtisItemType.TEXT ||
      item.property.fontFamily !== info.fontFamily ||
      item.property.fontUrl !== info.fontUrl) return

  const fontUrl = await resolveFallbackFont(info)
  const current = artis.item.getArtisItem(info.itemId)
  if (current?.type !== ArtisItemType.TEXT ||
      current.property.fontFamily !== info.fontFamily ||
      current.property.fontUrl !== info.fontUrl) return

  const command = artis.command.execute('item.setFontFamily', {
    itemId: info.itemId,
    fontFamily: info.fontFamily,
    fontUrl,
  })
  await command.completion
})
```

Повторно перевірте елемент і значення шрифту перед застосуванням асинхронного резервного варіанта, щоб пізня відповідь не могла перезаписати пізнішу правку. Не відкликайте URL-адресу `blob:`, поки скасування/повторення все ще може посилатися на неї.

## Події на інших об'єктах

Це не події Artis верхнього рівня:

- Події прогресу та завершення на `artis.operations.exporter`.
- `stateChange`, `transitionError` StateManager і події реєстру на `artis.states`.
- Зворотні виклики `activate/deactivate` від користувацького `PluginSystem`.
- Нативні події DOM, Effects Player і користувацького Gizmo.

## Відмінності між Artis і SceneArtis

Звичайний Artis пересилає `state.change`, `image-cut.change` і `image-expand.change`. SceneArtis не пересилає ці події верхнього рівня; розширені розширення State/Gizmo можуть підписуватися на `sceneArtis.states`. Для відтворення, завантаження сцени та змін даних віддавайте перевагу публічним просторам імен і спільним подіям.

Дивіться [Розширення та взаємодії](../developer-extensions/) для прив'язок клавіатури та інтеграції State/Command, а також [Artis API](../../api/artis/) для повних типів подій.

## Зв'язування подій з контекстом агента

Події полотна запускають контекст хоста та черги збереження; Bridge `subscribe()` надає нормалізовані зміни. Прочитайте свіжий знімок перед завданням і обробіть його квитанцію після. Події виділення/перегляду не встановлюють збереження, і кожна подія не повинна запускати нове завдання моделі.

Під час демонтажу скасуйте поточні запити хоста, скасуйте підписку, утилізуйте Bridge, а потім утилізуйте Artis. Повторно прив'яжіть після реконструкції та запобігайте потраплянню старих відповідей на нове полотно. Дивіться [інтеграцію агента](../developer-agent-integration/).
