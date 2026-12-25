# ربط وكيلك الخاص

يمكن للمنتجات التي لديها خدمة محادثة ونموذج قائمة أن تتبنى Artis وAgent SDK العام فقط. لا يتطلب هذا البرنامج التعليمي خدمة Studio الخلفية (daemon) أو SQLite أو `packages/app-protocol`. أولاً [قم بتركيب اللوحة القماشية](../developer-artis/)، ثم راجع [عقد Bridge](../canvas-agent/).

## تحديد مسؤوليات العميل والخادم

يمتلك المتصفح Artis واللقطات (snapshots) والتحقق والتأكيد والتنفيذ. تمتلك خدمتك بيانات اعتماد النموذج والمطالبات (prompts) واستدعاءات الأدوات وسجلات المحادثة. تبادل السياق والمقترحات والإيصالات كـ JSON.

![لقطة اللوحة والمقترح والتحقق وقرار المضيف والتنفيذ والإيصال](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> لقطة اللوحة والمقترح والتحقق وقرار المضيف والتنفيذ والإيصال

يحتاج خادمك الخلفي إلى عمليات للحصول على مقترح من رسالة ولقطة، وقبول إيصال تنفيذ ومتابعة مهمة النموذج. هذه عمليات يحددها المضيف، وليست نقاط نهاية HTTP الخاصة بـ SDK.

## إنشاء Bridge وتتبع السياق

أنشئ Bridge بعد أن يكمل Artis بنجاح `run()`:

```ts
import { createArtisCanvasBridge } from '@galacean/artis-agent-sdk'

const bridge = createArtisCanvasBridge(artis, {
  allowedResourceDomains: ['assets.example.com'],
})

const snapshot = await bridge.getSnapshot()
const unsubscribe = bridge.subscribe(delta => {
  // Notify the host context store; send a fresh snapshot before each task.
})

// On unmount: unsubscribe(), bridge.dispose(), then artis.dispose().
```

استبدل `assets.example.com` بنطاقات أصول HTTPS الخاصة بك وتعامل مع الوصول وإعادة التوجيه ودورة الحياة. أبقِ مفاتيح النموذج خارج الواجهة الأمامية واللقطات ووسائط الأدوات.

تتضمن اللقطات العناصر والتحديد ومنفذ العرض (viewport) والمراجعة (revision) وقدرات الأوامر. حدّ من السياق مع الحفاظ على المعرّفات وحقول البروتوكول. اللقطة المقتطعة ليست مستنداً كاملاً. تغييرات التحديد لا تزيد مراجعة المستند، والاشتراكات لا تحل محل قراءة جديدة قبل الإرسال.

## التحليل والمراجعة والتنفيذ

`HostAgentTransport` أدناه منفّذ بواسطة تطبيقك. يتعامل المثال مع مقترح واحد؛ يوفر `confirm()` واجهة المراجعة الخاصة بك. قد يعيد النموذج إجابة عادية أولاً، لذا ميّز الإجابات عن المقترحات في التطبيق المحيط.

```ts
import type { createArtisCanvasBridge, CanvasCommandValidation } from '@galacean/artis-agent-sdk'
import { parseCanvasCommandProposal } from '@galacean/artis-agent-sdk/protocol'
import type { CanvasCommandProposal, CanvasCommandResult, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol'

type HostAgentTransport = {
  requestProposal(input: { message: string; snapshot: CanvasSnapshot }): Promise<unknown>
  confirm(proposal: CanvasCommandProposal, validation: CanvasCommandValidation): Promise<boolean>
  recordResult(result: CanvasCommandResult): Promise<void>
}

export async function runCanvasTask (
  bridge: ReturnType<typeof createArtisCanvasBridge>,
  host: HostAgentTransport,
  message: string,
): Promise<CanvasCommandResult> {
  const snapshot = await bridge.getSnapshot()
  const raw = await host.requestProposal({ message, snapshot })
  const proposal = parseCanvasCommandProposal(raw)
  const validation = await bridge.validate(proposal)

  async function reportWithoutExecution (
    status: 'rejected' | 'stale' | 'unsupported',
    errorCode: string,
  ): Promise<CanvasCommandResult> {
    const current = await bridge.getSnapshot()
    const result: CanvasCommandResult = {
      proposalId: proposal.proposalId,
      status,
      previousCanvasRevision: current.canvasRevision,
      canvasRevision: current.canvasRevision,
      commands: proposal.commands.map(command => ({
        commandInstanceId: command.commandInstanceId, status, errorCode,
      })),
      affectedElementIds: [],
      snapshot: current,
      errorCode,
    }
    await host.recordResult(result)
    return result
  }

  if (validation.status !== 'valid') {
    return reportWithoutExecution(validation.status, 'HOST_VALIDATION_FAILED')
  }
  if (validation.requiresConfirmation && !await host.confirm(proposal, validation)) {
    return reportWithoutExecution('rejected', 'USER_REJECTED')
  }

  // execute() checks the current canvas again; confirmation is owned by the host.
  const result = await bridge.execute(proposal)
  await host.recordResult(result)
  return result
}
```

ينفّذ المثال تلقائياً العمليات التي لا تتطلب تأكيداً. يمكنك طلب التأكيد لجميع العمليات، لكن يجب ألا تتخطى `validation.requiresConfirmation` أبداً. اعرض الأهداف والنطاق والتغييرات المتحقق منها بدلاً من ملخص النموذج فقط.

يجب على مضيف الإنتاج أيضاً ربط الردود الواردة بالمستخدم الحالي والمشروع والتشغيل والمقترح المعلّق. التحليل لا يثبت الهوية التجارية. أعد المراجعة إذا تغيرت السياسة أو الأهداف أثناء التأكيد: التحقق وقت التنفيذ لا يحصل على تفويض إضافي من المستخدم.

## شكل المقترح وأدوات النموذج

استخدم نوع `CanvasCommandProposal` العام والمحلل كعقد للأداة. يستهدف مثال الأمر الواحد هذا عنواناً رئيسياً في اللقطة الحالية:

```ts
const proposal: CanvasCommandProposal = {
  proposalId: crypto.randomUUID(),
  runId: 'host-run-1',
  baseCanvasRevision: snapshot.canvasRevision,
  intent: 'Move the existing headline',
  risk: 'low',
  requiresConfirmation: false,
  commands: [{
    commandInstanceId: crypto.randomUUID(),
    commandId: 'transform.move',
    args: { itemIds: ['title'], deltaPosition: [24, 0] },
  }],
}
```

يجب أن يكون `title` موجوداً. اكتشف الأوامر المسموح بها من قدرات اللقطة؛ لا تدع النموذج يختلقها. تتحقق سياسة SDK/المضيف من المخاطر والأهداف والوسائط والتأكيد. أبقِ الإجابات واستدعاءات الأدوات والإيصالات منفصلة: الادعاء بأن اللوحة القماشية تغيرت ليس إيصال تنفيذ.

## معالجة الفشل والتزامن وإعادة المحاولة

| النتيجة | إجراء المضيف |
| --- | --- |
| `stale` | اقرأ لقطة جديدة واطلب مقترحاً محدثاً؛ لا تفرض أبداً مقترحاً قديماً بتغيير مراجعته |
| `unsupported` / `rejected` | اشرح النتيجة واضبط الأوامر أو الأهداف؛ أبلغ عن رفض المستخدم حتى لا يبقى النموذج منتظراً |
| `failed` | افحص اللقطة و`persistent` و`recovery` بحثاً عن تغييرات أو تراجع غير مكتمل |
| `applied` مع فشل الإبلاغ | احتفظ بالإيصال وأعد محاولة الإبلاغ، بدلاً من إعادة إنشاء العملية |

أزل التكرار بواسطة `proposalId`؛ لا تعد استخدام معرّف أبداً لحمولات مختلفة. التخزين المؤقت لـ Bridge محدود ومحلي للمثيل. احتفظ بسجلات المقترحات/الإيصالات، وسلسل الكتابات المحلية، واستخدم سجل مهمة أو صندوق صادر (outbox) حيث يلزم. الإلغاء والانقطاع وتبديل المشروع وإلغاء التركيب تتطلب أيضاً إلغاء الطلبات أو تجاهل الردود المتأخرة.

تشكل الأوامر المتعددة خطة ذرية فقط حيث تسمح القدرات؛ التأثيرات غير المتزامنة التعسفية ليست معاملاتية. يحتاج مضيفو المستخدمين المتعددين أيضاً إلى مراجعات مشتركة وعمليات إيداع شرطية تتجاوز `canvasRevision` المحلي للمتصفح.

## التوسع أكثر

تحتاج الأوامر المخصصة إلى تسجيل Artis وبيانات وصفية لـ SDK/المضيف معاً؛ راجع [توسيع Artis](../developer-extensions/). لبطاقات الاستشارة ومراجعات واجهة المستخدم والوسائط وخدمات المشروع، اقرأ [تكامل Studio](../developer-studio-integration/). هذه الوحدات اختيارية لاتصال وكيل أساسي.
