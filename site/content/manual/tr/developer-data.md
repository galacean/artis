# Veri Sözleşmeleri, Mimari ve Çalışma Zamanı Gereksinimleri

Artis, iş verilerini, Command/History'yi, State tabanlı tuval etkileşimlerini, Player projeksiyonunu ve sahne dışa aktarımını tek bir örnekte birleştirir. UI, izinler, yüklemeler ve ağ kalıcılığı ana bilgisayara aittir; Artis bir düzenleme oturumu içinde tutarlılığı korur. Salt okunur State'ler ve oynatma, etkileşim kısıtlamalarıdır, sunucu tarafı yetkilendirme değildir.

## Artis ve SceneArtis Doğruluk Kaynakları

| Mod | Başlangıç girdisi | Düzenleme doğruluk kaynağı | Kalıcılık çıktısı |
| --- | --- | --- | --- |
| `Artis` | `ArtisRunInput` | `items` / `ruler` | `artis.item.getItemSchemas(undefined, true)` + `artis.operations.rulerData` |
| `SceneArtis` | `JSONScene`, URL veya birden çok kaynak | `JSONScene` + `items` / `ruler` | `exportSnapshot()` |

Artis, bir öğe dizisine sahip ürünler için uygundur. SceneArtis, yeniden kullanılan Effects çıktısı, birden çok sahne ve boyut varyantları için uygundur. Her iki mod da History ve çalışma zamanı senkronizasyonunu korumak için Command'ları kullanır; JSONScene, Store ve Player'ı birlikte doğrudan değiştirmeyin.

## ID'ler ve Yazma Sınırları

Artis'te iş Item ID'leri, Effects çalışma zamanı Item ID'leri ve Scene ID'leri bulunur. Genel seçim, olaylar, Command bağımsız değişkenleri ve öğe API'leri iş ID'lerini kullanır; Player ID'leri çalışma zamanı eşlemeleridir ve kalıcı hale getirilmemelidir. Scene ID'leri `activeSceneId`, sahne değiştirme ve sahneye göre dışa aktarımı destekler; dizi indeksleri yalnızca geçerli anlık görüntü için geçerlidir.

Geri alma, yineleme ve kalıcılık gerektiren değişiklikleri Command'lar üzerinden yönlendirin:

```ts
const command = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [280, 180] },
})
await command.completion
```

Store, Player veya nesne özelliklerine doğrudan yazma işlemleri History'ye otomatik olarak girmez. Asenkron kaynak değişikliklerini sunucuya işlemeden önce `completion` değerini bekleyin.

## Olaylar ve Kalıcılık

- Kalıcılığı tetiklemek için `scene.datachange` kullanın, ancak sürükleme ve asenkron kaynak güncellemeleri sırasında sık sık tetiklenebileceğinden sürüm bazında debounce, throttle veya birleştirme uygulayın.
- Yerel özellik paneli yenilemesi için `item.propertychange` ve seçim UI'si için `selection.change` kullanın.
- `SceneArtis`: `scene.datachange` yükü `ArtisData` türündedir. Cetveller dahil düzenleme durumunu `exportSnapshot()` ile kaydedip `reproduce()` ile geri yükleyin. `exportScene*()`, cetvelleri içermeyen oynatma JSON'unu dışa aktarır.
- `exportScene*()` izole bir kopya döndürür; bunu değiştirmek dahili Store'u değiştirmez.

## Agent Studio Paylaşılan Tuval Sınırı

Agent Studio, aynı projenin pencerelerini senkronize etmek için uygulama katmanında bir Yjs belgesi kullanır ve kalıcılık daemon tarafından yönetilir. Bir tarayıcı bağlaması paylaşılan öğeleri Artis'e yansıtır; görünüm alanı, seçim ve işleme önbellekleri yerel kalır. Geri alma, geçerli pencerede başlatılan değişiklikleri izler.

Daemon, tuval belgelerini, sürümleri ve koşullu commit makbuzlarını `app.sqlite` içinde saklar. Veritabanı şema 1 kullanır ve proje ile konuşma başlıklarının kaynağını kaydeder. Geliştirme doğrulaması için ayrı bir `ARTIS_AGENT_DATA_DIR` kullanın; dağıtım ve depolama ayrıntıları için [daemon referansına](https://github.com/galacean/artis/blob/HEAD/apps/daemon/README.md) bakın.

Bu bir Agent Studio entegrasyonudur, Artis veya genel Canvas Bridge'de otomatik çok oyunculu destek değildir. Özel ana bilgisayarlar yine de taşıma, kalıcılık, izinler ve geçmiş politikasını uygular. Agent Studio teklif commit'leri kaydedilen sürümü ve içerik karmasını kontrol eder; manuel düzenlemeleri birleştirmek teklif doğrulamasını atlatmaz.

## Yaşam Döngüsü ve Sistem Sınırları

`BaseArtis` bileşim kökü Item, Command, History, State, Gizmo, Selection, View, Preferences ve isteğe bağlı özellikleri bir araya getirir. Effects Player bir çalışma zamanı projeksiyonudur. SceneArtis, Command'lar ve geri alma/yineleme sonrasında düzenlemeleri JSONScene'e geri senkronize eder. Bertaraf etme, Player'ı, Gizmo'ları, DOM dinleyicilerini, abonelikleri ve GPU kaynaklarını serbest bırakır; bir örnek `dispose()` sonrasında yeniden kullanılamaz.

İş uzantıları, Store, Renderer, Player bağdaştırıcıları veya dahili kablolamaya değil, paket kökü API'lerine bağlı olmalıdır. Genel türler ve üyeler için [Artis API'sine](../../api/artis/) bakın.

## Tarayıcı ve Kaynak Gereksinimleri

Artis, modern ES modülleri, DOM, Canvas ve WebGL gerektirir. Kapsayıcıyı oluşturmadan önce sıfır olmayan boyutlarla bağlayın; gizli bir kapsayıcı görünür hale geldiğinde düzeni yeniden değerlendirin. Tarayıcı politikaları veya sürücüleri WebGL bağlamı oluşturmayı veya kurtarmayı engelleyebilir.

Uzak görüntüler, video, yazı tipleri ve JSONScene kaynakları tarayıcı CORS ve MIME gereksinimlerini karşılamalıdır. Ana bilgisayar, kaynak zaman aşımlarını, geri dönüşleri, bağlam kaybı kurtarmasını, bellek baskısını ve bertaraf etmeyi ele almalıdır. Depo Browserslist'i statik bir lint temelidir, uyumluluk garantisi değildir. Yayınlamadan önce gerçek hedef tarayıcıları, cihazları, DPR'yi, ağ koşullarını ve WebGL kurtarmasını doğrulayın.

## Agent ve Uygulama Veri Sınırları

Genel Canvas anlık görüntüleri, teklifler ve sonuçlar, eksiksiz bir proje veritabanı değil, JSON-güvenli taşıma sözleşmeleridir. Anlık görüntüler kesilebilir ve kayıpsız yedekler değildir; çalışmayı iş verisi sözleşmesi aracılığıyla kalıcı hale getirin.

Bridge revizyonu, paylaşılan tuval sürümü, brief/etkileşim sürümü ve yapıt revizyonu farklı sınırları korur. Eşzamanlılığı ve kalıcılığı ayrı ayrı ele alın. [Mimariye](../developer-ai-native-architecture/) ve [Studio veri akışına](../developer-studio-integration/) bakın.
