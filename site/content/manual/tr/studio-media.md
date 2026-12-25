# Medya Üretimi ve Yeniden Kullanımı

Agent Studio, görseller, video ve ses için bağımsız olarak yapılandırılmış medya sağlayıcıları ve modelleri kullanır. Kullanılabilir eylemler hizmete ve modele bağlıdır; sohbet ve medya modelleri birbirinin yerini almaz.

## Görevi Genel Ajana Tanımlama

Ayarlar → Eklentiler bölümünde Media Generation’ı etkinleştirin, ardından medya sağlayıcısını ve modeli yapılandırın. Normal sohbette kullanım amacını, stili, boyutları, referans görselleri veya süreyi belirtin. Eklentiyi kapatmak bağımsız üretim ve yeniden üretim girişlerini gizler; kayıtlı kaynaklar açılabilir. UI Design hâlâ görsel modellerini çağırabilir ve ücret oluşturabilir.

Görseller için yönü tartışın ve oluşturmadan önce [danışma ve onay](../studio-creative/) kullanın. Mevcut yapılandırılmış danışma görselleri ve UI'ı kapsar; video/ses mutlaka aynı onay kartı iş akışını sunmaz.

Bir eylem kullanılamıyorsa veya reddediliyorsa medya ayarlarında sağlayıcıyı, çıktı türünü ve modeli kontrol edin. Referans görsel, maske ve genişletme desteği değişir; yalnızca görsel üretimi her düzenleme yeteneğini kapsamaz.

## Önizleme ve Yeniden Oluşturma

Tamamlanan varlık kartları türü, adı, boyutu ve sonucu gösterir. Yeniden kullanmadan önce içeriği inceleyin veya oynatın. Video ve sesin oynatma kontrolleri vardır. Sağlayıcı bilgisinin eksik olması sıfır kullanım veya başarılı yürütme anlamına gelmez.

Yeniden oluşturma yeni bir görev oluşturur ve daha fazla hizmet kotası tüketebilir. Tuvalde zaten kullanılan varlıkların yerini almaz. Desteklenen bir kaynak değiştirme eylemi kullanın veya yeni varlığı ekleyip kompozisyonu ayarlayın.

![Üretilen görsel sonuç kartı ve sonraki işlemler](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/sXeGS528tVMAAAAAQZAAAAgADuimAQFr/original)

> Üretilen görsel sonuç kartı ve sonraki işlemler

## Tuvale Varlık Ekleme

Görsel/video sonuçlarını tuvale sürükleyin veya ekleme kontrollerinden desteklenen yerel dosyaları içe aktarın. Bırakma konumu yeni öğeyi yerleştirir; birden fazla dosya yakınlara kaydırılır. Ortaya çıkan seçimi ve içeriği inceleyin.

Ses, proje varlığı olarak oynatılabilir ve görüntülenebilir ancak görseller/video gibi bırakılamaz. Bir öğe eklemeyi kaynağını değiştirmekten ayırın. Bir sohbet eki bağlamdır, otomatik tuval eklemesi değildir.

## Kırpma ve Genişletme

Bir görsel seçin, Crop'u açın, bölgeyi ayarlayın ve uygulayın. Kırpma, başka bir görsel oluşturmak yerine görüntülenen tuval bölgesini değiştirir.

Genişletme uyumlu bir görsel modeli gerektirir. Görseli seçin, hedef bölgeyi ayarlayın ve **Expansion margin** seçmeden önce boyutu ve modeli kontrol edin. İlerlemesini izleyin ve içe aktarılan görseli inceleyin. Durdurduktan sonra görev ve görsel durumunu inceleyin. **Retry Import**, mevcut bir oluşturulmuş sonucun eklenmesini geri yükler.

![Görsel kırpma ızgarası, boyutları ve kırpma işlemi](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/FGBPRZqp0_8AAAAAQOAAAAgADuimAQFr/original)

> Görsel kırpma ızgarası, boyutları ve kırpma işlemi

Kırpma düzenleyicisi genişlik, yükseklik, en-boy oranı ve görünür bir dikdörtgen sunar. **Crop** düğmesine basmadan önce korunan alanı gözden geçirin.

![Üretim sürerken görsel genişletme sınırları](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/XdjmTYuUpqsAAAAAQPAAAAgADuimAQFr/original)

> Üretim sürerken görsel genişletme sınırları

İlerleme durumu **Stop** ve bir ilerleme çubuğu gösterir. Üretim tamamlandıktan sonra içe aktarılan görseli kontrol edin.

Üretim harici bir iştir. Tuval geri alma, desteklenen düzenleme geçmişini etkiler ve kabul edilen istekleri veya faturalandırmayı geri almaz. Döndürülen boyutlar, en-boy oranı ve biçim gerçek çıktıyı belirler.

## Animasyon ve Sohbet Ekleri

Tuval görselleri GIF oynatabilir, ancak statik ekran görüntüleri ve görsel dışa aktarımları animasyonu korumaz. Video-GIF dışa aktarımı ayrı bir özelliktir.

Her mesaja en fazla 8 dosya ekleyebilirsiniz. Görsel referansları için ajanın dosya biçimini ve görsel girdiyi desteklediğini doğrulayın. Animasyonları tartışırken durağan anahtar kareler sunabilirsiniz. [Sohbet ekleri](../studio-chat/) bölümüne bakın.

## Bir Sonuç Kullanılamadığında

Aşamaya göre kontrol edin: üretimden önce hizmet/model; görev başarısızlığından sonra hata ve kabul durumu; başarısız bırakmalar için varlık türü, erişilebilirlik ve tuval kilitleri; ve içe aktarmayı yeniden denemeden önce üretimin zaten başarılı olup olmadığı. Yapılandırma veya görev durumu belirsizken yinelenen ücretli isteklerden kaçının. [SSS](../faq/) ve [teslimat](../studio-delivery/) bölümlerine bakın.

[Eklentiler, slaytlar ve Skills](../studio-plugins/)
