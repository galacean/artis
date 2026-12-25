# Kendi Agent'ınızı Bağlayın

Mevcut bir sohbet ve model hizmetine sahip ürünler yalnızca Artis'i ve genel Agent SDK'sını benimseyebilir. Bu eğitim Studio daemon, SQLite veya `packages/app-protocol` gerektirmez. Önce [canvas'ı bağlayın](../developer-artis/), ardından [Bridge sözleşmesini](../canvas-agent/) inceleyin.

## İstemci ve Sunucu Sorumluluklarını Atayın

Tarayıcı Artis'i, anlık görüntüleri, doğrulamayı, onaylamayı ve yürütmeyi yönetir. Hizmetiniz model kimlik bilgilerini, istemleri, araç çağrılarını ve konuşma kayıtlarını yönetir. Bağlamı, teklifleri ve makbuzları JSON olarak değiştirin.

![Tuval anlık görüntüsü, öneri, doğrulama, ana uygulama kararı, yürütme ve makbuz](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Tuval anlık görüntüsü, öneri, doğrulama, ana uygulama kararı, yürütme ve makbuz

Arka ucunuzun bir mesajdan ve anlık görüntüden teklif elde etme ve bir yürütme makbuzunu kabul edip model görevine devam etme işlemlerine ihtiyacı vardır. Bunlar ana makine tarafından tanımlanan işlemlerdir, SDK HTTP uç noktaları değildir.

## Bir Bridge Oluşturun ve Bağlamı İzleyin

Artis `run()` işlemini başarıyla tamamladıktan sonra bir Bridge oluşturun:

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

`assets.example.com` yerine HTTPS varlık alan adlarınızı koyun ve erişimi, yönlendirmeleri ve yaşam döngüsünü yönetin. Model anahtarlarını ön uçtan, anlık görüntülerden ve araç bağımsız değişkenlerinden uzak tutun.

Anlık görüntüler öğeleri, seçimi, görünüm alanını, revizyonu ve komut yeteneklerini içerir. Kimlikleri ve protokol alanlarını koruyarak bağlamı sınırlayın. Kısaltılmış bir anlık görüntü tam bir belge değildir. Seçim değişiklikleri belge revizyonunu artırmaz ve abonelikler göndermeden önce taze bir okumanın yerini almaz.

## Ayrıştırın, İnceleyin ve Yürütün

Aşağıdaki `HostAgentTransport` uygulamanız tarafından uygulanır. Örnek tek bir teklifi işler; `confirm()` inceleme kullanıcı arayüzünüzü sağlar. Bir model önce sıradan bir yanıt döndürebilir, bu nedenle çevreleyen uygulamada yanıtları tekliflerden ayırt edin.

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

Örnek, onay gerektirmeyen işlemleri otomatik olarak yürütür. Tüm işlemler için onay isteyebilirsiniz, ancak `validation.requiresConfirmation` asla atlanmamalıdır. Yalnızca modelin özetini değil, hedefleri, kapsamı ve doğrulanmış değişiklikleri gösterin.

Bir üretim ana makinesi ayrıca gelen yanıtları mevcut kullanıcıya, projeye, çalıştırmaya ve bekleyen teklife bağlamalıdır. Ayrıştırma iş kimliğini oluşturmaz. Onay sırasında politika veya hedefler değişirse yeniden inceleyin: yürütme zamanı doğrulaması ek kullanıcı yetkilendirmesi elde etmez.

## Teklif Yapısı ve Model Araçları

Araç sözleşmesi olarak genel `CanvasCommandProposal` türünü ve ayrıştırıcısını kullanın. Bu tek komutlu örnek, mevcut anlık görüntüdeki bir başlığı hedefler:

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

`title` mevcut olmalıdır. İzin verilen komutları anlık görüntü yeteneklerinden keşfedin; modelin bunları uydurmasına izin vermeyin. SDK/ana makine politikası riski, hedefleri, bağımsız değişkenleri ve onayı doğrular. Yanıtları, araç çağrılarını ve makbuzları ayrı tutun: canvas'ın değiştiği iddiası bir yürütme makbuzu değildir.

## Hata, Eşzamanlılık ve Yeniden Denemeleri Yönetin

| Sonuç | Ana makine eylemi |
| --- | --- |
| `stale` | Yeni bir anlık görüntü okuyun ve güncellenmiş bir teklif isteyin; eski bir teklifi revizyonunu değiştirerek asla zorlamayın |
| `unsupported` / `rejected` | Sonucu açıklayın ve komutları veya hedefleri ayarlayın; modelin beklemeye devam etmemesi için kullanıcı reddini bildirin |
| `failed` | Değişiklikler veya eksik geri alma için anlık görüntüyü, `persistent` ve `recovery` değerlerini inceleyin |
| Raporlama başarısız olduğunda `applied` | İşlemi yeniden oluşturmak yerine makbuzu saklayın ve raporlamayı yeniden deneyin |

`proposalId` ile yinelenenleri ayıklayın; farklı yükler için bir kimliği asla yeniden kullanmayın. Bridge önbelleğe alma sınırlıdır ve örneğe özeldir. Teklif/makbuz kayıtlarını kalıcı hale getirin, yerel yazmaları sıralayın ve gerektiğinde bir görev kaydı veya giden kutusu kullanın. İptal, bağlantı kesilmesi, proje değiştirme ve bağlantıyı kaldırma da isteklerin iptal edilmesini veya geç gelen yanıtların atılmasını gerektirir.

Birden çok komut yalnızca yeteneklerin izin verdiği yerlerde atomik bir plan oluşturur; rastgele eşzamansız etkiler işlemsel değildir. Çok kullanıcılı ana makineler ayrıca tarayıcıya özgü bir `canvasRevision` ötesinde paylaşılan revizyonlara ve koşullu işlemelere ihtiyaç duyar.

## Daha Fazla Genişletin

Özel komutlar hem Artis kaydı hem de SDK/ana makine meta verileri gerektirir; bkz. [Artis'i Genişletin](../developer-extensions/). Danışma kartları, kullanıcı arayüzü revizyonları, medya ve proje hizmetleri için [Studio Entegrasyonu](../developer-studio-integration/) bölümünü okuyun. Bu modüller temel bir agent bağlantısı için isteğe bağlıdır.
