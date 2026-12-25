# Интеграция сцен SceneArtis

Используйте `SceneArtis`, когда входными данными является `JSONScene` Galacean Effects, или когда один экземпляр должен переключать сцены, управлять вариантами вьюпорта или контролировать воспроизведение на уровне сцены. Для `ItemSchema[]`, принадлежащих бизнесу, используйте [интеграцию Artis Canvas](../developer-artis/).

## Минимальная интеграция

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

Контейнер должен быть смонтирован и иметь ненулевые размеры. Удалённые URL-адреса загружаются браузером и должны разрешать CORS. Передайте уже загруженный объект JSONScene, чтобы избежать повторного запроса.

## Входные данные и варианты вьюпорта

`run()` принимает один или несколько источников:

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

Каждый источник создаёт оригинальную сцену. Каждая запись `views` добавляет размерный вариант, поэтому один источник порождает `1 + views.length` сцен. `activeSceneId` по умолчанию указывает на первую сцену. Используйте `typeTable` для устранения неоднозначности типа для Generator, Card, Effects и подобных элементов. `showStandardProduct` может пометить первую оригинальную сцену как доступную только для чтения.

| Поле `SceneView` | Описание |
| --- | --- |
| `viewSize` | Размеры холста `[width, height]` |
| `safeArea` | Отступы `[top, bottom, left, right]` |
| `direction` | Направление адаптации размера, `x` или `y` |
| `tick` | Время сэмпла, передаваемое в `gotoAndStop` после конструирования |
| `ruler` | Линейка этого представления; по умолчанию пуста и не наследует направляющие исходной сцены |

Перекомпоновка SizeAdapt управляется через `preferences.sizeAdapt.enabled`, а не через опцию `run()`.

## Воспроизведение, переключение и редактирование

| API | Назначение |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | Чтение изолированных копий активной сцены или списка сцен |
| `switchScene(sceneId)` | Постановка переключения сцены в очередь с включением в undo/redo |
| `play(time?)` / `stop(time?)` / `seek(time)` | Воспроизведение, остановка или перемотка сцены |
| `setPlaying(playing)` | Настройка воспроизведения; сначала вызовите `seek()`, если требуется время |
| `setSafeAreaEnabled(enabled)` | Показать или скрыть безопасную область |
| `exportScene*()` | Экспорт клонированных данных JSONScene текущей, выбранной или всех сцен |
| `recreate()` / `reproduce(input)` | Перестроение из текущего состояния или из захваченного снимка |

`switchScene()` возвращает `Promise<SceneSwitchResult>`; дождитесь завершения и проверьте `result.ok`. Переключения сцен выполняются через внутреннюю очередь. Не вызывайте `run()` и `reproduce()` одновременно.

Используйте `command.execute()` или `operations` для редактирования данных вместо записи в Store или в runtime Player. SceneArtis синхронизирует изменения Item обратно в JSONScene, включая undo/redo.

## Сохранение, восстановление и освобождение

Полезная нагрузка `scene.datachange` имеет тип `ArtisData`. Сохраняйте состояние редактирования, включая линейки, через `exportSnapshot()` и восстанавливайте его через `reproduce()`. `exportScene*()` экспортирует JSON для воспроизведения без линеек. Для частых сохранений используйте debounce, объединение или версионирование.

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

Подпишитесь на `scene.loaded`, `artis.ready`, `artis.error` и `renderer.contextlost` до `run()`. Вызывайте `dispose()` и удаляйте слушатели хоста после ошибок инициализации или при размонтировании. Маркеры воспроизведения и режима только для чтения не заменяют авторизацию хоста.

## Контрольный список интеграции

- `sources`: Предоставьте хотя бы один источник; разрешите CORS для удалённых ресурсов или передайте разобранный объект.
- Порядок `safeArea` — `[top, bottom, left, right]`.
- Редактируйте через Commands/Operations и сохраняйте с помощью `exportSnapshot()`.
- Не запускайте `run()` и `reproduce()` одновременно; освобождайте ресурсы при демонтаже.

Полные типы см. в [справочнике API Artis](../../api/artis/).
