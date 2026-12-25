# Yapay Zeka Odaklı Yaratıcı Altyapı Mimarisi

Artis + Agent, doğal dil ile oluşturmayı ve doğrudan düzenlemeyi aynı çalışmaya bağlar. Bir ajan tuval bağlamını okur, kontrollü işlemler önerir veya üretim iş akışlarını başlatır; yaratıcı ise sonucu inceler ve düzenler. Güncellenen durum, bir sonraki yineleme için bağlam haline gelir. Bu mekanizmalar; gereksinimler, üretim, düzenleme ve teslimat genelinde yapay zeka odaklı yaratıcı ürünler için altyapı sağlar.

Katmanlar birleştirilebilir. Genel Artis ve Agent SDK paketleri bağımsız olarak entegre edilebilir; `apps` içindeki Studio, bunlar üzerine inşa edilmiş eksiksiz bir ürünü gösterir.

## Katmanlar ve Sorumluluklar

![Ana uygulama, ajan servisi, Canvas Bridge ve Artis görevleri ve bağlantıları](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/0XHiQbuNSAoAAAAAQEAAAAgADuimAQFr/original)

> Ana uygulama, ajan servisi, Canvas Bridge ve Artis görevleri ve bağlantıları

Ana ürün; yaratıcıyı, ajan hizmetini ve Canvas Bridge'i birbirine bağlar ve proje durumunun sahibidir. Bridge, sınırlandırılmış tuval yeteneklerini sunar; ajan iş akışları gerektiğinde model ve medya sağlayıcılarını çağırır.

| Katman | Yetenekler | Sınır |
| --- | --- | --- |
| Galacean Effects | Gerçek zamanlı işleme, sahneler ve kaynak çalışma zamanı | İş yetkilendirmesinin veya proje yönetiminin sahibi değildir |
| `@galacean/artis` | Öğeler, etkileşimler, komutlar, seçim, geçmiş ve ekran görüntüleri | Ajanlardan bağımsızdır; model kimlik bilgilerini veya ajan politikasını saklamaz |
| `@galacean/artis-agent-sdk` | JSON-güvenli Canvas protokolü, anlık görüntüler, abonelikler, doğrulama ve yürütme | Studio REST/SSE, veritabanları ve medya API'lerini kapsamaz |
| Ana ürün ve ajan hizmeti | Model iletişimi, onay, sunum, görevler ve kalıcılık | Mevcut bir arka ucu kullanabilir; kullanıcı kararlarını ve makbuzları bağlamalıdır |
| Agent Studio | Web, yerel daemon, danışma, UI/medya, projeler ve birden çok pencere | Depo uygulama referansı; dahili protokolü genel SDK değildir |

## Çalışmayı Daha İleri Oluşturma İçin Bağlam Haline Getirin

Bir üretim isteği genellikle bir çıktı döndürür. Artis; öğeleri, hiyerarşiyi, metni, kaynakları ve seçimi korur, böylece sonraki istekler çalışmayı hedefleyebilir: "Yalnızca seçili başlığı değiştir ve arka planı koru."

Bridge; sürümlenmiş anlık görüntüler, çağrılabilir komutlar, salt okunur durum ve sınırlar sunar. Abonelikler, bağlam değişikliklerini ana ürüne bildirir; bir görev göndermeden önce güncel bir anlık görüntü okuyun. Model, tarayıcıya veya projeye keyfi erişim yerine ana ürün tarafından sağlanan sınırlandırılmış verileri alır.

Düzenleme ayrıntı düzeyi çıktıya bağlıdır. Metin ve iş öğeleri tek tek değiştirilebilir; HTML prototiplerinin kendi revizyon ve düzenleme yolları vardır. Bir bitmap eklemek, içeriğini yapılandırılmış öğelere dönüştürmez.

## Model Niyetini İncelenebilir Yürütmeye Dönüştürün

![Tuval anlık görüntüsü, öneri, doğrulama, ana uygulama kararı, yürütme ve makbuz](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Tuval anlık görüntüsü, öneri, doğrulama, ana uygulama kararı, yürütme ve makbuz

Tipik döngü şöyledir:

1. Ana ürün güncel bir anlık görüntü okur ve hedefi ajanına gönderir.
2. Ajan yapılandırılmış bir `CanvasCommandProposal` döndürür.
3. Ana ürün bunu ayrıştırır; Bridge komutları, bağımsız değişkenleri, hedefleri, kaynakları ve revizyonu doğrular.
4. Ana ürün gerekli onayı alır veya otomatik yürütme için kendi politikasını uygular.
5. Yürütme bir `CanvasCommandResult` döndürür; ana ürün bunu kaydeder ve ajana geri gönderir.
6. Güncellenen durum bir sonraki turu bilgilendirir; hatalar, eski istekler ve eksik kurtarma açık kalır.

`valid`, doğrulamanın geçtiği anlamına gelir. Yetkilendirmenin, yürütmenin veya proje kalıcılığının tamamlandığı anlamına gelmez. Bridge bir onay iletişim kutusu göstermez; ana ürün, `execute()` çağrısından önce gerekli kararları almalıdır.

Ajan izinleri, SDK/ana ürün meta verilerini kayıtlı Artis komutlarıyla kesiştirir. Yalnızca bir fabrika kaydetmek onu bir ajana açmaz ve model tarafından sağlanan `risk` veya onay alanları ana ürün politikasını zayıflatamaz. Bkz. [Canvas Bridge](../canvas-agent/).

## Gereksinimleri Üretimden Ayırın

Studio, gereksinimleri ve bunların kaynağını CreativeBrief içinde kaydeder; toplama ve onay için etkileşim kartlarını kullanır. Mevcut yapılandırılmış senaryolar UI tasarımını ve görselleri kapsar. Genel alanlar veya medya türleri, her ortam için eşdeğer danışma bağdaştırıcıları anlamına gelmez.

Bir soru sorulduktan sonra, kullanıcının kalıcı yanıtı gelene kadar çalıştırma `suspended` durumuna geçer. Yanıtlar güncel brief/etkileşim sürümlerine bağlanır; brief'ler karma değerleri ve olgu kaynağını korur. Hizmet, yürütme hazırlığını türetir ve ilgili yaratıcı bağlamı sağlar. Modelin onay iddiası, kullanıcı yanıtlarının veya açık doğrudan eylemlerin yerini almaz. UI kısayolları ve tuval genişletme, açık doğrudan eylem yollarını kullanır. Mevcut etkileşim istekleri toplama kartlarıdır; gönderilen yanıtlar sabit bir topla→onayla kart dizisi yerine daha fazla toplamaya veya yürütmeye yol açabilir.

Koşullu güncellemeler ve bir devam giden kutusu, kabul edilen yanıtları sonraki çalıştırmalara bağlar. Bu mekanizmalar uygulama durumunu korur; harici sağlayıcı idempotentliğini, iadeleri veya iptali garanti etmez. Bkz. [Studio Entegrasyonu](../developer-studio-integration/).

## Her Sürüm Neyi Korur

| Tanımlayıcı | Kapsam | Ana ürün eylemi |
| --- | --- | --- |
| `canvasRevision` / `baseCanvasRevision` | Bridge anlık görüntüsü ve önerisi | Eskidiğinde güncel bağlamdan yeni bir öneri oluşturun |
| Studio `canvasVersion` / içerik karma değeri | Paylaşılan proje tuvali işlemesi | Paylaşılan durumu kontrol edin ve koşullu yazma çakışmalarını ele alın |
| Etkileşim/brief sürümü ve karma değeri | Sorular, gereksinimler ve yetkilendirme | Yeni planlar için eski onayları reddedin ve yanıtları tekilleştirin |
| Yapıt revizyonu | Oluşturulan UI geçmişi | Önizlenen ve bağlanan sürümleri ayırt edin |

Öneri makbuzu önbelleğe alma sınırlıdır ve bir Bridge örneğine özeldir. Kalıcı yürütme kayıtlarının ve sayfalar, süreçler ve yeniden başlatmalar arasında tekilleştirmenin sahibi ana üründür; SDK kalıcı tam-bir-kez yürütmeyi garanti etmez.

## Doğrudan Düzenlemeyi ve İşbirliğini Birleştirin

Studio, proje düzenlemelerini Yjs ile eşitlerken yerel görünüm alanlarını, seçimleri ve pencereye özgü geri almayı korur. Ajan önerileri yine de revizyon ve içerik kontrolleri gerektirir: birleştirilebilir düzenleme, önerinin temel çizgisini ortadan kaldırmaz.

Desteklenen eşzamanlı komutlar 2–4 adımlı geri alınabilir atomik bir plan oluşturabilir. Bu, modeller, medya sağlayıcıları ve veritabanları genelinde küresel bir işlem değildir. Bir hatadan sonra, hiçbir etkinin oluşmadığını varsaymak yerine makbuzun anlık görüntüsünü, kalıcı değişikliklerini ve kurtarma durumunu inceleyin.

Studio şu anda aynı yerel hizmete bağlı birden çok pencereyi gösterir. İnternete açık çok kullanıcılı bir ürün hâlâ kimlik, yetkilendirme, kiracı yalıtımı, varlık depolama ve dağıtım tasarımı gerektirir.

## Birleştirin ve Genişletin

| Ürün hedefi | Entegrasyon | Genişletme noktaları |
| --- | --- | --- |
| Düzenlenebilir bir tuval ekleyin | Artis ve ana ürün araç UI'si | Öğe düzenleyici, sahneler, kaynaklar ve dışa aktarma |
| Mevcut bir ajanı bağlayın | Genel protokol, Bridge, taşıma ve onay UI'si | Komut meta verileri, sınırlandırılmış bağlam ve ana ürün iş akışları |
| Bir yaratıcı çalışma alanı oluşturun | Referans Web/daemon, projeler ve alan hizmetleri | Çalışma zamanı, sağlayıcı, danışma, yapıtlar ve kalıcılık |

Bu mekanizmalar; üretimi, düzenlemeyi, kararları ve durumu bağımsız olarak benimsenebilen bileşenler aracılığıyla birbirine bağlar. Modeller, arayüzler ve iş akışları gelişebilirken yürütme açık hedefleri, politikayı ve makbuzları korur. [Geliştirici genel bakışı](../developer-overview/) ve [ajan entegrasyon eğitimi](../developer-agent-integration/) ile başlayın.
