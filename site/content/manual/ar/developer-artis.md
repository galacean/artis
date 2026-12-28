# دمج Artis Canvas

يعمل Artis في المتصفح ويتطلب حاوية مُثبَّتة بأبعاد غير صفرية. يوضح هذا المثال دورة الحياة الدنيا: إنشاء نسخة، تحميل العناصر، والتخلص منها.

## ملاحظات الدمج

- أنشئ النسخة على العميل؛ في صفحة SSR، انتظر حتى تُثبَّت الحاوية.
- امنح الحاوية أبعادًا مستقرة وغير صفرية قبل الإنشاء.
- استدعِ `run()` مرة واحدة لكل نسخة. لاستبدال المستند بالكامل، تخلَّص من النسخة القديمة وأنشئ نسخة جديدة.
- استخدم Commands/Operations للكتابات القابلة للتراجع. احفظ Schemas الأعمال بدلاً من معرّفات Player وقت التشغيل.
- استدعِ `dispose()` وأزل مستمعي أحداث المضيف عند إلغاء تحميل المكوّن أو تغيير المسار.

لاختيار الوضع ومدخلات التشغيل، راجع [Artis API](../../api/artis/) و[موضوع دمج SceneArtis](../developer-scene/).

## التثبيت وبيئة المتصفح

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math` هي تبعية نظيرة؛ استخدم الإصدار المعلن من الحزمة. يتطلب Artis DOM المتصفح وCanvas وWebGL. في تطبيقات SSR، أنشئ النسخة بعد تثبيت حاوية العميل. امنح الحاوية أبعادًا مستقرة وغير صفرية:

```css
.artis-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 1px;
  min-height: 1px;
  overflow: hidden;
}
```

## الدمج الأدنى

اشترك في الأحداث المطلوبة قبل `run()`. استدعِ `run()` مرة لكل نسخة؛ لاستبدال المستند كاملًا، تخلّص من النسخة القديمة وأنشئ أخرى.

```ts
import { Artis, ArtisItemType } from '@galacean/artis'
import type { ItemSchema } from '@galacean/artis'

const items: ItemSchema[] = [{
  type: ArtisItemType.TEXT,
  id: 'title',
  name: 'Title',
  property: {
    position: [120, 80],
    width: 320,
    text: 'Hello Artis',
    fontSize: 48,
    fontFamily: 'sans-serif',
    lineHeight: 56,
    color: [0, 0, 0, 1],
  },
}]

export async function mountCanvas (container: HTMLElement): Promise<() => void> {
  const artis = new Artis(container, { enableHistory: true })
  const onReady = (): void => console.info('Artis ready')
  artis.on('artis.ready', onReady)
  try {
    await artis.run({ items })
  } catch (error) {
    artis.dispose()
    throw error
  }

  return () => {
    artis.off('artis.ready', onReady)
    artis.dispose()
  }
}
```

تخلَّص من النسخة إذا فشل التهيئة، وكذلك عند إلغاء التحميل.

## خيارات الإنشاء

استخدم `ArtisOptions` للحالة الأولية للنسخة. استخدم مساحة الأسماء ذات الصلة للتغييرات وقت التشغيل.

| الحقل | الافتراضي | الغرض |
| --- | --- | --- |
| `background` | غير محدد | خلفية `color` أو `image` أو `chess-board` أو `dot-board` |
| `enableHistory` | `true` | تسجيل الأوامر القابلة للتراجع |
| `maxHistoryLength` | `100` | حد السجل؛ يجب أن يكون عددًا صحيحًا لا يقل عن 1 |
| `states` / `defaultState` | `[]` / `move` | الحالات الإضافية ومعرّف الحالة الأولية |
| `preferences` | الإعدادات الافتراضية المدمجة | تفضيلات الصفحة الأولية والعنصر والمسطرة ولقطة الشاشة وتكييف الحجم والتحميل غير المتزامن |
| `gizmoConfigs` | `[]` | تجاوزات Gizmo على مستوى المنتج، تُدمج بترتيب المصفوفة |
| `perf` | `false` | تفعيل جمع الأداء أثناء الإنشاء؛ لا يزال مطلوبًا مراقب لتلقي التقارير |
| `fallbackSize` | `[1024, 1024]` | بديل لأبعاد الموارد المفقودة أو غير الصالحة؛ يجب أن تكون القيمتان أعدادًا موجبة منتهية |
| `fontLoadMaxAttempts` | `3` | الحد الأقصى لمحاولات تحميل الخط، بما في ذلك الأولى؛ الحد الأدنى هو 1 |
| `editGotoPlaying` | `true` | ما إذا كان Renderer يواصل التشغيل بعد تحديث التحرير |
| `assetImportProvider` | غير محدد | قدرة المضيف على رفع الملفات والمعالجة المسبقة لـ Effect |
| `contextRecovery` | غير محدد | استدعاءات فقدان سياق WebGL واسترداده؛ تعيينه يفعّل الاسترداد |

`preferences` هي تفضيلات المستخدم النهائي؛ `gizmoConfigs` هي إعدادات التفاعل الافتراضية للمنتج. لا يمكن تبادلهما. راجع [تكوين Gizmo](../developer-gizmo-config/) و[Artis API](../../api/artis/).

## الكتابات والسجل والاستمرارية

وجّه التغييرات التي يجب أن تدخل السجل عبر `artis.command` أو طرق `artis.operations` المدعومة بـ Command، وانتظر Command غير المتزامن `completion`:

```ts
const create = artis.command.execute('item.create', { schemas: [schema] })
await create.completion

const update = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [160, 80] },
})
await update.completion

if (artis.history.canUndo()) artis.history.undo()
```

تجمّع `artis.command.executePlan()` من أمرين إلى أربعة أوامر متزامنة مدعومة في معاملة واحدة قابلة للتراجع. يحدد `commandId` لكل خطوة اكتمال `args` والتحقق من النوع. استخدم `AtomicCommandStep` لكتابة نوع مصفوفة من الخطوات و`getAtomicPlanCommands()` للعثور على الأوامر المدعومة المسجلة على النسخة الحالية.

```ts
artis.command.executePlan([
  { commandId: 'transform.move', args: { itemIds: ['title'], deltaPosition: [24, 0] } },
  { commandId: 'item.setVisibility', args: { itemIds: ['label'], visible: true } },
])
```

احفظ معًا `items` الناتجة من `artis.item.getItemSchemas(undefined, true)` و`ruler` الناتجة من `artis.operations.rulerData`. تعديل كائنات Elements أو Items أو Store أو Player منخفضة المستوى مباشرةً لا يدخل السجل وقد يتجاوز المزامنة. قد ينطلق `scene.datachange` بشكل متكرر أثناء السحب وتحديثات الموارد غير المتزامنة؛ استخدم debounce أو throttle أو احفظ حسب الإصدار.

قد تختلف معرّفات الأعمال عن معرّفات Player وقت التشغيل. احفظ فقط معرّفات الأعمال المستقرة والفريدة. تشمل مساحات الأسماء الشائعة `element` و`operations` و`item` و`command` و`history` و`selection` و`view` و`states` و`gizmos` و`preferences` و`keybinding` و`screenshot`. راجع [مرجع API](../../api/artis/) للحصول على الرموز والأنواع الكاملة.

## الأحداث والأخطاء والاسترداد

اشترك في `artis.ready` و`scene.loaded` وأحداث الأعمال قبل استدعاء `run()`. استخدم `scene.datachange` لإدراج الاستمرارية في قائمة الانتظار و`artis.error` / `artis.warning` لتشخيصات المضيف. راجع [الأحداث والحالة](../developer-events/) لمعرفة الحمولات والتوقيت وسلوك الاسترداد.

عند تكوين `contextRecovery`، يتعامل Artis مع فقدان سياق WebGL واسترداده. قد تُحظر الكتابات أثناء الاسترداد. تُرجع `recreate()` نسخة جديدة؛ لا تنتقل مستمعات الأعمال من النسخة القديمة، لذا استبدل المرجع وأعد ربطها. انتظر اكتمال الأوامر والعمل غير المتزامن للموارد قبل إعادة الإنشاء.

## الأصول ولقطات الشاشة وUMD

يوفر المضيف `assetImportProvider` لاستيراد الصور ومقاطع الفيديو وEffect المحلية. استخدم `artis.screenshot.generateByItemIds()` للحصول على لقطات شاشة جزئية. تُحوَّل HTML Cards إلى صور نقطية بحجمها الحالي قبل دمجها مع العناصر الأخرى.

### لقطات البطاقات

عند تصدير ملصق تحتاج عادةً إلى الاحتفاظ بالدوران والقص على اللوحة. أما عند التعليق على زر في صفحة ويب فتحتاج إلى الجزء المرئي من البطاقة لحظة النقر. استخدم `artis.screenshot` في الحالتين.

```ts
const card = await artis.screenshot.captureCard(id, {
  cardCaptureMode: 'viewport',
  cardPixelRatio: 2,
});

const preview = await artis.screenshot.generateByItemIds(ids, {
  cardCaptureMode: 'viewport',
  onCardCaptureFailure: 'placeholder',
});
```

تعيد `captureCard` عنوان URL لبيانات PNG قبل تطبيق تحويلات المشهد. وفق السياسة الافتراضية `fail`، إذا تعذر التقاط بطاقة تعيد مجموعتها `undefined` ويمكن تصدير المجموعات الأخرى. يعرض `placeholder` رمزًا للصورة المفقودة في موضعها الأصلي. يسري `cardCaptureStyle` أثناء الالتقاط فقط.

تحتاج بطاقات HTML المعزولة التي تنشئها حزمة SDK إلى السماح بالبرامج النصية ووحدات Blob. عند استخدام ESM احتفظ بملفات `dist/capture/` لتحميلها عند أول التقاط. إذا كان مضيف Node يقدم معاينة HTTP خاصة به، فاستورد `captureAssets` من `@galacean/artis/capture`. أضف محتوى `bridge` كنص برمجي مضمّن في نهاية استجابة الصفحة الأولى لإطار iframe. قدّم `renderer` كوحدة JavaScript عند طلب العنوان نفسه مع `?__artis_capture=v1`. طبّق ضوابط الوصول وسياسة CSP للمعاينة على الموردين. على صفحات الجهات الخارجية المعزولة تضمين برنامج الالتقاط.

لنشر UMD، حمّل وقت تشغيل GE أولاً، ثم الإضافات بترتيب التبعية، ثم Artis أخيرًا. تعتمد `editor-gizmo` على إضافات GUI والنص الغني والوسائط المتعددة. راجع [مرجع UMD للحزمة](https://github.com/galacean/artis/blob/HEAD/packages/artis/README.md#load-the-umd-build-from-a-cdn) للأسماء العامة ومثال نصي كامل. استضف أصول CDN ذاتيًا في الإنتاج.

### التعليق على عناصر في عارض Artis App

استخدم الخاصية الاختيارية `DocumentContext.annotation` في دالة تركيب عارض موثوق. يمكن للمستخدم تحديد الشريحة الحالية من اللوحة أو عبر زر في العارض. تفتح `request()` مسودة قابلة للتحرير ولا تُنشأ المهمة إلا عندما يرسلها المستخدم.

```ts
const current = () => ({
  id: pages[index],
  label: title,
  role: 'slide',
  metadata: { page: index + 1, source: pages[index] },
});
const surface = context.annotation?.registerSurface({
  id: 'slides.page',
  hitTest: () => current(),
});
button.onclick = () => surface?.request({ target: current() });
return () => surface?.dispose();
```

سجّل سطحًا واحدًا لكل بطاقة وحافظ على ثبات معرّفات العناصر ضمن إصدار المستند. تتلقى `hitTest([x, y], signal)` إحداثيات نسبية من `[0, 0]` أعلى يسار الجزء المرئي إلى `[1, 1]` أسفل يمينه. يمكن أن تكون الاستجابة غير متزامنة. بعد 350 مللي ثانية يستخدم Artis علامة عادية على اللوحة. يحدّد `rect` الاختياري الإزاحة من اليسار ومن الأعلى والعرض والارتفاع بالوحدات نفسها. ضع في `metadata` فقط ما يوافق المستخدم على مشاركته.

استخدم `controls` في النتيجة لتوفير منتقي لون وشريط تمرير وقائمة ومفتاح تبديل. عالج `preview` و`preview-original` و`reset` في `applyControl(id, value, phase)` للمعاينة والمقارنة بالأصل والاستعادة. لا تحفظ المعاينة المؤقتة في العمل. تتضمن الرسالة القيم الأصلية والمقترحة للحقول المعدّلة.

## قائمة التحقق للدمج

- الحاوية مُثبَّتة ولها أبعاد غير صفرية قبل الإنشاء.
- معرّفات العناصر فريدة ومستقرة؛ استمرارية الأعمال لا تخزن معرّفات Player.
- تمر الكتابات عبر Commands/Operations؛ يُنتظر العمل غير المتزامن.
- تُدمج أحداث البيانات عالية التردد.
- تُزال مستمعات المضيف ويُستدعى `dispose()` عند إلغاء التحميل.
- تأتي الاستيرادات من جذر حزمة `@galacean/artis`.

## ما لا يزال يحتاجه منتج Canvas فقط

لا تتطلب دورة الحياة أعلاه وكيلاً أو خادمًا خفيًا أو بيانات اعتماد نموذج أو خدمة تعاون Studio. أضف أدواتك واستمراريتك وأصولك وتصديرك حسب الحاجة.

احفظ `items` و`ruler` في خدمتك، ثم مرّرهما إلى نسخة جديدة عبر `run({ items, ruler })` عند إعادة الفتح لاستعادة عناصر الأعمال وبيانات المسطرة. حدث `scene.datachange` لا يثبت أن الخادم الخلفي حفظ؛ تعامل مع التقييد والطلبات الفاشلة وترتيب الإصدارات، واعرض حالة الحفظ.

استخدم عناوين URL مستقرة للموارد. لا تحل لقطات الشاشة محل المخططات القابلة للتحرير. ركّب قدرات التصدير حسب نوع العنصر دون إدخال نموذج. لاحقًا، اتبع [دمج الوكيل](../developer-agent-integration/) لإضافة Bridge دون إعادة بناء غلاف المنتج.
