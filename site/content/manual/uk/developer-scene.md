# Інтеграція сцен SceneArtis

Використовуйте `SceneArtis`, коли вхідними даними є Galacean Effects `JSONScene`, або коли один екземпляр має перемикати сцени, керувати варіантами вікна перегляду чи контролювати відтворення на рівні сцени. Для `ItemSchema[]`, що належать бізнесу, використовуйте [інтеграцію Artis Canvas](../developer-artis/).

## Мінімальна інтеграція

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

Контейнер має бути змонтований і мати ненульові розміри. Віддалені URL-адреси завантажуються браузером і повинні дозволяти CORS. Передайте вже завантажений об'єкт JSONScene, щоб уникнути повторного запиту.

## Вхідні дані та варіанти вікна перегляду

`run()` приймає одне або кілька джерел:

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

Кожне джерело створює оригінальну сцену. Кожен запис `views` додає варіант розміру, тож одне джерело створює `1 + views.length` сцен. `activeSceneId` за замовчуванням вказує на першу сцену. Використовуйте `typeTable`, щоб усунути неоднозначність типу для Generator, Card, Effects та подібних елементів. `showStandardProduct` може позначити першу оригінальну сцену як доступну лише для читання.

| Поле `SceneView` | Опис |
| --- | --- |
| `viewSize` | Розміри полотна `[width, height]` |
| `safeArea` | Відступи `[top, bottom, left, right]` |
| `direction` | Напрямок адаптації розміру, `x` або `y` |
| `tick` | Час вибірки, що передається в `gotoAndStop` після створення |
| `ruler` | Лінійка цього подання; за замовчуванням порожня й не успадковує напрямні початкової сцени |

Перекомпонування SizeAdapt контролюється через `preferences.sizeAdapt.enabled`, а не через опцію `run()`.

## Відтворення, перемикання та редагування

| API | Призначення |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | Читання ізольованих копій активної сцени або списку сцен |
| `switchScene(sceneId)` | Поставити перемикання сцени в чергу та включити його до скасування/повторення |
| `play(time?)` / `stop(time?)` / `seek(time)` | Відтворити, зупинити або перейти до позиції сцени |
| `setPlaying(playing)` | Налаштувати відтворення; спершу викличте `seek()`, якщо потрібен час |
| `setSafeAreaEnabled(enabled)` | Показати або приховати безпечну зону |
| `exportScene*()` | Експортувати клоновані дані поточної, вибраної або всіх JSONScene |
| `recreate()` / `reproduce(input)` | Перебудувати з поточного стану або зі збереженого знімка |

`switchScene()` повертає `Promise<SceneSwitchResult>`; дочекайтеся завершення та перевірте `result.ok`. Перемикання сцен виконуються через внутрішню чергу. Не викликайте `run()` і `reproduce()` одночасно.

Використовуйте `command.execute()` або `operations` для редагування даних, а не записуйте безпосередньо в Store чи в Player середовища виконання. SceneArtis синхронізує редагування Item назад у JSONScene, включно зі скасуванням/повторенням.

## Збереження, відновлення та звільнення

Корисне навантаження `scene.datachange` має тип `ArtisData`. Зберігайте стан редагування, зокрема лінійки, через `exportSnapshot()` і відновлюйте його через `reproduce()`. `exportScene*()` експортує JSON для відтворення без лінійок. Для частих збережень застосовуйте debounce, об’єднання або версіонування.

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

Підпишіться на `scene.loaded`, `artis.ready`, `artis.error` і `renderer.contextlost` перед `run()`. Викличте `dispose()` і видаліть слухачі хоста після помилок ініціалізації або під час демонтування. Маркери відтворення та доступності лише для читання не замінюють авторизацію хоста.

## Контрольний список інтеграції

- `sources`: Надайте принаймні одне джерело; дозвольте CORS для віддалених ресурсів або передайте розібраний об'єкт.
- Порядок `safeArea` — `[top, bottom, left, right]`.
- Редагуйте через Commands/Operations і зберігайте за допомогою `exportSnapshot()`.
- Не запускайте `run()` і `reproduce()` одночасно; звільняйте ресурси під час демонтування.

Повні типи дивіться в [довіднику API Artis](../../api/artis/).
