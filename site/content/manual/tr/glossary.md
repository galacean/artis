# Sözlük

- **Artis**: Tarayıcı tabanlı bir canvas düzenleme çalışma zamanı.
- **SceneArtis**: Veri kaynağı olarak Galacean Effects sahnelerini kullanan ve sahne ile görüntü alanı iş akışlarını destekleyebilen bir Artis modu.
- **Galacean Effects**: Artis'e gerçek zamanlı işleme ve sahne çalışma zamanı yetenekleri sağlayan temel çerçeve.
- **Ana ürün**: Artis'i entegre eden ve kendi arayüzünü, özellik kapsamını ve veri kalıcılığı davranışını sağlayan yaratıcı uygulama.
- **Agent Studio**: Deponun `apps` dizininde bulunan, canvas, ajan konuşmaları, UI tasarımı ve medya üretimini bir araya getiren yapay zeka odaklı yaratıcı çalışma alanı.
- **Canvas Bridge**: Agent SDK'da bir ajanı Artis canvas'ına bağlayan denetimli arayüz. Kullanıcı iş akışları için [Artis ve Ajan İş Birliği](../agent-collaboration/) ve entegrasyon için [Geliştirici Belgeleri](../developer-overview/) bölümlerine bakın.
- **Öneri**: Bir ajan tarafından talep edilen canvas işlemleri kümesi. Doğrulamadan geçmesi uygulandığı anlamına gelmez; yürütme, gerektiğinde kullanıcı onayıyla birlikte ürün politikasını izler.
- **Canvas revizyonu**: Bir önerinin dayandığı canvas durumunu tanımlar. Revizyon değiştiğinde öneri geçersiz hale gelir ve en güncel durumdan yeniden oluşturulmalıdır.
- **UI eseri**: Bir UI iş akışı tarafından üretilen prototip, görsel veya tasarım sistemi. Üretme, önizleme ve canvas'a ekleme ayrı adımlardır.

Entegre ana ürünler özellik adlarını ve sunulan yetenekleri özelleştirebilir. Bu sözlük Artis ve Agent Studio terminolojisini kullanır; ana ürününüzde gösterilen etiketleri izleyin.

- **Paylaşılan canvas**: Agent Studio pencereleri arasında senkronize edilen proje öğeleri ve düzenlemeler; seçim ve görüntü alanı her pencereye özel kalır. Bkz. [Pencereler Arası Canvas İş Birliği](../studio-collaboration/).

- **CreativeBrief**: Bir yaratıcı görev için yapılandırılmış hedefler, kısıtlamalar ve kaynak bilgisi; bkz. [mimari](../developer-ai-native-architecture/).
- **Etkileşim kartı**: Bir gereksinim toplama veya onay arayüzü; gönderilmiş geçmiş ile mevcut bekleyen etkileşimler farklı durumlara sahiptir.
- **Makbuz**: Durum, etkilenen öğeler ve anlık görüntü içeren bir yürütme sonucu; bir model ifadesi bunun yerini alamaz.
- **Bağlı revizyon**: Canvas'ta gerçekten kullanılan UI eseri sürümü; önizlenen geçmiş bir sürümden farklı olabilir.
