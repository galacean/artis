# Studio ile Yaratıcı Bir Ürün Geliştirin

`apps` içindeki Agent Studio; tuval, sohbet, projeler, UI tasarımı ve medya hizmetlerini bir araya getirir. Tam deneyim için çalıştırın veya mevcut bir üründe modülleri uyarlayıp değiştirin. Yalnızca tuval veya ajan entegrasyonu için [entegrasyon yolları](../developer-overview/) ile başlayın.

## Referans Uygulamayı Çalıştırın

Depo bağımlılıklarını [geliştirme kılavuzunda](https://github.com/galacean/artis/blob/HEAD/docs/developing.md) açıklandığı şekilde yükleyin, ardından kök dizinden çalıştırın:

```sh
pnpm dev:agent
```

Varsayılan Web URL'si `http://localhost:3001/`'dir; daemon `http://127.0.0.1:4000` kullanır. Bir çalışma zamanı ve model, ardından gerekli medya sağlayıcısını yapılandırın. Ayrı olarak başlatılan bir ön uç, `VITE_ARTIS_SERVER_URL` aracılığıyla hizmete yönelebilir.

Varsayılan yerel veri dizini `.aa/`'dir. Bağımsız geliştirme örnekleri yeni bir `ARTIS_AGENT_DATA_DIR` ve çakışmayan daemon/Web bağlantı noktaları kullanabilir. Şema veya örnek sorunlarını çözmek için mevcut verileri silmeyin. Anahtarları, oluşturulan varlıkları ve konuşmaları Git dışında tutun.

## Modül Haritası

Aşağıdaki yollar depo köküne göredir. Bunlar uygulama kılavuzlarıdır, kararlı genel paket giriş noktaları değildir.

| Modül | Uygulama | Korunacak sorumluluk |
| --- | --- | --- |
| Ürün ve projeler | `apps/web/src/app/`, `features/projects/` | Proje/konuşma sahipliği, yönlendirme, yükleme ve hatalar |
| Sohbet ve etkileşimler | `apps/web/src/features/chat/` | Akışlı mesajlar, soru kartları, öneriler, görevler ve makbuzlar |
| Tuval entegrasyonu | `features/canvas/use-artis-canvas-bridge.ts`, `use-canvas-proposals.ts` | Yaşam döngüsü, bağlam, politika, onay ve yürütme sonuçları |
| Uygulama sözleşmeleri | `packages/app-protocol/src/` | REST, SSE, etkileşimler, medya ve kalıcılık için istemci/sunucu anlaşması |
| Çalıştırmalar ve modeller | `packages/app-server/src/runs/`, `runtimes/`, `providers/` | Zamanlama, çalışma zamanları, iptal, sıralı olaylar ve model çağrıları |
| Yaratıcı danışmanlık | `packages/app-server/src/creative/` | Gereksinimler, köken, toplama, onay, yetkilendirme ve devam |
| UI ve tasarım sistemleri | `packages/plugins/src/ui-design/`, `apps/design-systems/` | İş akışı, eser revizyonları, varlıklar ve sistem referansları |
| Medya üretimi | `packages/app-server/src/media/` | Sağlayıcı yetenekleri, görevler, sonuçlar, iptal ve hatalar |
| İş birliği ve depolama | `apps/web/src/features/collaboration/`, `packages/app-server/src/storage/` | Yjs bağlama, paylaşılan sürümler, koşullu commit'ler ve proje verileri |

`@galacean/artis-agent-sdk`, tuval işlemleri protokolünü ve Bridge’i sağlar. Uygulama ile servis `@galacean/artis-app-protocol` paketini paylaşır. `@galacean/artis-app-client` tarayıcı istemcisini, `@galacean/artis-app-server` ise yürütücülerin, çalışma alanlarının ve erişim ilkelerinin enjekte edilebildiği servis çekirdeğini sunar. Genel paketler dahili sandbox SDK’larına bağımlı değildir. Yerel daemon ile ayrı backend aynı arayüzü kullanır. Paket sınırları ve başlatma için [App Service kılavuzuna](https://github.com/galacean/artis/blob/HEAD/docs/app-services.md) bakın.

## Yaratıcı Bir İsteği Takip Edin

1. Web, tuval senkronizasyonunu bekler, bir anlık görüntü ve paylaşılan sürüm yakalar ve görevi gönderir.
2. Daemon bir Run oluşturur. Çalışma zamanı çıktısı, SSE aracılığıyla görüntülenen sıralı olaylara dönüşür.
3. Gereksinimler eksik olduğunda, yaratıcı hizmet özeti ve soruyu kalıcı hale getirir ve çalıştırmayı askıya alır.
4. Yanıt, mevcut sürüme göre koşullu olarak kabul edilir. Hizmet özeti ve yürütme hazırlığını güncellerken, bir devam outbox'ı sonraki Run'ı bağlar.
5. Web, tuval önerilerini Bridge aracılığıyla doğrular ve yürütür, makbuzları bildirir ve paylaşılan tuval durumunu koşullu olarak commit eder.
6. UI/medya iş akışları, önizleme, yeniden kullanım veya ekleme için çıktılar döndürür. Üretim, bağlama, kaydetme ve dışa aktarma ayrı kalır.

Her eşzamansız sınırda, yürütmeyi başarısız sonuç senkronizasyonundan ayırt edin. Üretimin veya bir tuval değişikliğinin yeniden çalıştırılması gerektiğini varsaymak yerine olay yeniden oynatımını veya makbuz bildirimini yeniden deneyin.

## Model Çalışma Zamanını Değiştirin

Genel kullanıma açık `AgentRuntimeAdapter` arayüzü `@galacean/artis-app-server/runtime` üzerinden içe aktarılır; tanımı `packages/app-server/src/runtimes/types.ts` içindedir:

| Arayüz | Amaç |
| --- | --- |
| `descriptor` / `detect()` | Kimlik, yetenekler, kullanılabilirlik ve model seçenekleri |
| `start(input, sink, context)` | Mesaj, bağlam ve sınırlı çalıştırma bilgilerini kullanarak başlatma |
| `sink.emit/fail/end` | Olayları, hataları ve terminal durumları kalıcı hale getirin; etkileşim beklerken askıya alınmış durumunu kullanın |
| Bağlam/sonuç yöntemlerini işleyin | Tuval bağlamını ve komut, render veya dışa aktarma makbuzlarını alın |
| `cancel(handle, reason)` | İstekleri veya süreçleri durdurun; iptal, başarısızlık ve askıya almayı ayırt edin |

OpenAI uyumlu ve Codex CLI uygulamalarını referans olarak kullanın. Yeni bir bağdaştırıcı, metin tamamlama isteğinin ötesinde yetenekler, bütçeler, zaman aşımları, iptal, araçlar ve sonuç geri bildirimi gerektirir. Model giriş modaliteleri ayrıca eklerin gerçekten görsel giriş olarak iletilip iletilmeyeceğini belirler.

## Yaratıcı Senaryoları ve Becerileri Genişletin

Görsel senaryosunu ortak yaratıcı servis sağlar; diğer senaryoları eklentiler kaydeder. Eklentiler alanları doğrular, yanıtları yorumlar ve devam zamanını belirler. Ana uygulama yetkilendirmeyi, sürüm kontrollerini, duraklatmayı ve sürdürmeyi yönetir. `CreativeScenarioId` genişletilebilir bir dizedir; mevcut yerleşik senaryolar `image` ve `ui-design` içerir. UI Design iş protokolü `packages/plugins/src/ui-design/protocol.ts` içindedir.

Genel Skill’ler `skills/` altında bulunur; resmî iş Skill’leri `packages/plugins` ile dağıtılır. Ana uygulama her çalıştırmada geçerli araçları ve talimatları sağlar. Kullanıcının yüklediği Skill’ler yalnızca metin içerir. Tarayıcı, eklenti bildirimlerine göre modları ve görüntüleyicileri gösterir. [Eklentiler](../studio-plugins/) bölümüne bakın.

Özel tuval yetenekleri için, yaratıcı bir senaryo eklemeden veya tüm uygulama protokolünü benimsemeden [Artis uzantılarını](../developer-extensions/) ve [Canvas Bridge](../canvas-agent/) kullanın.

## Medya ve UI Eserlerini Entegre Edin

Medya sağlayıcıları çıktı türlerini ve model yeteneklerini bildirir ve istekleri, saklanan sonuçları ve erişilebilir URL'leri işler. Yalnızca görüntü desteği, referans, maske veya genişletme desteği anlamına gelmez. Desteklenmeyen istekleri sınırda reddedin. Sağlayıcı kabulü ve faturalandırma her zaman iptal ile geri alınamaz; belirsiz otomatik yeniden gönderimden kaçının.

UI iş akışları prototipleri, görselleri, tasarım sistemlerini ve eser geçmişini yönetir. Önizlemeleri, açık eklemeyi, sürüm seçimini, bağlama durumunu ve dışa aktarmayı koruyun. Seçilen sistemleri bir revizyon/karma değerine bağlayın: en son sistemi adıyla aramak, onaylanmış bir görevi değiştirebilir.

Varlık hizmetini gerektiği gibi depolamanızla değiştirin; yükleme, erişim kontrolü, CORS, izin verilen alan adları ve dışa aktarma kaynaklarını uyarlayın. Bir daemon dosya sistemi yolu, ön uç indirme URL'si değildir.

## Kalıcılık, İş Birliği ve Kurtarma

Tuval Yjs durumu şu anda SQLite'ta yaşar; sürüm meta verileri ve koşullu commit makbuzları ilgili işlemlerde işlenir. Mesajlar, çalıştırma olayları ve oluşturulan varlıkların kendi depolamaları vardır. Yalnızca öğe JSON'unu taşımak projeleri, etkileşimleri veya görev anlamlarını korumaz.

Başka bir veritabanı veya iş birliği hizmetiyle paylaşılan revizyonları, yinelenen işlemeyi, işlem kökenini, kurtarma sorgularını ve dayanıklı makbuzları tanımlayın. Seçimleri ve görünüm alanlarını bağımsız tutun ve eski önerilerin daha yeni düzenlemeleri değiştirmesini önleyin.

SSE, olay sıra numaralarından devam eder; bekleyen sorular kalıcı durumdan yeniden yüklenir. Bir UI taslağını sürdürmek, medyayı yeniden oluşturmak ve bir yürütme makbuzunu yeniden göndermek ayrı kurtarma eylemleridir ve farklı sunum gerektirir.

## Dağıtım ve Entegrasyon Kontrolleri

Daemon, Host/Origin, proje yolu ve kısa ömürlü araç belirteci kontrolleriyle yerel bir geri döngü çalışma alanını hedefler. İnternet dağıtımı ayrıca kimlik, proje yetkilendirmesi, kiracı izolasyonu, paylaşılan varlıklar, gizli yönetimi, görev hizmetleri ve ağ politikası gerektirir. Dinleme adresini değiştirmek, onu üretim çok kiracılı bir hizmet yapmaz.

Sıradan sohbetin tuvali değiştirmediğini; gerekli onayın yürütmeden önce geldiğini; bildirim hatalarının uygulanmış eylemleri tekrarlamadığını; eski önerilerin daha yeni düzenlemeleri koruduğunu; yenilemenin kalıcı durumu yeniden yüklediğini; ve üretim, bağlama ve dışa aktarmanın farklı başarı durumlarına sahip olduğunu doğrulayın.

[Ürün eğitimine](../studio-quickstart/), [mimariye](../developer-ai-native-architecture/) ve [geliştirici sorun gidermeye](../developer-troubleshooting/) bakın.
