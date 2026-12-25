# Artis Olayları ve Ana Makine Entegrasyonu

Üst düzey Artis olayları `<domain>.<action>` adlandırma kuralını kullanır. `BaseArtisEvents`, Artis ve SceneArtis tarafından paylaşılır; normal Artis ayrıca düzenleme-State olaylarını da sunar. Tam yük tipleri için [Artis API](../../api/artis/) bölümüne bakın.

## Abone Olma ve Temizleme

Başlatma veya yükleme gözlemlenirken `run()` öncesinde abone olun. Aynı fonksiyon referansını `on()` ve `off()`'ye geçirin. Kaldırma sırasında `dispose()` çağrılmadan önce ana makine dinleyicilerini kaldırın. Örnek kendi aboneliklerini temizler; ana makine ayrıca kapanışları, zamanlayıcıları ve kalıcılık kuyruklarını da temizlemelidir.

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

`artis.init`, oluşturma sırasında eşzamanlı olarak tetiklenir ve genellikle çağıranlar örneği almadan önce gerçekleşir. Uygulama başlatma için `artis.ready` kullanın.

## Kalıcılık ve Yerel Arayüz

`scene.datachange`, komut senkronizasyonu, asenkron kaynak güncellemeleri ve geri al/yinele işlemlerinden sonra tetiklenir. Sürükleme sırasında sık sık tetiklenebilir. Olay `ArtisData` taşır. Düzenleme durumunu kaydetmek için [veri kılavuzuna](../developer-data/) bakın.

Her olay için ağ isteği göndermek yerine geciktirme, sınırlama veya sürüme göre yazma uygulayın. Yerel arayüz güncellemelerini tam kalıcılıktan ayırın: özellik panelleri için `item.propertychange`, seçim ve üzerine gelme için `selection.change` / `selection.preselectchange` ve yakınlaştırma ile öteleme için `view.transform` kullanın.

## Geçmiş, Hatalar ve WebGL Kurtarma

`history.change`, yürütme, geri alma, yineleme ve diğer geçmiş değişikliklerini bildirir. `item.dragstart`, `item.drag` ve `item.dragend` yükleri Item ID'leri değil, etkileşim tipi dizeleridir; seçili öğeler için seçim API'lerini sorgulayın.

`artis.error` gerçek bir hatayı temsil eder ve tanılama anlık görüntüsü içerir. `artis.warning`, çalışma zamanının bozulduğunu ve devam ettiğini belirtir; bunları aynı hata politikası olarak değerlendirmeyin. `renderer.contextlost` ve `renderer.contextrestored` WebGL kurtarmayı bildirir; geri yüklenen olay senkronizasyon hataları içerebilir. Yapıcı seçeneği `contextRecovery` etkinleştirildiğinde, geri çağırmaları kurtarma orkestrasyonu için uygundur; üst düzey oluşturucu olayları ise arayüz güncellemeleri için uygundur.

| Olay | Yük | Amaç |
| --- | --- | --- |
| `artis.ready` | Yok | Örnek etkileşime hazırdır. Olay, `run()` tarafından döndürülen Promise tamamlanmadan önce tetiklenir. |
| `scene.loaded` | Yok | Oynatıcı sahnesi yüklendi; SceneArtis sahneleri değiştirdiğinde tekrar tekrar tetiklenebilir |
| `scene.datachange` | `ArtisData` | Düzenlenen veri değişti |
| `selection.change` | `string[]` | İş öğesi ID'leri seçildi |
| `selection.preselectchange` | `string \| undefined` | Üzerine gelme ön seçimi değişti |
| `item.propertychange` | `{ id, propertyKeys }` | Değişen öğe ve alanlar |
| `history.change` | `HistoryOperation` | Geçmiş durumu değişti |
| `renderer.contextlost` | Yok | WebGL bağlamı kayboldu |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | Bağlam kurtarma ve senkronizasyon sonucu |
| `artis.error` / `artis.warning` | Tanılama verisi | Hataları ve kurtarılabilir sorunları ayrı ayrı ele alın |
| `font.loadfailed` | `FontLoadFailedEventInfo` | Tüm yazı tipi yükleme denemeleri başarısız olduktan sonra kurtarma |

`item.errorCreate` yalnızca öğe oluşturma sırasındaki kaynak hataları için geçerlidir. Tetiklendiğinde hata durumu ayarlanır ve yükleme etkin kalır. Hata durumu yalnızca çalışma zamanına özgüdür ve Schema'da kaydedilmez; özel hata metni kaydedilir. Yazı tipi geri dönüşü uygulamadan önce öğenin hâlâ mevcut olduğunu ve yazı tipi değerlerinin değişmediğini doğrulayın. Geç bir geri dönüşün sonraki kullanıcı düzenlemesinin üzerine yazamaması için aynı komutu kullanın.

`item.errorCreate` ve `font.loadfailed` isteğe bağlı HTTP durumu ve kaynak URL'leri içerebilir. Komutlar ayrıca aşama, sınıflandırma, öğe ve istek bağlamı ile `failure` / `failures` (`CommandFailureInfo`) sunar. Sıradan medya hataları `completion`'yi mutlaka reddetmez; başarıyı kalıcı hale getirmeden veya bildirmeden önce tanılamayı inceleyin. [Kaynak hatası sorun giderme](../developer-troubleshooting/) bölümüne bakın.

## Yalnızca Artis Olayları

Normal Artis ayrıca State ve görüntü düzenleme olaylarını da sunar:

| Olay | Yük | Amaç |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | Düzenleme State'i değişti |
| `image-cut.change` | `{ box: Box2 }` | Görüntü kırpma piksel sınırları değişti |
| `image-expand.change` | `{ box: Box2 }` | Görüntü genişletme piksel sınırları değişti |

`source`, `states.activate/push/pop`'ye geçirilen ana makine bağlamıdır. Başlangıç State'i oluşturma sırasında etkinleşir, bu nedenle harici tüketiciler genellikle yalnızca sonraki geçişleri alır.

SceneArtis bu üst düzey State olaylarını iletmez. Yalnızca gelişmiş State/Gizmo uzantıları uygularken genel `StateManager`'ye abone olun:

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

Oynatma, durdurma ve salt okunur sahne değiştirme de StateManager olaylarını tetikleyebilir. Tam olay şekli için [Artis API](../../api/artis/) bölümüne bakın.

## Yazı Tipi Yükleme Hatasından Kurtarma

`fontLoadMaxAttempts` varsayılan olarak ilk istek dahil üç deneme yapar. `font.loadfailed` yalnızca tüm denemeler başarısız olduktan sonra tetiklenir. Bir geri dönüş URL'si çözüldükten sonra aynı yazı tipi komutunu yürütün ve `completion`'sini bekleyin:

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

Geç bir yanıtın sonraki bir düzenlemenin üzerine yazamaması için asenkron bir geri dönüş uygulamadan önce öğeyi ve yazı tipi değerlerini yeniden kontrol edin. Geri al/yinele hâlâ başvurabilecekken `blob:` URL'sini iptal etmeyin.

## Diğer Nesnelerdeki Olaylar

Bunlar üst düzey Artis olayları değildir:

- `artis.operations.exporter` üzerindeki ilerleme ve tamamlanma olayları.
- StateManager `stateChange`, `transitionError` ve `artis.states` üzerindeki kayıt olayları.
- Özel bir `PluginSystem`'den gelen `activate/deactivate` geri çağırmaları.
- Yerel DOM, Effects Player ve özel Gizmo olayları.

## Artis ve SceneArtis Farkları

Normal Artis `state.change`, `image-cut.change` ve `image-expand.change`'yi iletir. SceneArtis bu üst düzey olayları iletmez; gelişmiş State/Gizmo uzantıları `sceneArtis.states`'ye abone olabilir. Oynatma, sahne yükleme ve veri değişiklikleri için genel ad alanlarını ve paylaşılan olayları tercih edin.

Klavye bağlamaları ve State/Command entegrasyonu için [Uzantılar ve etkileşimler](../developer-extensions/) bölümüne, tam olay tipleri için [Artis API](../../api/artis/) bölümüne bakın.

## Olayları Agent Bağlamına Bağlama

Canvas olayları ana makine bağlamını ve kaydetme kuyruklarını tetikler; Bridge `subscribe()` normalleştirilmiş değişiklikler sağlar. Bir görevden önce güncel bir anlık görüntü okuyun ve ardından makbuzunu işleyin. Seçim/görünüm olayları kaydetmeyi tesis etmez ve her olay yeni bir model görevi başlatmamalıdır.

Kaldırma sırasında, devam eden ana makine isteklerini iptal edin, abonelikten çıkın, Bridge'i bertaraf edin, ardından Artis'i bertaraf edin. Yeniden oluşturmadan sonra yeniden bağlayın ve eski yanıtların yeni canvas'a ulaşmasını önleyin. [Agent entegrasyonu](../developer-agent-integration/) bölümüne bakın.
