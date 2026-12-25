# Yaratıcı Danışma ve Onay

Tam bir istem sağlamadan önce amaç ve yönü tartışabilirsiniz. Agent Studio, gereksinim toplamayı üretimden ayırır. Mevcut yapılandırılmış yaratıcı iş akışları UI tasarımı ve görselleri kapsar.

## Hedefle Başlayın

Sorunu, hedef kitleyi, yerleşimi, referansları ve korunacak içeriği tanımlayın. Örneğin:

```text
我想为创作工作坊做一张活动海报。
请先建议两种视觉方向，确认用途、比例和文案后再生成。
我已经确定活动名称，不要改写；其他细节可以给建议。
```

Ajan önerilerini açıklayıp bir soru kartı gösterebilir; bilgi yeterliyse doğrudan da çalışabilir. Önce planı incelemek istiyorsanız bunu açıkça belirtin. Soru kartını göndermek üretimi devam ettirebilir; yalnızca tartışmak istiyorsanız kartın açıklamasını kontrol edin veya “Görevi iptal et”i kullanın.

## Soru Kartlarını Yanıtlayın

Kartlar metin, tek seçim, çoklu seçim veya sayısal alanlar içerebilir. Zorunlu alanları doldurun ve önerileri inceleyin. Desteklendiği yerlerde özel bir yanıt kullanın; bir öneri sizin adınıza bir yanıt seçmez.

Yanıtları göndermek için Onayla'yı veya danışmayı sonlandırmak için Görevi İptal Et'i seçin. Gönderilen kartlar geçmişte kalır ve daha yeni bir gereksinim sürümünü değiştiremez. Başka bir pencere soruyu zaten ele aldıysa, eski bir yanıtı tekrar tekrar göndermek yerine mevcut durumunu yenileyin.

![Görsel seçenekleri, özel yanıtlar ve onay denetimli soru kartı](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Görsel seçenekleri, özel yanıtlar ve onay denetimli soru kartı

Onaylamadan önce amaç, en-boy oranı ve metin dahil tüm zorunlu alanları inceleyin.

Tam olarak bir bekleyen etkileşim olduğunda ve ek veya öğe referansı bulunmadığında, oluşturucuda da yanıt verebilirsiniz. Çalışma alanı metni o danışmaya yönlendirir. Birden fazla bekleyen soru, kesin seçimler veya doğrulama hataları için kartı kullanın.

## Üretimden Önce Planı Onaylayın

Yanıtları veya açık bir üretim talebini göndermeden önce çıktı türünü, miktarı, boyutları veya en-boy oranını, içeriği, stili ve referansları inceleyin. Mevcut etkileşimler yanıtları soru kartları aracılığıyla toplar ve gönderir; zorunlu ayrı bir nihai onay kartı yoktur. UI tasarımı için ayrıca prototip ile görsel, cihaz, tasarım sistemi ve görsel politikasını inceleyin: üretilen görseller ve yer tutucular farklı sonuçlara ve üretim çağrılarına yol açar.

Planı değiştirmek için yeni gereksinimi tanımlayın ve ajanın onay için güncellemesine izin verin. Değiştirilmiş bir planı eski bir kart aracılığıyla onaylamayın. İptal, mevcut görevi sonlandırır; mevcut çalışmayı silmez veya bir sağlayıcı tarafından zaten kabul edilmiş bir talebi geri almaz.

![Gereksinimler gönderildikten sonra görsel üretimi](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/5AHURY70OLkAAAAAQWAAAAgADuimAQFr/original)

> Gereksinimler gönderildikten sonra görsel üretimi

UI Tasarımı kısayolu, seçilen çıktıyı, cihazı ve sistemi mesajla doğrudan gönderir; ek bir tasarım onay iletişim kutusu olmadan. Canvas genişletme, Uygula eylemi aracılığıyla gönderir. Bu açık eylemlerden önce ayarları inceleyin; bir danışma anketini tekrarlamaları gerekmez.

## Üç İşlemi Ayırt Edin

| İşlem | Neyi onaylar | Sonrasında neyi kontrol etmeli |
| --- | --- | --- |
| Yaratıcı gereksinimler | Üretilecek çıktı ve kapsam | Üretim durumu ve çıktılar |
| Canvas önerisi | Mevcut öğelerdeki belirli değişiklikler | Yürütme durumu ve canvas değişiklikleri |
| Bir çıktı ekleme veya değiştirme | Canvas'ta kullanılacak sonuç veya sürüm | Bağlama durumu ve sürüm |

Gereksinimleri onaylamak bir canvas önerisini uygulamaz veya bir çıktı eklemez. Ek onay gereksinimi olmadan doğrulanmış canvas işlemleri otomatik olarak yürütülebilir. Bkz. [Önerileri İnceleme ve Uygulama](../agent-proposals/).

## Bir Kesintiden Sonra Devam Edin

Orijinal projeyi ve konuşmayı yeniden açın, ardından bekleyen soruları ve görev durumunu inceleyin. Gönderilen yanıtlar geçmiş olarak kalır; devam etmek için en son bekleyen kartı kullanın. Yeniden bağlanma, eski bir onayı yeni bir plan için yetkilendirmeye dönüştürmez.

Bir gönderme hatasından sonra, yeniden denemeden önce durumu kontrol edin. Bir talep kabul edilmiş olabilirken sonucu hâlâ eşitleniyor olabilir. Hemen başka bir ücretli üretim oluşturmayın. Yeniden Oluştur yeni bir görsel görevi oluşturur; tamamlanmamış bir UI taslağı için Devam Et ayrı bir kurtarma yoludur. Bkz. [Kaydetme, Kurtarma ve Dışa Aktarma](../studio-delivery/).

## Üretimden Sonra Yinelemeye Devam Edin

Sonucu inceleyin, ardından canvas'a ekleyin, varlıklarını yeniden kullanın veya odaklanmış bir revizyon talep edin. Bir prototip için korunacak sürümü ve bölgeleri belirleyin. Bir görsel için yeni üretimi, kaynak değiştirmeyi ve canvas düzeni değişikliklerini ayırt edin. Net hedefler ve kısıtlamalar sonuçların incelenmesini kolaylaştırır.

[Eğitim](../studio-quickstart/), [UI tasarımı](../studio-ui-design/) veya [medya oluşturma](../studio-media/) ile devam edin.
