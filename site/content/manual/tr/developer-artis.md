# Artis Canvas'ını Entegre Etme

Artis tarayıcıda çalışır ve sıfır olmayan boyutlara sahip bağlanmış bir kapsayıcı gerektirir. Bu örnek minimal yaşam döngüsünü gösterir: bir örnek oluşturun, öğeleri yükleyin ve bertaraf edin.

## Entegrasyon Notları

- Örneği istemci tarafında oluşturun; bir SSR sayfasında, kapsayıcı bağlanana kadar bekleyin.
- Oluşturmadan önce kapsayıcıya sabit, sıfır olmayan boyutlar verin.
- Örnek başına `run()`'yi bir kez çağırın. Tüm belgeyi değiştirmek için eski örneği bertaraf edin ve yeni bir tane oluşturun.
- Geri alınabilir yazmalar için Komutlar/İşlemler kullanın. Çalışma zamanı Player ID'leri yerine iş Şemalarını kalıcı hale getirin.
- Bileşen bağlantısı kesildiğinde veya rota değiştiğinde `dispose()`'yi çağırın ve ana bilgisayar olay dinleyicilerini kaldırın.

Mod seçimi ve çalıştırma girdileri için [Artis API](../../api/artis/) ve [SceneArtis entegrasyon konusu](../developer-scene/) bölümlerine bakın.

## Kurulum ve Tarayıcı Ortamı

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math` bir eş bağımlılıktır; paket tarafından bildirilen sürümü kullanın. Artis tarayıcı DOM, Canvas ve WebGL gerektirir. SSR uygulamalarında, istemci kapsayıcısı bağlandıktan sonra örneği oluşturun. Kapsayıcıya sabit, sıfır olmayan boyutlar verin:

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

## En küçük entegrasyon

Gerekli olaylara `run()` öncesinde abone olun. Her örnekte `run()` bir kez çağrılır; tüm belgeyi değiştirmek için eski örneği serbest bırakıp yenisini oluşturun.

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

Başlatma başarısız olursa ve bağlantı kesilirken örneği bertaraf edin.

## Oluşturma Seçenekleri

İlk örnek durumu için `ArtisOptions` kullanın. Çalışma zamanı değişiklikleri için ilgili ad alanını kullanın.

| Alan | Varsayılan | Amaç |
| --- | --- | --- |
| `background` | Ayarlanmamış | `color`, `image`, `chess-board` veya `dot-board` arka planı |
| `enableHistory` | `true` | Geri alınabilir komutları kaydet |
| `maxHistoryLength` | `100` | Geçmiş sınırı; en az 1 olan bir tam sayı olmalıdır |
| `states` / `defaultState` | `[]` / `move` | Ek State’ler ve başlangıç State kimliği |
| `preferences` | Yerleşik varsayılanlar | İlk sayfa, öğe, cetvel, ekran görüntüsü, boyut uyarlama ve eşzamansız yükleme tercihleri |
| `gizmoConfigs` | `[]` | Ürün düzeyinde Gizmo geçersiz kılmaları, dizi sırasına göre birleştirilir |
| `perf` | `false` | Oluşturma sırasında performans toplamayı etkinleştir; raporları almak için yine de bir izleyici gereklidir |
| `fallbackSize` | `[1024, 1024]` | Eksik veya geçersiz kaynak boyutları için geri dönüş; her iki değer de pozitif sonlu sayılar olmalıdır |
| `fontLoadMaxAttempts` | `3` | İlki dahil olmak üzere maksimum yazı tipi yükleme denemesi; minimum 1'dir |
| `editGotoPlaying` | `true` | Renderer'ın bir düzenleme yenilemesinden sonra oynatmayı sürdürüp sürdürmeyeceği |
| `assetImportProvider` | Ayarlanmamış | Ana bilgisayar dosya yükleme ve Effect ön işleme yeteneği |
| `contextRecovery` | Ayarlanmamış | WebGL bağlam kaybı ve kurtarma geri çağırmaları; ayarlanması kurtarmayı etkinleştirir |

`preferences` son kullanıcı tercihleridir; `gizmoConfigs` ürün etkileşim varsayılanlarıdır. Birbirlerinin yerine kullanılamazlar. [Gizmo yapılandırması](../developer-gizmo-config/) ve [Artis API](../../api/artis/) bölümlerine bakın.

## Yazmalar, Geçmiş ve Kalıcılık

Geçmiş'e girmesi gereken değişiklikleri `artis.command` veya Command destekli `artis.operations` yöntemleri aracılığıyla yönlendirin ve eşzamansız Command `completion`'yi bekleyin:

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

`artis.command.executePlan()`, iki ila dört desteklenen eşzamanlı komutu tek bir geri alınabilir işlemde gruplar. Her adımın `commandId`'si, `args` için tamamlanmayı ve tür denetimini belirler. Bir adım dizisini türlendirmek için `AtomicCommandStep` ve geçerli örnekte kayıtlı desteklenen komutları bulmak için `getAtomicPlanCommands()` kullanın.

```ts
artis.command.executePlan([
  { commandId: 'transform.move', args: { itemIds: ['title'], deltaPosition: [24, 0] } },
  { commandId: 'item.setVisibility', args: { itemIds: ['label'], visible: true } },
])
```

`artis.item.getItemSchemas(undefined, true)` ile alınan `items` ve `artis.operations.rulerData` ile alınan `ruler` verilerini birlikte kalıcı olarak saklayın. Düşük düzeyli Element, Item, Store veya Player nesnelerini doğrudan değiştirmek Geçmiş'e girmez ve senkronizasyonu atlayabilir. `scene.datachange`, sürükleme ve eşzamansız kaynak güncellemeleri sırasında sık sık tetiklenebilir; geciktirin, sınırlayın veya sürüme göre kalıcı hale getirin.

İş ID'leri Player çalışma zamanı ID'lerinden farklı olabilir. Yalnızca sabit, benzersiz iş ID'lerini kalıcı hale getirin. Yaygın ad alanları arasında `element`, `operations`, `item`, `command`, `history`, `selection`, `view`, `states`, `gizmos`, `preferences`, `keybinding` ve `screenshot` bulunur. Tam semboller ve türler için [API referansına](../../api/artis/) bakın.

## Olaylar, Hatalar ve Kurtarma

`run()`'yi çağırmadan önce `artis.ready`, `scene.loaded` ve iş olaylarına abone olun. Kalıcılığı kuyruğa almak için `scene.datachange` ve ana bilgisayar tanılaması için `artis.error` / `artis.warning` kullanın. Yükler, zamanlama ve kurtarma davranışı için [Olaylar ve durum](../developer-events/) bölümüne bakın.

`contextRecovery` yapılandırıldığında, Artis WebGL bağlam kaybını ve kurtarmayı işler. Kurtarma sırasında yazmalar engellenebilir. `recreate()` yeni bir örnek döndürür; iş dinleyicileri eski örnekten taşınmaz, bu nedenle referansı değiştirin ve yeniden bağlayın. Yeniden oluşturmadan önce komutların ve eşzamansız kaynak işlerinin tamamlanmasını bekleyin.

## Varlıklar, Ekran Görüntüleri ve UMD

Ana bilgisayar, yerel görüntü, video ve Effect içe aktarımları için `assetImportProvider` sağlar. Kısmi ekran görüntüleri için `artis.screenshot.generateByItemIds()` kullanın. HTML Kartları, diğer öğelerle birleştirilmeden önce geçerli boyutlarında rasterleştirilir.

UMD dağıtımları için önce GE çalışma zamanını, ardından eklentileri bağımlılık sırasına göre ve en son Artis'i yükleyin. `editor-gizmo`, GUI, zengin metin ve multimedya eklentilerine bağlıdır. Genel adlar ve eksiksiz bir betik örneği için [paket UMD referansına](https://github.com/galacean/artis/blob/HEAD/packages/artis/README.md#load-the-umd-build-from-a-cdn) bakın. Üretimde CDN varlıklarını kendi sunucunuzda barındırın.

## Entegrasyon Kontrol Listesi

- Kapsayıcı oluşturmadan önce bağlanmış ve sıfır olmayan boyutlara sahiptir.
- Öğe ID'leri benzersiz ve sabittir; iş kalıcılığı Player ID'lerini saklamaz.
- Yazmalar Komutlar/İşlemler aracılığıyla gerçekleşir; eşzamansız işler beklenir.
- Yüksek frekanslı veri olayları birleştirilir.
- Ana bilgisayar dinleyicileri kaldırılır ve bağlantı kesilirken `dispose()` çağrılır.
- İçe aktarımlar `@galacean/artis` paket kökünden gelir.

## Yalnızca Canvas Ürününün Hâlâ İhtiyaç Duydukları

Yukarıdaki yaşam döngüsü hiçbir agent, daemon, model kimlik bilgisi veya Studio işbirliği hizmeti gerektirmez. Kendi araçlarınızı, kalıcılığınızı, varlıklarınızı ve dışa aktarımınızı gerektiği gibi ekleyin.

`items` ve `ruler` verilerini hizmetinize kaydedin; yeniden açarken iş öğelerini ve cetvel verilerini geri yüklemek için bunları `run({ items, ruler })` aracılığıyla yeni bir örneğe aktarın. Bir `scene.datachange` olayı arka ucun kaydettiğini kanıtlamaz; sınırlamayı, başarısız istekleri ve sürüm sıralamasını işleyin ve kaydetme durumunu görüntüleyin.

Sabit kaynak URL'leri kullanın. Ekran görüntüleri düzenlenebilir şemaların yerini almaz. Dışa aktarma yeteneklerini bir model sunmadan öğe türüne göre oluşturun. Daha sonra, ürün kabuğunu yeniden oluşturmadan bir Bridge eklemek için [agent entegrasyonunu](../developer-agent-integration/) izleyin.
