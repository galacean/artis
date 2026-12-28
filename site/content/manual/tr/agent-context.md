# Canvas Bağlamı ve Konuşma

Ajan, yanıt veya öneri üretmek için ana bilgisayar tarafından sağlanan proje, konuşma ve canvas bağlamını kullanır. Hedefinizi açıkça belirtin ve göreve odaklanmak için ilgili dosyaları veya canvas öğesi referanslarını ekleyin.

## Hedefinizi Tanımlayın

Neyi değiştirmek istediğinizi, beklediğiniz sonucu ve nelerin değişmeden kalması gerektiğini açıklayın. Daha büyük hedefleri inceleyebileceğiniz daha küçük adımlara bölün.

Dört noktayı belirterek bir isteği incelemeyi kolaylaştırın:

1. **Hedef**: neyi başarmak istediğiniz.
2. **Hedef öğe**: değiştirilecek canvas öğesi veya alanı.
3. **Kısıtlamalar**: hangi metin, görsel, konum veya stilin olduğu gibi kalması gerektiği.
4. **Beklenen sonuç**: görmek istediğiniz düzen, stil veya varlık değişikliği.

```text
目标：
对象：
约束：
期望结果：
```

Örneğin: "Başlığı ana görselin üzerine taşıyın ve boyutunu artırın. Görseli ve arka planı değiştirmeden bırakın." Bu, "daha iyi görünmesini sağlayın" ifadesinden daha kolay değerlendirilir.

## Bağlam Sağlayın

Agent Studio görsel eklerini ve mevcut canvas öğelerine yapılan referansları destekler. Entegre ana bilgisayarlar, entegrasyonları için yapılandırılmış bağlam girdilerini sunar. Yalnızca ilgili materyalleri ekleyin; bir öğe referansı bir nesneyi tanımlar ancak ek işlem izinleri vermez.

Agent Studio'da bir canvas öğesi seçin ve referansı besteleyicinin yanına yerleştirmek için sohbete ekleme eylemini kullanın. Desteklenen görsel dosyalarını eklemek için ekleme denetimini, sürükle-bırak veya yapıştırma yöntemini de kullanabilirsiniz. Göndermeden önce ilgisiz referansları veya ekleri kaldırın.

Bir öğe referansı neyi tartıştığınızı tanımlar; onu değiştirme izni vermez. Ekler, mevcut canvas dışındaki materyalleri sağlar. Yalnızca ilgili dosyaları ekleyin ve göndermeden önce referans çiplerini inceleyin.

İşaretli alandaki nesneler taşınır veya yer değiştirirse göndermeden önce seçimi kontrol edin. Önizleme mesajla saklanır ve proje dosyalarına eklenmez.

## Tuvalde değişiklik yapılacak yerleri işaretleyin

Solda **Not ekle** seçeneğini belirleyin. Nokta koymak için tıklayın veya dikdörtgen çizmek için sürükleyin. Değişikliği yazıp Enter ile sohbete ekleyin. Örneğin başlığa “Göl kenarında bisiklet turu”, düğmeye “Arka plan turuncu olsun” notunu ekleyin. Mesaj alanına “Tarihi ve yeri koru” yazıp ikisini birlikte gönderin.

Düzenlemek veya taşımak için numarayı ya da mesaj alanının üzerindeki notu seçin. Notları buradan silebilirsiniz. Araç değiştirdiyseniz **Nota devam et** ile devam edin. Esc düzenlemeyi iptal eder, ikinci kez bastığınızda araç kapanır. Taslaklar geçerli sekmedeki ilgili sohbette kalır ve gönderim başarısız olsa da korunur. Onay gelmeden sayfayı yenilerseniz Artis yeniden denerken önceki görevi kontrol ederek yinelenmesini önler. Normal dosya eklerini tekrar seçin. Mesaj başına en fazla 12 not eklenebilir. Numaralı görsel bir ek sayılır. Tuval dışa aktarılırken işaretler dahil edilmez.

Artis, işaretleme anında sayfanın görünen kısmını yakalar. Başlığı işaretledikten sonra düğmeye kaydırırsanız iki görünüm aynı numaralı görselde ayrı ayrı gösterilir. Denetimin adını veya özgün metni de yazın. Sayfa yenilenince görünüm değişirse önceki konuma dönün veya notu taşıyın. Yalnızca konum şeması gösterilebildiğinde Artis bilgi verir. Görsel ve notlar sohbet geçmişinde kalır.

Yayımlanmış bir UI Design sayfasında başlık veya düğmeyi seçerek metin rengini, boyutunu, kalınlığını ve hizalamasını deneyin. Karşılaştırmak için **Orijinali göster** düğmesini basılı tutun. Notu sohbete eklediğinizde sayfa eski haline döner ve ajan önceki ve önerilen değerleri alır. Slayt gezintisindeki **Not ekle** düğmesi sayfa numarasını ve dosya yolunu da ekler.

## Konuşma Bir Canvas Değişikliği Değildir

Bir ajan soruları yanıtlayabilir, bir yaklaşımı tartışabilir veya işlemler önerebilir. Sıradan bir yanıt canvas'ı değiştirmez. Doğrulanmış öneriler, ana bilgisayar ilkesine göre otomatik olarak yürütülür veya onay bekler. Agent Studio, onay gerektirmeyen geçerli önerileri otomatik olarak yürütür.

![Seçili kayıt prototipi ve Sohbete ekle denetimi](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/HDVKQ7sNHYAAAAAAQTAAAAgADuimAQFr/original)

> Seçili kayıt prototipi ve Sohbete ekle denetimi

![Kırmızıyla vurgulanan tuval referansı ve kaldırma denetimi](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TefzQpmeLEwAAAAAQFAAAAgADuimAQFr/original)

> Kırmızıyla vurgulanan tuval referansı ve kaldırma denetimi

Bu İngilizce örnekte kayıt prototipi seçilidir. Aynı işlem seçilen metin veya görsel öğesine de referans verebilir.

Gönderdikten sonra çalıştırma durumunu izleyin. Etkin bir çalıştırmayı durdurabilirsiniz. Bir ileti gönderilemiyorsa yerel hizmet bağlantısını ve seçili yürütme modunun kullanılabilir olup olmadığını kontrol edin. Tamamlanan yanıtlar konuşma geçmişinde kalır. Konuşmalar arasında geçiş yapmak, mevcut canvas referanslarını temizler; böylece yanlışlıkla başka bir göreve taşınmazlar.

Göndermek için Enter'a, satır sonu eklemek için Shift+Enter'a basın. Bir çalıştırma etkinken besteleyici devre dışıdır ve gönderme denetimi **Durdur** olur. Durdurduktan sonra yinelenen çalışmayı önlemek için yeniden göndermeden önce son yanıtı ve canvas'ı inceleyin.

Ana bilgisayar entegrasyonu, ajanın hangi bağlamı ve araçları kullanabileceğini tanımlar. Agent Studio girdileri burada açıklanmıştır; entegre ana bilgisayarlar kendi arayüzlerinde gösterilen girdileri izler. Ardından, öneri iş akışı için [Önerileri İnceleyin ve Uygulayın](../agent-proposals/) bölümüne bakın.
