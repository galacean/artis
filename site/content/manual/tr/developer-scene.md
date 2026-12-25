# SceneArtis Sahnelerini Entegre Etme

Girdi bir Galacean Effects `SceneArtis` olduğunda veya tek bir örneğin sahneler arasında geçiş yapması, görüntü alanı varyantlarını yönetmesi ya da sahne düzeyinde oynatmayı kontrol etmesi gerektiğinde `JSONScene` kullanın. İşletmeye ait `ItemSchema[]` için [Artis Canvas entegrasyonunu](../developer-artis/) kullanın.

## Minimal Entegrasyon

```ts
import { SceneArtis } from '@galacean/artis'
import type { SceneArtisRunInput, spec } from '@galacean/artis'

export async function mountScene (
  container: HTMLElement,
  scene: spec.JSONScene,
): Promise<() => void> {
  const artis = new SceneArtis(container)
  const input: SceneArtisRunInput = {
    sources: [{ url: scene, views: [{ viewSize: [1080, 1920] }] }],
  }
  try {
    await artis.run(input)
  } catch (error) {
    artis.dispose()
    throw error
  }
  return () => artis.dispose()
}
```

Kapsayıcı bağlanmış olmalı ve sıfır olmayan boyutlara sahip olmalıdır. Uzak URL'ler tarayıcı tarafından getirilir ve CORS'a izin vermelidir. İkinci bir istekten kaçınmak için önceden yüklenmiş bir JSONScene nesnesi geçirin.

## Girdiler ve Görüntü Alanı Varyantları

`run()` bir veya daha fazla kaynak kabul eder:

```ts
type SceneArtisRunInput = {
  sources: SceneSourceInput[]
  activeSceneId?: string
  typeTable?: ArtisItemTypeTable
  showStandardProduct?: boolean
}

type SceneSourceInput = {
  url: spec.JSONScene | string
  ruler?: Partial<RulerSceneData>
  views?: SceneView[]
}
```

Her kaynak bir orijinal sahne oluşturur. Her `views` girdisi bir boyut varyantı ekler, böylece bir kaynak `1 + views.length` sahne üretir. `activeSceneId` varsayılan olarak ilk sahneye ayarlanır. Generator, Card, Effects ve benzeri öğeler için tür belirsizliğini çözmek üzere `typeTable` kullanın. `showStandardProduct` ilk orijinal sahneyi salt okunur olarak işaretleyebilir.

| `SceneView` alanı | Açıklama |
| --- | --- |
| `viewSize` | Canvas boyutları `[width, height]` |
| `safeArea` | İç boşluklar `[top, bottom, left, right]` |
| `direction` | Boyut uyarlama yönü, `x` veya `y` |
| `tick` | Oluşturma sonrasında `gotoAndStop`'ya geçirilen örnek zamanı |
| `ruler` | Bu görünümün cetveli; varsayılan olarak boştur ve özgün sahnenin kılavuzlarını devralmaz |

SizeAdapt yeniden akışı `run()` seçeneğiyle değil, `preferences.sizeAdapt.enabled` ile kontrol edilir.

## Oynatma, Geçiş ve Düzenleme

| API | Amaç |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | Etkin sahnenin veya sahne listesinin izole kopyalarını oku |
| `switchScene(sceneId)` | Bir sahne geçişini kuyruğa al ve geri alma/yineleme içine dahil et |
| `play(time?)` / `stop(time?)` / `seek(time)` | Sahneyi oynat, durdur veya konumlandır |
| `setPlaying(playing)` | Oynatmayı ayarla; bir zaman gerektiğinde önce `seek()` çağır |
| `setSafeAreaEnabled(enabled)` | Güvenli alanı göster veya gizle |
| `exportScene*()` | Kopyalanmış geçerli, seçili veya tüm JSONScene verilerini dışa aktar |
| `recreate()` / `reproduce(input)` | Geçerli durumdan veya yakalanmış bir anlık görüntüden yeniden oluştur |

`switchScene()`, `Promise<SceneSwitchResult>` döndürür; tamamlanmasını bekleyip `result.ok` değerini kontrol edin. Sahne geçişleri dahili olarak kuyruğa alınır. `run()` ve `reproduce()` çağrılarını eşzamanlı yapmayın.

Store'ya veya çalışma zamanı Player'a yazmak yerine verileri düzenlemek için `command.execute()` veya `operations` kullanın. SceneArtis, Item düzenlemelerini geri alma/yineleme dahil olmak üzere JSONScene'e geri senkronize eder.

## Kalıcılık, Kurtarma ve Bertaraf

`scene.datachange` yükü `ArtisData` türündedir. Cetveller dahil düzenleme durumunu `exportSnapshot()` ile kaydedip `reproduce()` ile geri yükleyin. `exportScene*()`, cetvelleri içermeyen oynatma JSON'unu dışa aktarır. Sık kaydetme işlemlerinde debounce, birleştirme veya sürümleme kullanın.

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

`run()`'den önce `scene.loaded`, `artis.ready`, `artis.error` ve `renderer.contextlost`'ya abone olun. Başlatma hatalarından sonra veya bağlantıyı kaldırırken `dispose()`'yu çağırın ve ana bilgisayar dinleyicilerini kaldırın. Oynatma ve salt okunur işaretleyiciler, ana bilgisayar yetkilendirmesinin yerini almaz.

## Entegrasyon Kontrol Listesi

- `sources`: En az bir kaynak sağlayın; uzak varlıklar için CORS'a izin verin veya ayrıştırılmış bir nesne geçirin.
- `safeArea` sırası `[top, bottom, left, right]`'dir.
- Commands/Operations aracılığıyla düzenleyin ve `exportSnapshot()` ile kalıcı hale getirin.
- `run()` ve `reproduce()`'yu eşzamanlı olarak çalıştırmayın; sökme sırasında bertaraf edin.

Tam türler için [Artis API referansına](../../api/artis/) bakın.
