# Agent Konuşmaları ve Bağlam

Bir proje çalışma alanında, yaratıcı hedefinizi bir konuşmada tanımlayın. Agent, yanıt vermek veya tuval işlemleri önermek için ürün tarafından sağlanan proje ve tuval bağlamını kullanabilir.

## Görev Gönderme

Ne istediğinizi besteci alanında tanımlayın ve gönderin. Çalışırken mesajları ve görev durumunu inceleyin; geçerli çalıştırmayı sonlandırmak için durdurma işlemini kullanın. Sıradan sorular tuvali otomatik olarak değiştirmez.

[Eklentiler](../studio-plugins/) ana sayfaya ve proje sohbetine modlar ekleyebilir. Mod değiştirip geri döndüğünüzde henüz göndermediğiniz seçimler korunur. Gönderimden sonra kullanılan modun varsayılanları geri gelir.

Agent Studio'da göndermek için Enter'a, satır sonu eklemek için Shift+Enter'a basın. Çalışma sırasında giriş alanı devre dışı kalır ve gönderme düğmesi durdurma düğmesine dönüşür. Görev bitince yanıtı ve görev etkinliğini inceleyin, tuvali ve çalışma durumunu kontrol edin; sohbetteki “tamamlandı” ifadesi sonucu kaydetmenin yerini tutmaz.

Bir yanıt tıklanabilir önerilen eylemler içeriyorsa, birini seçmek onu takip görevi olarak gönderir. Yapılandırılmış bir soru kartı içeriyorsa, göndermeden önce gerekli alanlarını doldurun. Çalışma zamanını veya sağlayıcıyı değiştirmeden önce geçerli çalıştırmanın tamamlanmasını bekleyin; böylece sonraki görev amaçlanan ortama gider.

## Ekler ve Tuval Öğesi Referansları

Bağlam olarak dosya eklemek veya ilgili tuval öğelerine başvurmak için mevcut denetimleri kullanın. Öğe referansları, agent'ın bir nesneye odaklanmasına yardımcı olur. Göndermeden önce eklerin ve referansların göreve uygun olduğunu doğrulayın.

Ataş düğmesiyle genel dosyalar seçebilir, dosyaları sürükleyebilir veya görselleri yapıştırabilirsiniz. Her mesajda en fazla 8 ek bulunabilir; her biri en fazla 100 MiB olabilir. Eklenen dosya adı veya görsel küçük resmi gösterilir ve göndermeden önce kaldırılabilir. Sohbet ekleri otomatik olarak tuval kartı oluşturmaz. Tuvaldeki dosya kartı “Sohbete ekle” ile mesaja eklenir; sohbet değiştirildiğinde referanslar temizlenir.

PDF ve tablo gibi dosyaları okumak için dosya okumayı destekleyen bir Agent seçin. Dosya okumayı desteklemeyen bir Agent yalnızca desteklenen görselleri ve toplamda en fazla 64 KiB metni alabilir. Okunamadığı bildirilirse Agent'ı değiştirebilir veya ilgili metni yapıştırabilirsiniz; özgün dosya projede kalır. Tuvalin bir dosyayı önizleyebilmesi, seçili Agent'ın onu okuyabildiği anlamına gelmez.

## Konuşma Dili

Yeni görevler, açıklamalar, özetler ve etkileşimli sorular için varsayılan olarak **Ayarlar → Genel** bölümündeki görüntüleme dilini kullanır. Başka bir konuşma dili talep edebilir ve çizim için ayrı bir dil belirtebilirsiniz. Arayüzü değiştirmek mevcut mesajları veya kaydedilmiş çıktıyı çevirmez; değiştirdikten sonra etkileşimli bir form göndermek geçerli görüntüleme diliyle devam eder.

## Konuşma Geçmişi ve Kesintiler

Bir proje birden fazla konuşma içerebilir. Mevcut bir konuşmaya geçmek veya devam etmek için geçmiş denetimini kullanın. Bağlantı kesilirse, yeniden bağlanma istemini izleyin ve bir görevi yeniden göndermeden önce son mesajları ve çalıştırma durumunu kontrol edin.

Agent Studio, Agent bir komut sonucunu beklerken veya öneri doğrulanırken ya da uygulanırken proje ve sohbet değiştirmeyi engeller. Çalışmayı durdurduktan sonra devam etmeden veya yeniden göndermeden önce bazı işlemlerin tamamlanıp tamamlanmadığını kontrol edin.

Agent bir tuval önerisi döndürürse, [Önerileri İnceleme ve Uygulama](../agent-proposals/) ile devam edin. Yapılandırılmış sorular veya etkileşim kartları için istenen bilgileri arayüzde sağlayın.

## Tartışmadan Yürütmeye Geçiş

Genel Agent danışma, tuval değişikliği ve medya talepleri için uygundur. “UI tasarımı” çıktı, cihaz ve yönerge tercihleri sunar; seçildikten sonra da selamlaşabilir ve tartışabilirsiniz. Tasarım süreci yalnızca açıkça sayfa oluşturma veya değiştirme istendiğinde başlar. Gerçek bir taslak oluşunca tuval önizlemesi gösterilir; sürdürülebilir tasarım ilerlemesi varsa kurtarma seçeneği sunulur. Önce tartışmak için “Yalnızca öneri sun, henüz üretme veya değiştirme” diyebilirsiniz. Soru kartları için [yaratıcı danışma ve onay](../studio-creative/), tuval önerileri için [önerileri inceleme ve uygulama](../agent-proposals/) bölümünü izleyin.

Onay gereksinimi olmayan geçerli öneriler otomatik olarak yürütülür; bu nedenle her değişiklik için Uygula görünmez. Oluşturulan çıktılar tuvalde mutlaka bağlanmış olmayabilir.

Dosya oluşturmayı destekleyen Agent, web sayfası gibi çalışmalar üretebilir; kontroller başarılı olunca bunlar tek tek “Ekle”ye basılmadan tuvale eşitlenir. Düzenlemeye devam ederken “Özgün çalışmayı güncelle, tuval yerleşimini koru” diye belirtin. Bkz. [etkinlik sayfası örneği](../studio-file-works/).

![Görsel seçenekleri, özel yanıtlar ve onay denetimli soru kartı](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Görsel seçenekleri, özel yanıtlar ve onay denetimli soru kartı

![Kırmızıyla vurgulanan tuval referansı ve kaldırma denetimi](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TefzQpmeLEwAAAAAQFAAAAgADuimAQFr/original)

> Kırmızıyla vurgulanan tuval referansı ve kaldırma denetimi

Görsel göndermeden önce küçük resmi kontrol edin ve seçili Agent'ın görsel anlayabildiğinden emin olun.

## Kullanımı İnceleme

Asistan alt bilgileri, bildirildiğinde kullanımı gösterir; mevcut olduğunda model giriş/çıkış ve medya ayrıntılarıyla birlikte. Kısmi veya Bilinmiyor, bazı sağlayıcıların tam veri bildirmediği anlamına gelir; sıfır tüketim veya faturalama tutarı anlamına gelmez. Yeniden oluşturma yeni bir görev başlatır ve durdurmak bir sağlayıcının görevi kabul etmediğini garanti etmez.
