# Çok pencereli tuval iş birliği

Aynı hizmette aynı projeyi açan pencereler tuval içeriğini paylaşır. Bir pencerede bütün görünümü gösterirken diğerinde başlığı yakınlaştırıp düzenleyebilirsiniz. Metin değişiklikleri iki pencereye de eşitlenir; yakınlaştırma, kaydırma ve seçimler bağımsızdır.

![Aynı projenin bağımsız yakınlaştırmalı iki penceresi](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/mivyTKkMSB4AAAAAQWAAAAgADuimAQFr/original)

> Aynı projenin bağımsız yakınlaştırmalı iki penceresi

Çevrimiçi sayısı projeye bağlı tuval pencerelerini gösterir. Aynı kişi iki pencere açarsa iki bağlantı sayılır.

## Düzenlemeler ve Geri Alma

Pencerelerdeki düzenlemeler otomatik eşitlenir. Farklı özelliklerdeki değişiklikler birleştirilebilir; aynı özellik eşzamanlı değiştirildiğinde eşitlenen görünümü esas alın ve son sonucu kontrol edin.

Geri alma ve yineleme, geçerli pencerede başlatılan değişiklikleri izler. Başka bir pencerenin düzenlemelerini doğrudan geri almazlar. Geri alma işleminden kaynaklanan değişiklikler de diğer pencerelere eşitlenir. Üretim görevleri canvas geçmişinden ayrıdır ve bir pencereyi yeniden açmak önceki geri alma yığınını geri yüklemez.

## Agent Önerileri ve Eşzamanlı Düzenlemeler

Bir canvas görevi göndermeden önce çalışma alanı, bekleyen düzenlemelerin eşitlenmesini bekler ve kaydedilmiş proje canvas'ını bağlam olarak sağlar. Öneri işlemeleri ayrıca daha yeni düzenlemeleri korumak için paylaşılan canvas sürümünü ve içeriğini kontrol eder.

Geçerli pencere bir öneriyi uygularken düzenlemeyi geçici olarak kilitler; başka bir pencere paylaşılan canvas'ı yine de değiştirebilir. Gönderimden önce durum değişirse çalışma alanı geçerli canvas'ı yeniden eşitler. Sonucu inceleyin ve agent'tan önerisini en güncel durumdan yeniden oluşturmasını isteyin. Bkz. [Canvas Değişiklikleri ve Onay](../agent-safety/).

## Bağlantı Kesintileri

Başlık çubuğu işbirliğinin yeniden bağlanmakta olduğunu gösterdiğinde yerel düzenlemeler hâlâ eşitlenmeyi bekliyor olabilir. Pencereyi açık tutun, yerel hizmeti ve ağı kontrol edin ve bağlantının yeniden kurulmasını bekleyin. Bekleyen düzenlemeler yeniden eşitleme sırasında gönderilir; pencereyi kapatmadan önce kaydetme durumunu doğrulayın.

Eşitleme başarısız olursa durum göstergesindeki hatayı inceleyin ve mevcut yeniden deneme denetimini kullanın. Yerel olarak görünen bir kompozisyon, kalıcı hale getirildiğinin kanıtı değildir. Bir sayfayı yenilemek, eşitlenmemiş düzenlemeleri kaybettirebilir.

Sırada [Kaydetme, Kurtarma ve Dışa Aktarma](../studio-delivery/) ile [Görünüm Alanı, Geçmiş ve Kısayollar](../canvas-viewport/) bölümlerini okuyun.
