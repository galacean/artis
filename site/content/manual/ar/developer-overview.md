# نظرة عامة على وثائق المطورين

يوفر Artis لوحة رسم قابلة للتحرير لمنتجات إبداعية أصلية بالذكاء الاصطناعي. تربط Agent SDK سياق لوحة الرسم والتنفيذ المُتحكَّم به بوكيل. يمكنك اعتماد لوحة الرسم وحدها، أو ربط وكيل موجود، أو استخدام `apps` كمرجع لمساحة عمل متكاملة. لعمليات المنتج، راجع [البرنامج التعليمي](../studio-quickstart/).

## اختر مسار التكامل

| المسار | المكونات | مسؤوليات المضيف | ابدأ من هنا |
| --- | --- | --- | --- |
| لوحة الرسم فقط | `@galacean/artis`، وحدات واجهة المستخدم/التصدير الاختيارية | الحاوية، العناصر، الأدوات، الأصول، الحفظ، دورة الحياة | [تكامل Artis](../developer-artis/) |
| لوحة الرسم + وكيل موجود | Artis + `@galacean/artis-agent-sdk` | نقل النموذج، واجهة التأكيد، الإيصالات، الجلسات، إزالة التكرار | [وكيلك الخاص](../developer-agent-integration/) |
| تطبيق إبداعي متكامل | مرجع `apps/web`، `apps/daemon`، `packages/app-protocol` | المنتج، بيئات التشغيل، سير العمل، التخزين، النشر | [تكامل Studio](../developer-studio-integration/) |

لا تحتاج لوحة الرسم إلى نموذج أو خادم خفي أو بروتوكول مشروع Studio. لا يتطلب اتصال الوكيل سير عمل واجهة المستخدم/الوسائط. وحدات التطبيق المتكاملة هي مراجع مصدرية، وليست خدمات توفرها SDK العامة تلقائيًا.

## اختيار الحزم حسب الاستخدام

ابدأ بـ `@galacean/artis` لتضمين اللوحة فقط. أضف Agent SDK ليسمح لوكيلك بتعديلها. اربط App Service لحفظ المشاريع أو مشاركة اللوحة أو تسليم الملفات.

| المجموعة | الحزمة أو أداة CLI | الاستخدام |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | تحرير اللوحة والمشاهد المتحركة في المتصفح |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | تمكين الوكيل من قراءة اللوحة والتحقق من المقترحات وتنفيذ الأوامر |
|  | [`@galacean/export-media`](../../api/export-media/) | تصدير المشاهد كفيديو أو رسوم متحركة أو صور |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | تحليل `DESIGN.md` وإنشاء سمات التصميم |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | معاينة السمات وتحريرها في React |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | تحرير الشرائح وعناصر SVG في React |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | توفير قارئات PDF وصفحات الويب والجداول والنماذج ثلاثية الأبعاد لبطاقات المستندات |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | مشاركة الطلبات والأحداث وصيغ الملفات بين العميل والخادم |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | الاتصال بخدمة المشاريع والاشتراك في الأحداث وعرض المستندات عبر `/renderer` |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | توفير خدمات المشاريع والتعاون والمهام وربط وكيلك |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | التصريح بملفات مساحة العمل والتحقق منها وتسليم الأعمال؛ يوفر أمر `artis-workspace` |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | تفعيل تصميم UI وتوليد الوسائط وشرائح SVG حسب الحاجة؛ وتسجيل الأدوات والأوضاع والقارئات |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | بدء الخدمة المحلية وإقران صفحة الويب بوكيلك |

## علاقات النظام

يوفر Galacean Effects العرض وتنفيذ المشهد. يمتلك Artis العناصر والتفاعلات والأوامر والسجل. يقرأ Canvas Bridge اللقطات ويتحقق من الأوامر المسموح بها وينفذها. يمتلك المضيف النماذج وقرارات المستخدم والمشاريع والاستمرارية. راجع [البنية التحتية الإبداعية الأصلية بالذكاء الاصطناعي](../developer-ai-native-architecture/).

## الترتيب الموصى به

1. اختر وضع البيانات: Artis لعناصر الأعمال؛ SceneArtis لبيانات JSONScene الحالية في Effects أو لتحريك المشهد.
2. قم بالتهيئة في حاوية غير صفرية واربط التحرير والحفظ والتخلص.
3. أضف سياق Bridge والتحقق والتأكيد والتنفيذ وتغذية الإيصالات الراجعة عند الحاجة.
4. أضف التوليد والاستشارة والمخرجات والتعاون والاسترداد حسب أعمالك. تحتاج الإصدارات المشتركة وتفويض المضيف إلى تصميم صريح.

## مراجع لوحة الرسم والامتدادات

- [لوحة رسم Artis](../developer-artis/) و[مشاهد SceneArtis](../developer-scene/)
- [الأحداث وتكامل المضيف](../developer-events/) و[عقود البيانات](../developer-data/)
- [الامتدادات](../developer-extensions/)، و[اختصارات لوحة المفاتيح](../developer-keybindings/)، و[تكوين Gizmo](../developer-gizmo-config/)
- [واجهة محرر العناصر](../developer-element-editor/) و[استكشاف الأخطاء وإصلاحها](../developer-troubleshooting/)
- [Canvas Bridge](../canvas-agent/)، و[وكيلك الخاص](../developer-agent-integration/)، و[Studio](../developer-studio-integration/)

راجع [Artis API](../../api/artis/) و[Agent SDK API](../../api/agent-sdk/) للاطلاع على الصادرات. توجد الأوامر في [دليل التطوير](https://github.com/galacean/artis/blob/HEAD/docs/developing.md). تحقق من الإصدارات والاعتماديات النظيرة مقابل الحزم التي تستهلكها فعليًا.
