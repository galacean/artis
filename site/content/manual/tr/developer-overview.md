# Geliştirici Belgelerine Genel Bakış

Artis, yapay zeka odaklı yaratıcı ürünler için düzenlenebilir bir tuval sunar. Agent SDK, tuval bağlamını ve kontrollü yürütmeyi bir ajana bağlar. Tuvalleri tek başına benimseyin, mevcut bir ajanı bağlayın veya eksiksiz bir çalışma alanı referansı olarak `apps` kullanın. Ürün işlemleri için [öğreticiye](../studio-quickstart/) bakın.

## Bir Entegrasyon Yolu Seçin

| Yol | Bileşenler | Ana makine sorumlulukları | Buradan başlayın |
| --- | --- | --- | --- |
| Yalnızca tuval | `@galacean/artis`, isteğe bağlı UI/dışa aktarma modülleri | Kapsayıcı, öğeler, araçlar, varlıklar, kaydetme, yaşam döngüsü | [Artis entegrasyonu](../developer-artis/) |
| Tuval + mevcut ajan | Artis + `@galacean/artis-agent-sdk` | Model taşıma, onay UI'ı, makbuzlar, oturumlar, yinelenenleri ayıklama | [Kendi ajanınız](../developer-agent-integration/) |
| Tam yaratıcı uygulama | Referans `apps/web`, `apps/daemon`, `packages/app-protocol` | Ürün, çalışma zamanları, iş akışları, depolama, dağıtım | [Studio entegrasyonu](../developer-studio-integration/) |

Bir tuvalin bir modele, daemon'a veya Studio proje protokolüne ihtiyacı yoktur. Bir ajan bağlantısı UI/medya iş akışları gerektirmez. Eksiksiz uygulama modülleri, genel SDK tarafından otomatik olarak sağlanan hizmetler değil, kaynak referanslarıdır.

## Kullanım amacına göre paket seçme

Yalnızca tuvali gömmek için `@galacean/artis` ile başlayın. Kendi ajanınızın tuvali düzenlemesi için Agent SDK’yı ekleyin. Proje kaydetmek, tuval paylaşmak veya dosya teslim etmek için App Service’i bağlayın.

| Grup | Paket veya CLI | Amaç |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | Tarayıcıda tuvali ve animasyon sahnelerini düzenleme |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | Ajanın tuvali okuması, önerileri doğrulaması ve komutları çalıştırması |
|  | [`@galacean/export-media`](../../api/export-media/) | Sahneleri video, animasyon veya görsel olarak dışa aktarma |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | `DESIGN.md` dosyasını ayrıştırıp tasarım temaları üretme |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | React içinde temaları önizleme ve düzenleme |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | React içinde slaytları ve SVG öğelerini düzenleme |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | Belge kartları için PDF, web sayfası, tablo ve 3D model görüntüleyicileri sağlama |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | İstemci ve sunucu arasında istekleri, olayları ve dosya biçimlerini eşleme |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | Proje servisine bağlanma, olaylara abone olma, `/renderer` ile belgeleri bağlama |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | Proje, iş birliği ve görev servisleri sağlama ve kendi ajanınızı bağlama |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | Çalışma alanı dosyalarını tanımlama, doğrulama ve eser teslimi; `artis-workspace` komutu |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | UI tasarımı, medya üretimi ve SVG slaytlarını etkinleştirme; araç, mod ve görüntüleyici kaydı |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | Yerel servisi başlatıp web sayfasını kendi ajanınızla eşleştirme |

## Sistem İlişkileri

Galacean Effects, oluşturma ve sahne yürütme sağlar. Artis; öğelerin, etkileşimlerin, komutların ve geçmişin sahibidir. Canvas Bridge, anlık görüntüleri okur ve izin verilen komutları doğrular ve yürütür. Ana makine; modellerin, kullanıcı kararlarının, projelerin ve kalıcılığın sahibidir. [Yapay Zeka Odaklı Yaratıcı Altyapıya](../developer-ai-native-architecture/) bakın.

## Önerilen Sıra

1. Bir veri modu seçin: iş öğeleri için Artis; mevcut Effects JSONScene verileri veya sahne animasyonu için SceneArtis.
2. Sıfır olmayan bir kapsayıcıda başlatın ve düzenlemeyi, kaydetmeyi ve imhayı bağlayın.
3. Gerektiğinde Bridge bağlamı, doğrulama, onay, yürütme ve makbuz geri bildirimi ekleyin.
4. İşiniz için üretim, danışma, yapıtlar, iş birliği ve kurtarma ekleyin. Paylaşılan sürümler ve ana makine yetkilendirmesi açık bir tasarım gerektirir.

## Tuval ve Uzantı Referansları

- [Artis tuvali](../developer-artis/) ve [SceneArtis sahneleri](../developer-scene/)
- [Olaylar ve ana makine entegrasyonu](../developer-events/) ve [veri sözleşmeleri](../developer-data/)
- [Uzantılar](../developer-extensions/), [klavye kısayolları](../developer-keybindings/) ve [Gizmo yapılandırması](../developer-gizmo-config/)
- [Öğe düzenleyici UI'ı](../developer-element-editor/) ve [sorun giderme](../developer-troubleshooting/)
- [Canvas Bridge](../canvas-agent/), [kendi ajanınız](../developer-agent-integration/) ve [Studio](../developer-studio-integration/)

Dışa aktarımlar için [Artis API'sine](../../api/artis/) ve [Agent SDK API'sine](../../api/agent-sdk/) bakın. Komutlar [geliştirme kılavuzunda](https://github.com/galacean/artis/blob/HEAD/docs/developing.md) yer alır. Sürümleri ve eş bağımlılıkları gerçekten tükettiğiniz paketlere göre kontrol edin.
