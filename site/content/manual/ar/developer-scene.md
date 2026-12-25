# دمج مشاهد SceneArtis

استخدم `SceneArtis` عندما يكون الإدخال `JSONScene` من Galacean Effects، أو عندما يحتاج مثيل واحد إلى تبديل المشاهد، أو إدارة متغيرات منفذ العرض، أو التحكم في التشغيل على مستوى المشهد. بالنسبة إلى `ItemSchema[]` المملوكة للنشاط التجاري، استخدم [تكامل Artis Canvas](../developer-artis/).

## التكامل الأدنى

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

يجب أن تكون الحاوية مثبّتة وأن تمتلك أبعادًا غير صفرية. يتم جلب عناوين URL البعيدة بواسطة المتصفح ويجب أن تسمح بـ CORS. مرّر كائن JSONScene محمّلًا مسبقًا لتجنب طلب ثانٍ.

## المدخلات ومتغيرات منفذ العرض

يقبل `run()` مصدرًا واحدًا أو أكثر:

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

ينشئ كل مصدر مشهدًا أصليًا. يضيف كل إدخال `views` متغير حجم، لذا ينتج مصدر واحد `1 + views.length` مشهدًا. القيمة الافتراضية لـ `activeSceneId` هي المشهد الأول. استخدم `typeTable` لحل غموض النوع بالنسبة إلى Generator وCard وEffects والعناصر المشابهة. يمكن لـ `showStandardProduct` تعليم المشهد الأصلي الأول كقراءة فقط.

| حقل `SceneView` | الوصف |
| --- | --- |
| `viewSize` | أبعاد اللوحة `[width, height]` |
| `safeArea` | الهوامش الداخلية `[top, bottom, left, right]` |
| `direction` | اتجاه تكييف الحجم، `x` أو `y` |
| `tick` | وقت العينة الذي يُمرَّر إلى `gotoAndStop` بعد الإنشاء |
| `ruler` | مسطرة هذا العرض؛ فارغة افتراضيًا ولا ترث خطوط الإرشاد من المشهد الأصلي |

يُتحكَّم في إعادة تدفق SizeAdapt بواسطة `preferences.sizeAdapt.enabled`، وليس بواسطة خيار `run()`.

## التشغيل والتبديل والتحرير

| API | الغرض |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | قراءة نسخ معزولة من المشهد النشط أو قائمة المشاهد |
| `switchScene(sceneId)` | وضع تبديل مشهد في قائمة الانتظار وتضمينه في التراجع/الإعادة |
| `play(time?)` / `stop(time?)` / `seek(time)` | تشغيل المشهد أو إيقافه أو الانتقال إلى موضع زمني فيه |
| `setPlaying(playing)` | ضبط التشغيل؛ استدعِ `seek()` أولًا عند الحاجة إلى وقت |
| `setSafeAreaEnabled(enabled)` | إظهار أو إخفاء المنطقة الآمنة |
| `exportScene*()` | تصدير بيانات JSONScene المنسوخة الحالية أو المحددة أو الكاملة |
| `recreate()` / `reproduce(input)` | إعادة البناء من الحالة الحالية أو من لقطة محفوظة |

يُرجع `switchScene()` قيمة `Promise<SceneSwitchResult>`؛ انتظر اكتماله ثم افحص `result.ok`. تُنفَّذ عمليات تبديل المشاهد بالتتابع عبر قائمة انتظار داخلية. لا تستدعِ `run()` و`reproduce()` في الوقت نفسه.

استخدم `command.execute()` أو `operations` لتحرير البيانات بدلًا من الكتابة إلى Store أو Player وقت التشغيل. يزامن SceneArtis تعديلات Item مرة أخرى إلى JSONScene، بما في ذلك التراجع/الإعادة.

## الاستمرارية والاستعادة والتخلص

حمولة `scene.datachange` هي `ArtisData`. احفظ حالة التحرير، بما فيها المساطر، باستخدام `exportSnapshot()` واستعدها باستخدام `reproduce()`. يُصدّر `exportScene*()` ملف JSON للتشغيل دون المساطر. استخدم debounce أو الدمج أو إدارة الإصدارات لعمليات الحفظ المتكررة.

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

اشترك في `scene.loaded` و`artis.ready` و`artis.error` و`renderer.contextlost` قبل `run()`. استدعِ `dispose()` وأزل مستمعات المضيف بعد أخطاء التهيئة أو عند إلغاء التثبيت. لا تحل علامات التشغيل والقراءة فقط محل تفويض المضيف.

## قائمة التحقق للتكامل

- `sources`: وفّر مصدرًا واحدًا على الأقل؛ اسمح بـ CORS للأصول البعيدة أو مرّر كائنًا محللًا.
- ترتيب `safeArea` هو `[top, bottom, left, right]`.
- حرّر عبر Commands/Operations واستمر بالحفظ باستخدام `exportSnapshot()`.
- لا تشغّل `run()` و`reproduce()` في آنٍ واحد؛ تخلّص من الموارد عند الإنهاء.

راجع [مرجع Artis API](../../api/artis/) للاطلاع على الأنواع الكاملة.
