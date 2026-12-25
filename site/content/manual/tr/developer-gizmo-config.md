# Gizmo Görünümünü ve Etkileşimini Yapılandırma

GizmoConfig; çizgi genişliğini, rengi, fırçaları, maskeleri, yakınlaştırma adımlarını ve tutamaçları `preferences` öğesinden ayrı bir yapılandırma API’si üzerinden ayarlar. Yerleşik tanımlar, varsayılanlar ve türler, `@galacean/effects-plugin-editor-gizmo` 2D dışa aktarımlarını ve [Artis API](../../api/artis/) tanımlarını izler.

## Oluşturma Zamanı Varsayılanları

Bir tanımı geçersiz kılma ile birleştirmek için `gizmoConfig(definition, partial)` kullanın:

```ts
import { Artis, gizmoConfig, maskConfig, viewportNavigationConfig } from '@galacean/artis'

const artis = new Artis(container, {
  gizmoConfigs: [
    gizmoConfig(maskConfig, { brushSize: 30 }),
    gizmoConfig(viewportNavigationConfig, { zoomStep: 0.05 }),
  ],
})
```

Geçersiz kılmalar `ConfigManager.set` birleştirme semantiğini yeniden kullanır: yalnızca kısmi değerde bulunan alanlar değiştirilir; diğer alanlar varsayılanlarını korur. Bir token için birden fazla geçersiz kılma dizi sırasına göre birleştirilir. Oluşturma geçersiz kılmaları bir ürün varsayılan temelidir, kilit değildir.

`preferences` ve `gizmoConfigs` ayrıdır: ilki son kullanıcı tercihlerini saklar; ikincisi ürün etkileşimi ve görsel varsayılanları tanımlar. Başlatma sırasında cetvelin `enabled` ve `linesVisible` değerleri `preferences.ruler` üzerinden alınır.

## Çalışma Zamanında Okuma ve Güncelleme

```ts
const configs = artis.gizmoManager.configs
const current = configs.get(maskConfig)
configs.set(maskConfig, { brushSize: current.brushSize + 4 })

const off = configs.onChange(maskConfig, change => {
  console.log(change.partial, change.previous, change.current)
})

configs.reset(maskConfig)
off()
```

| API | Davranış |
| --- | --- |
| `get(definition)` | İlk okumada varsayılanları başlatır ve dondurulmuş, salt okunur bir kopya döndürür |
| `set(definition, partial)` | Kısmi değeri yüzeysel olarak birleştirir; değerler değişmediğinde olay yaymaz |
| `reset(definition)` | Tanım varsayılanlarını geri yükler |
| `onChange(definition, listener)` | Tek bir token'a abone olur ve bir abonelikten çıkma işlevi döndürür |

`get()`'den döndürülen nesneyi veya iç içe değerlerini değiştirmeyin. Yerleşik yapılandırmalar öncelikle alan denetimi için TypeScript kullanır; ek çalışma zamanı doğrulaması yalnızca bir tanım `validate` bildirdiğinde çalışır.

## Yerleşik Yapılandırma Aileleri

Yaygın yerleşik tokenlar:

| Amaç | Yapılandırma |
| --- | --- |
| Tekerlek yakınlaştırma ve kaydırma | `viewportNavigationConfig` |
| Cetvel görünümü, kılavuz etkileşimi ve yapışma | `rulerConfig` |
| Görüntü alanı sınırları, dış maske ve güvenli alan | `viewportOverlayConfig` |
| Ön seçim, bölge seçimi ve video önizleme | `selectionPreviewConfig` |
| Taşıma/yeniden boyutlandırma yapıştırma kılavuzları | `selectionSnapConfig` |
| Dönüştürme tel kafes, tutamaçlar, etiketler ve öğe simgeleri | `resizeSelectionConfig` |
| Görüntü kırpma ve genişletme ızgaraları | `imageCutConfig`, `imageExpandConfig` |
| Fırça maskesi | `maskConfig` |
| Hassas Sprite metin düzenleme kutusu | `spriteTextEditConfig` |
| Video/oluşturucu geri bildirim simgeleri | `iconConfig` |
| Öğe oluşturma tel kafes | `itemCreateConfig` |
| Gölgelendirici yükleme | `loadingConfig` |
| Efektler alt öğe düzenleme | `effectsEditModeConfig` |

Kılavuzda ikinci bir tam alan tablosu tutmak yerine kesin alanlar, varsayılanlar ve türler için [Artis API](../../api/artis/) içindeki yapılandırma türlerini kullanın.

## SceneArtis Farkı

Oluşturmadan sonra SceneArtis, `viewportOverlayConfig.outerMaskEnabled`'yi `false`'ye zorlar. Bu alan için oluşturma zamanı geçersiz kılması kalıcı olmaz. Ürün bir dış maske gerektiriyorsa, örneği oluşturduktan sonra çalışma zamanı ConfigManager aracılığıyla ayarlayın.

## Özel Yapılandırmalar

Özel Gizmo'lar, `defineConfig` ile işletme önekli bir token tanımlayabilir ve bunu `ArtisOptions.gizmoConfigs`'ye ekleyebilir. Aynı ID'ye sahip farklı tanımlar çakışır. Yerleşik Gizmo renkleri `0xRRGGBBAA` biçimini kullanır (örneğin opak mavi `0x3B82F6FF`). Son iki basamak alfayı belirtir: `00` tamamen saydam, `FF` ise opaktır. Yarı saydam dolgular için alfayı renk değerinde belirtin; ayrı alfa yapılandırma alanları artık kullanılmaz. Çizgi genişliklerini, isabet mesafelerini ve tutamaç boyutlarını farklı DPR ve yakınlaştırma düzeylerinde doğrulayın.

Özel Gizmo ve State yaşam döngüsü rehberliği için [Uzantılar](../developer-extensions/) bölümüne bakın.
