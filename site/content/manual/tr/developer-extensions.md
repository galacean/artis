# Artis'i ve Canvas Etkileşimlerini Genişletme

Artis genel ad alanlarını birleştirmeyi tercih edin. Store, Player, `GizmoManager.activeGizmos` veya dahili bağlantıları değiştirmeyin. Yerleşik Command, State, Gizmo ve Config'lerle çakışmayı önlemek için uzantı kimliklerine iş ad alanı öneki ekleyin, örneğin `vendor.review.set`.

## Bir Uzantı Noktası Seçin

| Gereksinim | Uzantı noktası | Geçmiş |
| --- | --- | --- |
| Bir öğe üzerinde iş meta verilerini saklama | `item.updateExtension` Command | Geri alınabilir |
| Geri alınabilir bir iş eylemi ekleme | `artis.command.registerCommand` | Command tarafından tanımlanır |
| Yerel görseller, video veya Effects içe aktarma | `ArtisOptions.assetImportProvider` + `asset.import` | Geri alınabilir |
| Bir HTML Card türü ekleme | `artis.htmlCard.registry.register` | Card-düzenleme komutları tarafından tanımlanır |
| Bir araç State'i veya canvas etkileşimi ekleme | `artis.states` + `artis.gizmos` | State, History'yi izole edebilir |
| Bir klavye kısayolu ekleme | `artis.keybinding.register` | Bağlı Command'a bağlıdır |
| Yüklenemeyen bir uzantı paketini yönetme | Host yaşam döngüsü veya `PluginSystem<Artis>` | Uzantı tarafından tanımlanır |
| Yerleşik araç görünümünü değiştirme | `ArtisOptions.gizmoConfigs` | Hayır |

Mevcut komut ve geçmiş akışıyla yeni öğe türleri eklemek için `ArtisItemMap` arayüzünü genişletin ve `run()` öncesinde `item.registerItemAdapter()` çağırın.

### Düzenleyici kalıtım sözleşmesi

Özel bir düzenleyici için `BaseArtis` sınıfını genişletin ve `createStore()` ile `createInstance()` metotlarını uygulayın. Özel `BaseStore`, `items` ve `unbind()` üyelerini uygular. `Artis` veya `SceneArtis` doğrudan kullanılırken işlevleri herkese açık genişletme noktaları üzerinden birleştirin.

Temel sınıfın `run()` akışını yeniden kullanın. Oluşturma kancaları, alt sınıf alanları başlatılmadan önce `super()` içinde çalışır. Her örnek için bağımsız State nesneleri oluşturun; `prepareGizmo()` veya `onReady()` metodunu geçersiz kılarken ilgili `super` metodunu çağırın.

`recreate()` sırasında `createInstance()` aynı düzenleyici türünü oluşturmalı ve örneğe ait genişletmeleri yeniden kurmalıdır. Kaynakları serbest bırakmadan önce düzenlemeleri `captureRecreationInitializer()` ile kaydedin. Özel kaynakları `disposeVariantResources()` içinde serbest bırakın ve temizleme Promise’ini döndürün.

## Meta Veriler ve Komutlar

`ItemSchema.extension`, render özelliği olmayan JSON-güvenli iş verilerini saklar. Değişikliğin History'ye girmesi, veri senkronizasyonunu tetiklemesi ve SceneArtis JSON'a geri yazılması gerektiğinde yerleşik Command'ı kullanın:

```ts
const command = artis.command.execute('item.updateExtension', {
  itemId: 'title',
  extension: { 'vendor.review': { status: 'approved' } },
  mode: 'merge',
})
await command.completion
```

`merge` birinci düzey alanları birleştirir; `replace` tüm uzantı nesnesini değiştirir. DOM düğümleri, işlevler, döngüsel referanslar, Player Items veya büyük ikili nesneler saklamayın. `operations.setItemExtension()` ve `deleteItemExtensions()` doğrudan yazar ve History girdisi oluşturmaz.

Özel bir Command, yürütme öncesi anlık görüntüsünü yakalamalı ve `execute()`, `undo()` ve `redo()` uygulamalıdır. Yürütmeyi tipli bir iş işlevi içine sarın: özel bir fabrikanın parametre ek açıklaması, diğer çağrı noktalarındaki rastgele dize Command kimliklerini kısıtlamaz. Yerleşik kimlikleri geçersiz kılmaktan kaçının. Özel Command'lar varsayılan olarak tanılama izlerine kaydedilir; dahili teknik komutlar için `recordable: false` ayarlayın. `cancelBatch()` yalnızca History toplamayı iptal eder; yürütülen alt komutları geri almaz.

## Yerel Varlıkları İçe Aktarma

Yerel `File` içe aktarımları, oluşturma sırasında bir `assetImportProvider` gerektirir:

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

İptal veya örnek imhasının G/Ç'yi iptal edebilmesi için ağ isteklerine `signal` geçirin. Boş olmayan kalıcı bir URL döndürün; yalnızca geçerli sayfada geçerli olan geçici bir URL'yi kalıcı hale getirmeyin. Effect hazırlığı, değiştirme dosyası, boyutlar ve uyarılar döndürebilir.

## HTML Card'lar

Card Türleri, kalıcı bir `cardType`'yi çalışma zamanı HTML'sine eşler ve ilgili Card Item'ı oluşturmadan önce kaydedilmelidir. İçerik modları `inline`, `dom` ve çok dosyalı `document`'dir. Güncellemeleri `artis.htmlCard.patch()` ile uygulayın; yama işleyicisi mevcut olmadığında `refresh()` çağırın. iframe mesajlarında kararlaştırılan `source`'yi doğrulayın. Güvenilmeyen HTML'yi sandbox'a alın ve DOM'a eklemeden önce temizleyin.

Bir Card Türünün kaydını kaldırmadan önce, o türden hiçbir örneğin canvas üzerinde kalmadığından emin olun, ardından `artis.htmlCard.registry.unregister(type)` çağırın.

## State'ler ve Gizmo'lar

Özel `BaseState` örneklerini `options.states` ile ekleyin ve başlangıç State kimliğini `defaultState` ile seçin. State kimlikleri benzersiz olmalıdır. Yerleşik `imageCut`, `imageExpand`, `imageMask` ve `imageTextEdit` araçlarını `Artis` sağlar.

State, araç yaşam döngüsünü yönetir; Gizmo çizim, isabet testi ve girdiyi işler. Basit bir uzantı, bir State ve Gizmo fabrikasını atomik olarak kaydedebilir:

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

`registerBundle()`, herhangi bir kayıt adımı başarısız olursa geri alır. Mevcut bir kimlik için açıkça `replace()` kullanın; yaşam döngüsüne bağlı Gizmo örneklerini yeniden kullanmayın. Karmaşık araçlar `BaseState`'yi genişletebilir ve `onEnter/onExit/onSuspend/onResume` uygulayabilir; geçici geçersiz kılmalar için `push()/pop()` kullanın. State/Gizmo sıralaması, araç yaşam döngüsü ve SceneArtis farklılıkları için [Artis API](../../api/artis/) bölümüne bakın.

## Plugin Yaşam Döngüsü

Ürün plugin'lerini host tarafında birleştirin. Plugin'ler bağımlılık bildirebilir ve `activate/deactivate` uygulayabilir; Artis'i imha etmeden önce bunları devre dışı bırakın. `BaseArtis`'yi yalnızca yeni bir veri kaynağı varyantı uygularken ve eksiksiz Renderer, Item, State, Gizmo, olay, kurtarma ve imha sözleşmelerini sürdürürken genişletin.

İlgili entegrasyon ayrıntıları için [Klavye Kısayolları](../developer-keybindings/), [GizmoConfig](../developer-gizmo-config/) ve [Olaylar](../developer-events/) bölümlerine bakın.

## Uygulama Notları

### Özel Komutlar

Yerleşik Command kimlikleri için `registerCommand()`, fabrikanın bağımsız değişkenlerini ve somut dönüş türünü `CommandRegistry` ile karşılaştırır. Özel kimlikler için fabrikaya `(args: Args) => ...` veya `CommandFactory<Args, Result>` ek açıklaması yapın.

Özel bir Command, yürütme öncesi anlık görüntüsünü yakalamalı ve `execute()`, `undo()` ve `redo()` uygulamalıdır. Kayıttan sonra yürütmeyi tipli bir iş işlevi içine sarın:

```ts
type SetReviewArgs = { itemId: string; reviewed: boolean }

function setReviewed (artis: Artis, args: SetReviewArgs): Command {
  return artis.command.execute('vendor.review.set', args)
}
```

Özel bir fabrikanın parametre ek açıklaması, diğer çağrı noktalarındaki rastgele dize Command kimliklerini kısıtlamaz. Yerleşik kimlikleri geçersiz kılmayın. Özel Command'lar varsayılan olarak tanılama izlerine kaydedilir; dahili teknik komutlar için `recordable: false` ayarlayın. `cancelBatch()` yalnızca History toplamayı iptal eder ve yürütülen alt komutları geri almaz.

### Varlık İçe Aktarma

Yerel bir File yüklerken, iptal veya örnek imhasının G/Ç'yi iptal edebilmesi için ağ isteklerine `signal` geçirin. Boş olmayan kalıcı bir URL döndürün; sayfaya özgü geçici bir URL'yi iş varlığı olarak kalıcı hale getirmeyin. Effect hazırlığı, değiştirme dosyası, boyutlar ve uyarılar döndürebilir. İçe aktarımları `asset.import` ile başlatın ve tamamlanmasını bekleyin:

```ts
const command = artis.command.execute('asset.import', {
  kind: 'image',
  source: { type: 'file', file },
  select: true,
})
await command.completion
```

### State ve Gizmo Yaşam Döngüsü

State geçişleri, eski State çıkış ve yeni State giriş kancalarını işleme almadan önce eksiksiz hedef Gizmo grafiğini oluşturur. Başarısızlık durumunda eski State ve Gizmo'lar kullanılabilir kalır. Onay/iptal araçlarına kendi History oturumlarını vermek için `isolated = true` ayarlayın.

Gizmo'ların örnekleri, oluşturma bağımlılıklarını veya dinamik bir araç grafiğini paylaşması gerektiğinde `GizmoTool` kullanın. Sıradan uzantılar için kayıt grafiklerini tercih edin çünkü bunların birleştirilmesi, incelenmesi ve atomik olarak kaldırılması daha kolaydır. Bir Gizmo bir işaretçiyi yakaladıysa, eski kümenin çalışma zamanında imhası girdi dizisi tamamlanana kadar ertelenir.

## Uzantı Komutlarını Bir Agent'a Sunma

Artis kaydı ve agent yetkilendirmesi ayrıdır. Yürütülebilir, geri alınabilir bir komut kaydedin, ardından `createArtisCanvasBridge`'nin `agentCommandMetadata`'si aracılığıyla ilke sağlayın. Tek başına bir fabrika hiçbir agent izni vermez ve üretim SDK kodu Skill dosyalarını okumaz.

| Meta veri alanı | Host tanımı |
| --- | --- |
| `agentCallable` | Agent'ın bunu çağırıp çağıramayacağı |
| `risk` / `requiresConfirmation` | Modelin zayıflatamayacağı risk ve onay ilkesi |
| `changesDocument` | Yürütmenin belgeyi değiştirip değiştirmediği |
| `argsSchema` | Harici bağımsız değişkenlerin doğrulanması |
| `resolveTargetIds` | İç içe ve üst/alt referanslar dahil her okuma/yazma hedefi |

Keşif ve yürütme, meta verileri kayıtlı komutlarla kesiştirir ve hedef, kilit, salt okunur ve kaynak denetimlerini uygular. Adlar için iş öneklerini kullanın, ancak bu öneklerden izinleri veya yazmaları çıkarım yapmayın. [Canvas Bridge](../canvas-agent/) ve [host örneği](../developer-agent-integration/) bölümlerine bakın.
