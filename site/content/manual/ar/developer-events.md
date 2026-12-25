# أحداث Artis وتكامل المضيف

تستخدم أحداث Artis العلوية اصطلاح التسمية `<domain>.<action>`. يُشارك `BaseArtisEvents` بين Artis وSceneArtis؛ كما يعرض Artis العادي أحداث حالة التحرير (Editing State). راجع [واجهة Artis البرمجية](../../api/artis/) للاطلاع على أنواع الحمولات (payload) الكاملة.

## الاشتراك والتنظيف

اشترك قبل `run()` عند مراقبة التهيئة أو التحميل. مرّر نفس مرجع الدالة إلى `on()` و`off()`. عند إلغاء التركيب (unmount)، أزل مستمعي المضيف قبل استدعاء `dispose()`. ينظّف الكائن اشتراكاته الخاصة؛ ويجب على المضيف أيضًا مسح الإغلاقات (closures) والمؤقتات وقوائم الانتظار الدائمة.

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

يُطلق `artis.init` بشكل متزامن أثناء الإنشاء، قبل أن يتلقى المستدعون عادةً الكائن. استخدم `artis.ready` لتهيئة التطبيق.

## الاستمرارية وواجهة المستخدم المحلية

يُطلق `scene.datachange` بعد مزامنة الأوامر وتحديثات الموارد غير المتزامنة والتراجع/الإعادة. قد يُطلق بشكل متكرر أثناء السحب. يحمل الحدث `ArtisData`. راجع [دليل البيانات](../developer-data/) لطريقة حفظ حالة التحرير.

استخدم تقليل التكرار (debounce) أو التقييد (throttle) أو الكتابة حسب الإصدار بدلًا من إرسال طلب شبكة لكل حدث. افصل تحديثات واجهة المستخدم المحلية عن الاستمرارية الكاملة: استخدم `item.propertychange` للوحات الخصائص، و`selection.change` / `selection.preselectchange` للتحديد والتحويم، و`view.transform` للتكبير والترجمة.

## السجل والأخطاء واستعادة WebGL

يبلّغ `history.change` عن التنفيذ والتراجع والإعادة وتغييرات السجل الأخرى. حمولات `item.dragstart` و`item.drag` و`item.dragend` هي سلاسل من نوع التفاعل، وليست معرّفات عناصر (Item IDs)؛ استعلم عن واجهات التحديد البرمجية للعناصر المحددة.

يمثّل `artis.error` فشلًا فعليًا ويتضمن لقطة تشخيصية. يعني `artis.warning` أن وقت التشغيل تدهور واستمر؛ لا تعاملهما بنفس سياسة الأخطاء. يبلّغ `renderer.contextlost` و`renderer.contextrestored` عن استعادة WebGL؛ وقد يتضمن الحدث المستعاد إخفاقات في المزامنة. عند تفعيل خيار المُنشئ `contextRecovery`، تناسب ردود ندائه تنسيق الاستعادة، بينما تناسب أحداث العارض العلوية تحديثات واجهة المستخدم.

| الحدث | الحمولة | الغرض |
| --- | --- | --- |
| `artis.ready` | لا شيء | المثيل جاهز للتفاعل. يُطلق الحدث قبل اكتمال الوعد الذي يعيده `run()`. |
| `scene.loaded` | لا شيء | تم تحميل مشهد المشغّل؛ قد يُطلق بشكل متكرر عند تبديل SceneArtis للمشاهد |
| `scene.datachange` | `ArtisData` | تغيّرت البيانات المحرّرة |
| `selection.change` | `string[]` | تم تحديد معرّفات عناصر الأعمال |
| `selection.preselectchange` | `string \| undefined` | تغيّر التحديد المسبق للتحويم |
| `item.propertychange` | `{ id, propertyKeys }` | العنصر والحقول المتغيرة |
| `history.change` | `HistoryOperation` | تغيّرت حالة السجل |
| `renderer.contextlost` | لا شيء | فُقد سياق WebGL |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | استعادة السياق ونتيجة المزامنة |
| `artis.error` / `artis.warning` | بيانات تشخيصية | تعامل مع الإخفاقات والمشكلات القابلة للاسترداد بشكل منفصل |
| `font.loadfailed` | `FontLoadFailedEventInfo` | الاستعادة بعد فشل جميع محاولات تحميل الخط |

ينطبق `item.errorCreate` فقط على إخفاقات الموارد أثناء إنشاء العنصر. تُضبط حالة الخطأ ويبقى التحميل نشطًا عند إطلاقه. حالة الخطأ خاصة بوقت التشغيل ولا تُحفظ في Schema؛ يُحفظ نص الخطأ المخصص. قبل تطبيق بديل الخط، تحقق من أن العنصر لا يزال موجودًا وأن قيم الخط لم تتغير. استخدم نفس الأمر حتى لا يتمكن البديل المتأخر من الكتابة فوق تعديل لاحق للمستخدم.

قد يتضمن `item.errorCreate` و`font.loadfailed` حالة HTTP اختيارية وعناوين URL للموارد. تكشف الأوامر أيضًا عن `failure` / `failures` (`CommandFailureInfo`) مع المرحلة والتصنيف والعنصر وسياق الطلب. لا تؤدي إخفاقات الوسائط العادية بالضرورة إلى رفض `completion`؛ افحص التشخيصات قبل الحفظ أو الإبلاغ عن النجاح. راجع [استكشاف أخطاء الموارد وإصلاحها](../developer-troubleshooting/).

## أحداث Artis فقط

يعرض Artis العادي أيضًا أحداث الحالة وتحرير الصور:

| الحدث | الحمولة | الغرض |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | تغيّرت حالة التحرير |
| `image-cut.change` | `{ box: Box2 }` | تغيّرت حدود بكسل قص الصورة |
| `image-expand.change` | `{ box: Box2 }` | تغيّرت حدود بكسل توسيع الصورة |

`source` هو سياق المضيف الممرّر إلى `states.activate/push/pop`. تُفعّل الحالة الأولية أثناء الإنشاء، لذا يتلقى المستهلكون الخارجيون عادةً الانتقالات اللاحقة فقط.

لا يمرّر SceneArtis أحداث الحالة العلوية هذه. اشترك في `StateManager` العام فقط عند تنفيذ امتدادات متقدمة للحالة/Gizmo:

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

يمكن أن يؤدي التشغيل والإيقاف وتبديل المشاهد للقراءة فقط أيضًا إلى إطلاق أحداث StateManager. راجع [واجهة Artis البرمجية](../../api/artis/) لشكل الحدث الكامل.

## الاستعادة من فشل تحميل الخط

يُعيّن `fontLoadMaxAttempts` افتراضيًا على ثلاث محاولات، بما في ذلك الطلب الأول. يُطلق `font.loadfailed` فقط بعد فشل جميع المحاولات. بعد تحديد عنوان URL بديل، نفّذ نفس أمر الخط وانتظر `completion` الخاص به:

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

أعد فحص العنصر وقيم الخط قبل تطبيق بديل غير متزامن حتى لا تتمكن استجابة متأخرة من الكتابة فوق تعديل لاحق. لا تُبطل عنوان URL الخاص بـ `blob:` بينما قد لا يزال التراجع/الإعادة يشير إليه.

## الأحداث على كائنات أخرى

هذه ليست أحداث Artis العلوية:

- أحداث التقدم والإكمال على `artis.operations.exporter`.
- أحداث StateManager `stateChange` و`transitionError` وأحداث السجل على `artis.states`.
- ردود نداء `activate/deactivate` من `PluginSystem` مخصص.
- أحداث DOM الأصلية وEffects Player وGizmo المخصصة.

## الفروقات بين Artis وSceneArtis

يمرّر Artis العادي `state.change` و`image-cut.change` و`image-expand.change`. لا يمرّر SceneArtis هذه الأحداث العلوية؛ يمكن لامتدادات الحالة/Gizmo المتقدمة الاشتراك في `sceneArtis.states`. فضّل مساحات الأسماء العامة والأحداث المشتركة للتشغيل وتحميل المشاهد وتغييرات البيانات.

راجع [الامتدادات والتفاعلات](../developer-extensions/) لمعرفة ارتباطات لوحة المفاتيح وتكامل الحالة/الأوامر، و[واجهة Artis البرمجية](../../api/artis/) لأنواع الأحداث الكاملة.

## ربط الأحداث بسياق الوكيل

تُطلق أحداث اللوحة سياق المضيف وقوائم انتظار الحفظ؛ ويوفر Bridge `subscribe()` تغييرات موحّدة. اقرأ لقطة حديثة قبل المهمة وعالج إيصالها بعد ذلك. لا تؤسس أحداث التحديد/العرض للحفظ، ولا ينبغي لكل حدث أن يبدأ مهمة نموذج جديدة.

عند إلغاء التركيب، ألغِ طلبات المضيف الجارية، وألغِ الاشتراك، وتخلّص من Bridge، ثم تخلّص من Artis. أعد الربط بعد إعادة الإنشاء وامنع الاستجابات القديمة من الوصول إلى اللوحة الجديدة. راجع [تكامل الوكيل](../developer-agent-integration/).
