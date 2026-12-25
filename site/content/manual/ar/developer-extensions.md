# توسيع Artis وتفاعلات Canvas

فضّل تركيب مساحات الأسماء العامة لـ Artis. لا تعدّل Store أو Player أو `GizmoManager.activeGizmos` أو التوصيلات الداخلية. ابدأ معرّفات الامتداد بمساحة اسم الأعمال، مثل `vendor.review.set`، لتجنب التعارض مع الأوامر والحالات وGizmos والإعدادات المدمجة.

## اختيار نقطة امتداد

| المتطلب | نقطة الامتداد | السجل |
| --- | --- | --- |
| تخزين بيانات وصفية للأعمال على عنصر | أمر `item.updateExtension` | قابل للتراجع |
| إضافة إجراء أعمال قابل للتراجع | `artis.command.registerCommand` | يُحدَّد بواسطة الأمر |
| استيراد صور أو فيديو أو Effects محلية | `ArtisOptions.assetImportProvider` + `asset.import` | قابل للتراجع |
| إضافة نوع HTML Card | `artis.htmlCard.registry.register` | يُحدَّد بواسطة أوامر تحرير Card |
| إضافة حالة أداة أو تفاعل Canvas | `artis.states` + `artis.gizmos` | يمكن للحالة عزل السجل |
| إضافة اختصار لوحة مفاتيح | `artis.keybinding.register` | يعتمد على الأمر المرتبط |
| إدارة حزمة امتداد غير قابلة للتحميل | دورة حياة المضيف أو `PluginSystem<Artis>` | يُحدَّد بواسطة الامتداد |
| تغيير مظهر أداة مدمجة | `ArtisOptions.gizmoConfigs` | لا |

وسّع `ArtisItemMap` واستدعِ `item.registerItemAdapter()` قبل `run()` لإضافة أنواع عناصر تستخدم مسار الأوامر والسجل الحالي.

### عقد وراثة المحرر

لإنشاء محرر مخصص، وسّع `BaseArtis` ونفّذ `createStore()` و`createInstance()`. ينفّذ `BaseStore` المخصص `items` و`unbind()`. عند استخدام `Artis` أو `SceneArtis` مباشرةً، ركّب الميزات عبر نقاط التوسعة العامة.

أعد استخدام مسار `run()` في الفئة الأساسية. تُستدعى خطافات البناء داخل `super()` قبل تهيئة حقول الفئة المشتقة. أنشئ كائنات State مستقلة لكل مثيل، واستدعِ دالة `super` المقابلة عند تجاوز `prepareGizmo()` أو `onReady()`.

عند `recreate()`، تُنشئ `createInstance()` مثيلاً من النوع نفسه وتُعاد تهيئة توسعات المثيل. التقط بيانات التحرير قبل التحرير النهائي للموارد باستخدام `captureRecreationInitializer()`، وحرّر الموارد المملوكة للنوع المخصص في `disposeVariantResources()` مع إرجاع Promise التنظيف.

## البيانات الوصفية والأوامر

يخزّن `ItemSchema.extension` بيانات أعمال آمنة لـ JSON ليست خاصية عرض. استخدم الأمر المدمج عندما يجب أن يدخل التغيير إلى السجل ويُفعّل مزامنة البيانات ويُكتب مرة أخرى إلى JSON الخاص بـ SceneArtis:

```ts
const command = artis.command.execute('item.updateExtension', {
  itemId: 'title',
  extension: { 'vendor.review': { status: 'approved' } },
  mode: 'merge',
})
await command.completion
```

يدمج `merge` حقول المستوى الأول؛ ويستبدل `replace` كائن الامتداد بالكامل. لا تخزّن عقد DOM أو الدوال أو المراجع الدائرية أو Player Items أو الكائنات الثنائية الكبيرة. يكتب `operations.setItemExtension()` و`deleteItemExtensions()` مباشرةً ولا ينشئان إدخالات في السجل.

يجب أن يلتقط الأمر المخصص لقطة ما قبل التنفيذ الخاصة به وينفّذ `execute()` و`undo()` و`redo()`. غلّف التنفيذ في دالة أعمال مُنمّطة: تعليق معامل مصنع مخصص لا يقيّد معرّفات الأوامر النصية العشوائية في مواقع استدعاء أخرى. تجنّب تجاوز المعرّفات المدمجة. تُسجَّل الأوامر المخصصة في تتبعات التشخيص افتراضيًا؛ اضبط `recordable: false` للأوامر التقنية الداخلية. يلغي `cancelBatch()` تجميع السجل فقط؛ ولا يتراجع عن الأوامر الفرعية المنفّذة.

## استيراد الأصول المحلية

تتطلب عمليات استيراد `File` المحلية وجود `assetImportProvider` أثناء الإنشاء:

```ts
const provider: ArtisAssetImportProvider = {
  async uploadAsset ({ kind, file, signal }) {
    const form = new FormData()
    form.append('kind', kind)
    form.append('file', file)
    const response = await fetch('/api/assets', { method: 'POST', body: form, signal })
    if (!response.ok) throw new Error(`upload failed: ${response.status}`)
    return await response.json() as { url: string }
  },
  async prepareEffect ({ file }) {
    return { file, warnings: [] }
  },
}
```

مرّر `signal` إلى طلبات الشبكة حتى يتمكن الإلغاء أو التخلص من المثيل من إيقاف الإدخال/الإخراج. أعد عنوان URL دائمًا غير فارغ؛ لا تحتفظ بعنوان URL مؤقت صالح فقط في الصفحة الحالية. يمكن أن يعيد تحضير Effect ملفًا بديلًا وأبعادًا وتحذيرات.

## HTML Cards

تربط أنواع Card قيمة `cardType` المحفوظة بـ HTML وقت التشغيل ويجب تسجيلها قبل إنشاء عنصر Card المقابل. أوضاع المحتوى هي `inline` و`dom` و`document` متعدد الملفات. طبّق التحديثات باستخدام `artis.htmlCard.patch()`؛ واستدعِ `refresh()` عند عدم توفر معالج تصحيح. تحقّق من `source` المتفق عليه في رسائل iframe. اعزل HTML غير الموثوق به وعقّمه قبل إدراجه في DOM.

قبل إلغاء تسجيل نوع Card، تأكد من عدم بقاء أي مثيل من ذلك النوع على Canvas، ثم استدعِ `artis.htmlCard.registry.unregister(type)`.

## الحالات وGizmos

أضف حالات `BaseState` مخصصة عبر `options.states`، وحدّد معرّف الحالة الأولية عبر `defaultState`. يجب أن يكون لكل حالة معرّف فريد. يوفّر `Artis` الأدوات المضمّنة `imageCut` و`imageExpand` و`imageMask` و`imageTextEdit`.

تدير State دورة حياة الأداة؛ ويتولى Gizmo الرسم واختبار الإصابة والإدخال. يمكن لامتداد بسيط تسجيل مصنع State وGizmo بشكل ذري:

```ts
const registration = artis.states.registerBundle({
  gizmos: [['vendor.review-guide', ({ owner }) => new ReviewGuideGizmo(owner)]],
  states: [new BaseState('vendor.review', 'Review', {
    gizmos: ['vendor.review-guide'],
  })],
})

artis.states.activate('vendor.review')
// Leave the bundle's State before disposing the registration.
artis.states.activate('move')
registration.dispose()
```

يتراجع `registerBundle()` إذا فشلت أي خطوة تسجيل. استخدم `replace()` صراحةً لمعرّف موجود؛ لا تعِد استخدام مثيلات Gizmo المرتبطة بدورة الحياة. يمكن للأدوات المعقدة توسيع `BaseState` وتنفيذ `onEnter/onExit/onSuspend/onResume`؛ استخدم `push()/pop()` للتجاوزات المؤقتة. راجع [Artis API](../../api/artis/) لترتيب State/Gizmo ودورة حياة الأداة واختلافات SceneArtis.

## دورة حياة Plugin

ركّب إضافات المنتج على جانب المضيف. يمكن للإضافات الإعلان عن تبعيات وتنفيذ `activate/deactivate`؛ عطّلها قبل التخلص من Artis. وسّع `BaseArtis` فقط عند تنفيذ متغير مصدر بيانات جديد والحفاظ على عقود Renderer وItem وState وGizmo والأحداث والاسترداد والتخلص الكاملة.

راجع [اختصارات لوحة المفاتيح](../developer-keybindings/) و[GizmoConfig](../developer-gizmo-config/) و[الأحداث](../developer-events/) للحصول على تفاصيل التكامل ذات الصلة.

## ملاحظات التنفيذ

### الأوامر المخصصة

بالنسبة لمعرّفات الأوامر المدمجة، يتحقق `registerCommand()` من معاملات المصنع ونوع الإرجاع الملموس مقابل `CommandRegistry`. بالنسبة للمعرّفات المخصصة، علّق المصنع بـ `(args: Args) => ...` أو `CommandFactory<Args, Result>`.

يجب أن يلتقط الأمر المخصص لقطة ما قبل التنفيذ الخاصة به وينفّذ `execute()` و`undo()` و`redo()`. بعد التسجيل، غلّف التنفيذ في دالة أعمال مُنمّطة:

```ts
type SetReviewArgs = { itemId: string; reviewed: boolean }

function setReviewed (artis: Artis, args: SetReviewArgs): Command {
  return artis.command.execute('vendor.review.set', args)
}
```

تعليق معامل مصنع مخصص لا يقيّد معرّفات الأوامر النصية العشوائية في مواقع استدعاء أخرى. لا تتجاوز المعرّفات المدمجة. تُسجَّل الأوامر المخصصة في تتبعات التشخيص افتراضيًا؛ اضبط `recordable: false` للأوامر التقنية الداخلية. يلغي `cancelBatch()` تجميع السجل فقط ولا يتراجع عن الأوامر الفرعية المنفّذة.

### استيراد الأصول

عند رفع ملف محلي، مرّر `signal` إلى طلبات الشبكة حتى يتمكن الإلغاء أو التخلص من المثيل من إيقاف الإدخال/الإخراج. أعد عنوان URL دائمًا غير فارغ؛ لا تحتفظ بعنوان URL مؤقت محدد النطاق بالصفحة كأصل أعمال. يمكن أن يعيد تحضير Effect ملفًا بديلًا وأبعادًا وتحذيرات. ابدأ عمليات الاستيراد عبر `asset.import` وانتظر الإكمال:

```ts
const command = artis.command.execute('asset.import', {
  kind: 'image',
  source: { type: 'file', file },
  select: true,
})
await command.completion
```

### دورة حياة State وGizmo

تبني انتقالات State رسم Gizmo الهدف الكامل قبل تنفيذ خطافات خروج State القديمة ودخول State الجديدة. عند الفشل، يبقى State القديم وGizmos قابلة للاستخدام. اضبط `isolated = true` لمنح أدوات التأكيد/الإلغاء جلسة سجل خاصة بها.

استخدم `GizmoTool` عندما يجب أن تتشارك Gizmos المثيلات أو تبعيات الإنشاء أو رسم أداة ديناميكي. فضّل رسوم التسجيل للامتدادات العادية لأنها أسهل في التركيب والفحص والتفريغ ذريًا. إذا التقط Gizmo مؤشرًا، يتأخر التدمير وقت التشغيل للمجموعة القديمة حتى تكتمل تسلسل الإدخال.

## كشف أوامر الامتداد لوكيل

تسجيل Artis وتفويض الوكيل منفصلان. سجّل أمرًا قابلًا للتنفيذ وقابلًا للتراجع، ثم قدّم السياسة عبر `agentCommandMetadata` الخاص بـ `createArtisCanvasBridge`. المصنع وحده لا يمنح أي إذن للوكيل، ولا يقرأ كود SDK الإنتاجي ملفات Skill.

| حقل البيانات الوصفية | تعريف المضيف |
| --- | --- |
| `agentCallable` | ما إذا كان يجوز للوكيل استدعاؤه |
| `risk` / `requiresConfirmation` | سياسة المخاطر والتأكيد التي لا يمكن للنموذج إضعافها |
| `changesDocument` | ما إذا كان التنفيذ يعدّل المستند |
| `argsSchema` | التحقق من المعاملات الخارجية |
| `resolveTargetIds` | كل هدف قراءة/كتابة، بما في ذلك المراجع المتداخلة والأب/الابن |

يتقاطع الاكتشاف والتنفيذ مع البيانات الوصفية مع الأوامر المسجلة ويطبّق فحوصات الهدف والقفل والقراءة فقط والموارد. استخدم بادئات الأعمال للأسماء، لكن لا تستنتج الأذونات أو الكتابات من تلك البادئات. راجع [Canvas Bridge](../canvas-agent/) و[مثال المضيف](../developer-agent-integration/).
