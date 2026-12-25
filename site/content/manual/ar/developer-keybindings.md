# تكوين اختصارات لوحة مفاتيح Artis

يوفر Artis `artis.keybinding`، الذي يربط مجموعات المفاتيح بـ Commands أو بمعالجات مخصصة. يمكن لـ Commands الدخول إلى History. تناسب المعالجات الإجراءات غير المرتبطة بـ Commands مثل التراجع/الإعادة والخروج من وضع التحرير، أو الإجراءات التي تحتاج إلى سياق وقت التشغيل.

## الاختصارات المدمجة

الملف الشخصي الافتراضي هو `default`. `Cmd` مستقل عن النظام الأساسي: يطابق `metaKey` على macOS و`ctrlKey` على Windows/Linux.

| Command | الاختصار الافتراضي | الإجراء |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | تراجع / إعادة |
| `item.delete` | `Delete` | حذف العناصر المحددة |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | تجميع / إلغاء التجميع |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | محاذاة |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | توسيط أفقيًا / رأسيًا |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | توزيع أفقيًا / رأسيًا |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | إحضار إلى الأمام / إرسال إلى الخلف |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | نقل للأمام / للخلف طبقة واحدة |
| `selection.all` | `Cmd+A` | تحديد الكل |
| `state.exitToMove` | `Esc` | مغادرة State الحالي إلى Move |
| `text.exit` | `Esc` أثناء تحرير النص | الخروج من تحرير النص |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | تكبير / تصغير |
| `viewport.resetZoom` | `Cmd+0` | إعادة تعيين التكبير |
| `viewport.fit` | `Cmd+Shift+0` | ملاءمة منفذ العرض |

يمكن إعادة استخدام `Esc` في نطاقات متبادلة الاستبعاد: فهو يخرج إلى Move خارج تحرير النص ويخرج من تحرير النص أثناء التحرير. عند التركيز على textarea/input، يتم تخطي ارتباطات `global` ويُسمح فقط بارتباطات `editing`.

## تسجيل الارتباطات وإدارتها

سجّل إما `commandId` أو `handler`:

```ts
artis.keybinding.register({
  id: 'vendor.panRight',
  combo: { key: 'arrowright', alt: true },
  commandId: 'viewport.move',
  args: { deltaX: 16, deltaY: 0 },
})

artis.keybinding.register({
  id: 'vendor.save',
  combo: { key: 's', ctrl: true },
  handler: () => saveCurrentScene(),
  label: 'Save',
})

artis.keybinding.setKey('item.delete', { key: 'x', ctrl: true })
artis.keybinding.disable('item.delete')
artis.keybinding.enable('item.delete')
artis.keybinding.unregister('vendor.save')
```

يؤدي اختيار command مدمج إلى تمكين الإكمال والتحقق من الأنواع لـ `args` الخاص به. احذف `args` عندما يقبل command كائنًا فارغًا. استخدم `KeyBindingSpec<'viewport.move'>` للحفاظ على أنواع معاملات command عند تعريف ارتباط بشكل منفصل.

إلغاء تسجيل ارتباط مدمج يعطّله بدلًا من حذفه؛ أما الارتباطات المخصصة فتُزال. يقرأ `getAll()` الارتباطات الخاصة بالملف الشخصي النشط. يشترك `on()` في التسجيل وتغييرات المفاتيح وحالة التمكين وتغييرات الملف الشخصي ويعيد دالة إلغاء اشتراك.

## التعارضات والملفات الشخصية

- يرمي `register` / `setKey` الخطأ `DuplicateComboError` عندما يستخدم معرّف آخر نفس المجموعة في نفس النطاق.
- يمكن للنطاقات المختلفة إعادة استخدام مجموعة لحالات متبادلة الاستبعاد مثل Escape.
- لا يوجد تجاوز `force`؛ ألغِ تسجيل المالك الحالي أو غيّره أولًا.
- استخدم `saveProfile(id)` و`switchProfile(id)` و`deleteProfile(id)` للملفات الشخصية المخصصة. لا يمكن حذف الملف الشخصي `default`.

تُخزَّن تجاوزات المفاتيح وحالات التعطيل في localStorage؛ ويُخزَّن الملف الشخصي النشط بشكل منفصل. تعود البيئات التي لا تحتوي على localStorage، بما في ذلك وضع الخصوصية أو SSR، إلى التخزين في الذاكرة. لا تُحفظ المعالجات ومعرّفات command؛ `pauseAll()` خاص بوقت التشغيل فقط. يستخدم `artis.keybinding` حاليًا `LocalStorageKeyBindingStore` وليس لديه نقطة حقن عامة لمخزن مخصص.

تأتي أحداث لوحة المفاتيح من `Control` في وقت التشغيل. يقبل الارتباط المطابق الحدث بحيث لا يُرسَل أيضًا إلى Gizmos؛ ويتبع الحدث غير المطابق المسار الأصلي (على سبيل المثال، مسافة للتحريك).

راجع [مرجع Artis API](../../api/artis/) للاطلاع على `KeyBindingStore` الكامل وأنواع الارتباطات.
