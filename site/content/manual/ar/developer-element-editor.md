# دمج واجهة مستخدم محرر العناصر

يوفر `@galacean/design-system-ui` نماذج React ومعاينات HTML. يوفر `@galacean/design-system/element-editor` مخططات مستقلة عن الإطار، وربطات الحقول، ومعاملات التحرير. يتحكم المضيف في نطاق التحديد، والسجل العام، والأذونات، واستمرارية المستند.

## تحديد عناصر الأعمال

عرّف الحقول القابلة للتحرير ونطاق التحديد باستخدام `ElementEditorSchema`؛ لا حاجة لتغيير اللوحة المدمجة في الحزمة. مثال لعناصر SVG:

```tsx
import { useEffect, useState } from 'react'
import { SchemaElementEditor } from '@galacean/design-system-ui'
import type { ElementEditorSchema } from '@galacean/design-system/element-editor'
import type { Artis } from '@galacean/artis'

const schema: ElementEditorSchema = {
  id: 'my-svg-editor',
  selection: { namespace: 'svg', excludeSelector: 'defs, clipPath, mask, symbol, metadata' },
  sections: [{ title: 'Appearance', fields: [
    { key: 'fill', label: 'Fill', control: 'color', binding: { kind: 'style', property: 'fill' } },
    { key: 'strokeWidth', label: 'Stroke width', control: 'number', min: 0,
      binding: { kind: 'attribute', name: 'stroke-width' } },
  ] }],
}

export function SvgEditor ({ artis, cardId }: { artis: Artis; cardId: string }) {
  const [element, setElement] = useState<Element | null>(null)
  useEffect(() => {
    const targeting = artis.htmlCard.elementTargeting
    const off = targeting.on('selectionchange', selection => setElement(selection?.element ?? null))
    const entered = targeting.enter(cardId, { ...schema.selection, selectableRoot: 'body' })
    if (!entered) off()
    return () => { off(); if (entered) targeting.exit() }
  }, [artis, cardId])
  return <SchemaElementEditor schema={schema} element={element} />
}
```

تُطبَّق قواعد التحديد بشكل متسق على النقر/التمرير داخل iframe، واختبار الإصابة في المضيف، و`select()` البرمجي، والتحقق من الرسائل المُعادة. يؤدي تحديث قواعد بطاقة ما إلى إعادة إنشاء جلسة التحديد الخاصة بها. امنح تدفقات أعمال HTML وSVG مساحات أسماء صريحة ومحددات تضمين/استبعاد.

## الحقول والربطات

يمكن للحقول أن تصرّح عن `key`، و`label`، و`control`، و`binding`، بالإضافة إلى `options`، و`min/max/step`، و`defaultValue`، و`validate`، و`visibleWhen`.

| الربطة | السلوك |
| --- | --- |
| `{ kind: 'style', property }` | تقرأ/تكتب CSS المؤلف أو المحسوب؛ يمكنها الرجوع إلى CSS المضمّن عندما يتعذر على Tailwind التعبير عن قيمة |
| `{ kind: 'attribute', name }` | تقرأ/تكتب السمة الدقيقة وتحافظ على حالة الأحرف؛ `null` أو سلسلة فارغة يزيلها |
| `{ kind: 'text' }` | تحرر النص الورقي؛ ترفض الكتابة عند وجود عناصر فرعية للحفاظ على البنية |
| `{ kind: 'handler', name }` | تفوّض إلى `ElementEditorFieldHandler` مسجّل في المضيف |

استخدم `number` للقيم بلا وحدات و`length` لأطوال CSS. يمكن لحقل `length` تعريف الوحدات، والإعدادات المسبقة، وقيمة افتراضية مخصصة؛ الكلمات المفتاحية مثل `auto` هي إعدادات مسبقة وليست وحدات. حافظ على `calc()`، و`var()`، والقيم التي لا يمكن تحليلها بأمان بدلاً من الكتابة فوقها بصمت.

اعرض اقتراح Token فقط عند التطابق التام. اكتب Token أو قيمة ثابتة أو قيمة منفصلة فقط بعد اختيار صريح من المستخدم. مرّر نية التحرير مثل `tailwindClassToken` و`detachToken` عبر المعاملة؛ لا ترسل قيمة CSS النهائية فقط.

## السجل والاستمرارية

يوفر `SchemaElementEditor` التراجع والإعادة والتصفير محلياً بشكل افتراضي. للسجل على مستوى المضيف، مرّر `onMutation(mutation)` ودع المضيف يستدعي `undo/redo`؛ اضبط `showActions={false}` لإخفاء عناصر التحكم المحلية. لا تسجّل إدخال سجل جديد عندما يكون `changed` مساوياً لـ false.

للتدفقات البسيطة، مرّر `schema` و`element`. للحفاظ على جلسة عبر تغييرات التحديد أو إلغاء تحميل اللوحة، دع المضيف ينشئ ويخزّن `createElementEditorSession()` مؤقتاً؛ لا تنشئ جلسة جديدة عند كل عرض. أبقِ المخطط مستقراً خلال الجلسة وغيّر `schema.id` / `sessionKey` صراحةً عند تغيّر الحقول أو قواعد التحديد.

الاستمرارية مسؤولية المضيف. لمستندات HTML، سلسل المستند الكامل القانوني بدلاً من حفظ قيم النموذج وحدها، مما قد يفقد شجرة SVG/DOM. أدرج عمليات التراجع/الإعادة المُعادة من تحميل الخطوط غير المتزامن في معاملة المضيف.

## عناصر التحكم المخصصة والخطوط

سجّل `ElementEditorFieldHandler` للحقول المعقدة. تستخدم عناصر التحكم المخصصة `renderField()` وتستدعي `onInteractionEnd()` بعد السحب/الإدخال المستمر لإغلاق مجموعة السجل.

في `HtmlElementQuickEditPanel`، يستبدل `renderField` عنصر التحكم في صف نمط عادي، ويضبط `getFieldOptions` النص الإرشادي وحالة القراءة فقط للعتامة المضمنة ودالة إلغاء العملية. في `ElementEditorFieldControl`، يفعّل `dropdown` قائمة منسدلة لحقول الاختيار، ويجعل `opacityInputReadOnly` إدخال العتامة المضمنة لحقل اللون للقراءة فقط.

تأتي خيارات الخطوط من مكتبات خطوط المضيف وخطوط النظام. استخدم `prepareElementFont()` مع `resolveStylesheets` الخاص بالمضيف لتحميل خطوط الويب. طبّق الأنماط فقط بعد التحميل الناجح؛ عند الفشل، أزل أوراق الأنماط المضافة حديثاً واحتفظ بالقيمة الأصلية. يكوّن المضيف عناوين URL للخطوط، والوكلاء، والاستمرارية؛ لا تُضمّن SDK نطاقات الأعمال.

## قائمة التحقق للدمج

- نطاقات تحديد HTML/SVG معزولة وتحديد المؤشر يطابق `select()` البرمجي.
- فتح النموذج، وقراءة القيم الافتراضية، وتبديل العناصر لا تكتب إلى DOM.
- التحريرات، والمعاملات الدفعية، والتراجع/الإعادة، والتصفير تستعيد القيم وربطات Token.
- تُحفظ السمات غير ذات الصلة ولا يمكن لكتابات النص استبدال عناصر لها أبناء.
- بعد الحفظ وإعادة فتح المستند الكامل، تبقى شجرة العقد والسمات والأنماط سليمة.
