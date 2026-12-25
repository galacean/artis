# تكوين مظهر Gizmo والتفاعل معه

يتحكم GizmoConfig في عرض الخط واللون والفرش والأقنعة وزيادات التكبير والمقابض عبر واجهة إعداد منفصلة عن `preferences`. تتبع التعريفات المدمجة والقيم الافتراضية والأنواع صادرات 2D من `@galacean/effects-plugin-editor-gizmo` و[Artis API](../../api/artis/).

## القيم الافتراضية وقت الإنشاء

استخدم `gizmoConfig(definition, partial)` لدمج تعريف مع تجاوز:

```ts
import { Artis, gizmoConfig, maskConfig, viewportNavigationConfig } from '@galacean/artis'

const artis = new Artis(container, {
  gizmoConfigs: [
    gizmoConfig(maskConfig, { brushSize: 30 }),
    gizmoConfig(viewportNavigationConfig, { zoomStep: 0.05 }),
  ],
})
```

تعيد التجاوزات استخدام دلالات دمج `ConfigManager.set`: تُستبدل فقط الحقول الموجودة في القيمة الجزئية؛ وتحتفظ الحقول الأخرى بقيمها الافتراضية. تُدمج التجاوزات المتعددة لرمز واحد بترتيب المصفوفة. تجاوزات وقت الإنشاء هي خط أساس افتراضي للمنتج، وليست قفلاً.

`preferences` و`gizmoConfigs` منفصلان: يخزّن الأول تفضيلات المستخدم النهائي؛ ويحدد الثاني تفاعل المنتج والقيم الافتراضية المرئية. عند التهيئة، تُضبط قيمتا `enabled` و`linesVisible` للمسطرة من `preferences.ruler`.

## القراءة والتحديث وقت التشغيل

```ts
const configs = artis.gizmoManager.configs
const current = configs.get(maskConfig)
configs.set(maskConfig, { brushSize: current.brushSize + 4 })

const off = configs.onChange(maskConfig, change => {
  console.log(change.partial, change.previous, change.current)
})

configs.reset(maskConfig)
off()
```

| API | السلوك |
| --- | --- |
| `get(definition)` | يهيّئ القيم الافتراضية عند أول قراءة ويعيد نسخة مجمّدة للقراءة فقط |
| `set(definition, partial)` | يدمج جزئياً بشكل سطحي؛ ولا يصدر حدثاً عندما تكون القيم دون تغيير |
| `reset(definition)` | يستعيد القيم الافتراضية للتعريف |
| `onChange(definition, listener)` | يشترك في رمز واحد ويعيد دالة إلغاء الاشتراك |

لا تعدّل الكائن المُعاد من `get()` أو قيمه المتداخلة. تستخدم التكوينات المدمجة TypeScript بشكل أساسي لفحص الحقول؛ ولا يعمل التحقق الإضافي وقت التشغيل إلا عندما يعلن تعريف عن `validate`.

## عائلات التكوين المدمجة

رموز الإعدادات المدمجة الشائعة:

| الغرض | التكوين |
| --- | --- |
| التكبير بعجلة الفأرة والتحريك | `viewportNavigationConfig` |
| عرض المسطرة والتفاعل مع خطوط الإرشاد والمحاذاة إليها | `rulerConfig` |
| حدود منفذ العرض والقناع الخارجي والمنطقة الآمنة | `viewportOverlayConfig` |
| التحديد المسبق وتحديد المنطقة ومعاينة الفيديو | `selectionPreviewConfig` |
| أدلة المحاذاة للتحريك وتغيير الحجم | `selectionSnapConfig` |
| الإطار السلكي للتحويل والمقابض والتسميات وأيقونات العناصر | `resizeSelectionConfig` |
| شبكات قص الصور وتوسيعها | `imageCutConfig`، `imageExpandConfig` |
| قناع الفرشاة | `maskConfig` |
| مربع تحرير نص Sprite الدقيق | `spriteTextEditConfig` |
| أيقونات التغذية الراجعة للفيديو/المولّد | `iconConfig` |
| الإطار السلكي لإنشاء العناصر | `itemCreateConfig` |
| تظليل التحميل | `loadingConfig` |
| تحرير العناصر الفرعية للتأثيرات | `effectsEditModeConfig` |

استخدم أنواع التكوين في [Artis API](../../api/artis/) للحصول على الحقول والقيم الافتراضية والأنواع الدقيقة بدلاً من الاحتفاظ بجدول حقول كامل ثانٍ في الدليل.

## اختلاف SceneArtis

بعد الإنشاء، تفرض SceneArtis تعيين `viewportOverlayConfig.outerMaskEnabled` إلى `false`. ولا يستمر تجاوز وقت الإنشاء لهذا الحقل. إذا كان المنتج يتطلب قناعاً خارجياً، فاضبطه عبر ConfigManager وقت التشغيل بعد إنشاء المثيل.

## التكوينات المخصصة

يمكن لـ Gizmos المخصصة تعريف رمز ببادئة أعمال باستخدام `defineConfig` وإضافته إلى `ArtisOptions.gizmoConfigs`. تتعارض التعريفات المختلفة التي تحمل المعرّف نفسه. تستخدم ألوان Gizmo المدمجة التنسيق `0xRRGGBBAA` (مثل الأزرق المعتم `0x3B82F6FF`). يمثل الرقمان الأخيران قيمة ألفا: `00` شفاف تمامًا و`FF` معتم. للتعبئة شبه الشفافة، حدد ألفا ضمن قيمة اللون؛ لم تعد حقول إعداد ألفا المنفصلة مستخدمة. تحقق من عرض الخطوط ومسافات الإصابة وأحجام المقابض عند مستويات DPR والتكبير المختلفة.

راجع [Extensions](../developer-extensions/) للحصول على إرشادات دورة حياة Gizmo وState المخصصة.
