# Artis Kılavuzu

Artis, gerçek zamanlı tuval düzenlemeyi yaratıcı iş akışlarına taşır ve ajanlar ile yapay zeka odaklı uygulamalarla birlikte kullanılabilir. Bu kılavuz, bu yetenekleri kullanan kişilerin görevlerine uygun ürün giriş noktasını ve okuma yolunu bulmalarına yardımcı olur.

Agent Studio projeleri ve dosyaları bağlı serviste saklar. Ana sayfadaki sohbet bir betiği oynatır. Kendi ajanınızla gerçek bir düzenleme yapmak için [Artis Connect](./artis-connect/) ile başlayın.

## Artis ile Neler Yapabilirsiniz

- **Bir kompozisyon düzenleyin**: Metin, görsel, video ve diğer öğeleri bir tuval üzerinde düzenleyin; düzeni, sırayı ve görünüm alanını ayarlayın.
- **Bir ajanla iş birliği yapın**: Bir ajanın mevcut tuvale bağlam olarak erişmesine, değişiklikler önermesine ve ana makine politikasına göre, gerektiğinde sizin incelemenizle yürütmesine izin verin.
- **Yapay zeka odaklı bir çalışma alanında oluşturun**: Projeleri yönetin, bir ajanla sohbet edin, kullanıcı arayüzü prototipleri veya görseller oluşturun ve Agent Studio'da medya varlıkları oluşturun veya yeniden kullanın.
- **Entegre edin ve genişletin**: Geliştiriciler, çalışma zamanı mimarisi, Artis/SceneArtis kurulumu ve Canvas Bridge için ayrı [Geliştirici Belgelerini](./developer-overview/) kullanabilir.

## Bir Başlangıç Noktası Seçin

| Hedefiniz | Buradan başlayın | Neler öğreneceksiniz |
| --- | --- | --- |
| Artis'i ve nerelerde geçerli olduğunu anlayın | [Başlangıç](./getting-started/) · [Ortamlar ve Okuma Yolları](./product-environments/) | Artis, Agent Studio ve ana makine ürünlerinin nasıl farklılaştığı |
| Tuvali öğrenin ve öğeleri düzenleyin | [Artis Tuval Yetenekleri](./canvas/) · [Kompozisyon Düzenleme ve Yerleştirme](./canvas-editing/) · [Görünüm Alanı, Geçmiş ve Kısayollar](./canvas-viewport/) | Tuval modları ile düzenleme, görünüm alanı ve sahne konuları |
| Ajandan belirli öğeleri değiştirmesini isteme | [İş Birliğine Genel Bakış](./agent-collaboration/) · [Önerileri İnceleme ve Uygulama](./agent-proposals/) | Bağlam, öneri incelemesi, değişiklikleri uygulama ve onay sınırları |
| Çalışma alanıyla oluşturun | [Artis Yapay Zeka Odaklı Uygulamalar](./ai-native-apps/) · [Eklentiler, slaytlar ve özel Skill’ler](./studio-plugins/) | Projeler, sohbet, tasarım, medya ve isteğe bağlı eklentiler |
| Düzenlemeye devam edebileceğiniz kayıt sayfası oluşturma | [Etkinlik kayıt sayfası oluşturma](./studio-file-works/) · [Kaydetme, Kurtarma ve Dışa Aktarma](./studio-delivery/) | Dosya erişimi, eşitleme, anlık görüntüler, çakışmalar, kurtarma ve dışa aktarma |
| Poster ve etkileşimli prototip tasarlama | [Eğitim: Fikirden Teslim Edilebilir Ürüne](./studio-quickstart/) · [Yaratıcı Danışma ve Onay](./studio-creative/) · [UI Prototipleri, Görseller ve Tasarım Sistemleri](./studio-ui-design/) | Danışma, tasarım sistemleri, üretim ve teslim |
| Studio’yu yapılandırma ve tuvali paylaşma | [Çalışma Alanı, Hizmetler ve Projeler](./studio-workspace/) · [Pencereler Arası Canvas İş Birliği](./studio-collaboration/) | Yerel veya uzak servisler, paylaşılan proje durumu ve kişisel ayarlar |
| Bir sorunu çözün veya bir terimi arayın | [SSS](./faq/) · [Sözlük](./glossary/) | Tek bir makalede sorun giderme veya ürün kavramlarını arama |
| Artis’i bir ürüne entegre etme | [Geliştirici Belgelerine Genel Bakış](./developer-overview/) · [API başvurusu](../api/) | Yalnızca tuval, kendi ajanınız veya tam çalışma alanı |

## Birden Fazla Pencere ve Kişisel Tercihler

Agent Studio'da, aynı projeyi pencereler arasında eşitlemek için [tuval iş birliğini](./studio-collaboration/) ve görüntüleme dilini, temayı ve görev bildirimlerini seçmek için [çalışma alanı ayarlarını](./studio-workspace/) kullanın.

## Önerilen Okuma Yolları

1. **İlk kez kullananlar**: [Başlangıç](./getting-started/) → [Artis Tuvali](./canvas/) → [Görünüm Alanı, Geçmiş ve Kısayollar](./canvas-viewport/). Tuval işlemlerini keşfetmeden önce ürününüzün hangi yetenekleri sunduğunu öğrenin.
2. **Ajan destekli oluşturma**: [Artis ve Ajan İş Birliği](./agent-collaboration/) → [Artis Yapay Zeka Odaklı Uygulamalar](./ai-native-apps/) → [SSS](./faq/). Her genel bakış, bağımsız olarak okunabilen konulara bağlantı verir.
3. **Sorun giderme**: [SSS](./faq/) ile başlayın. İlgili tuval, ajan, hizmet kurulumu, oluşturma, kaydetme veya dışa aktarma iş akışını bulun, ardından gerektiğinde ilgili kılavuza dönün.
4. **Artis'i entegre etme veya genişletme**: Ayrı [Geliştirici Belgeleri](./developer-overview/) ile başlayın, ardından Artis, SceneArtis veya Canvas Bridge ve [API referansı](../api/) hakkında bilgi edinin.

## Başlamadan Önce

- Artis, tarayıcı tabanlı bir tuval düzenleme çalışma zamanıdır. Galacean Effects, altta yatan gerçek zamanlı işlemeyi ve sahne çalışma zamanını sağlar. Yaratıcılar ana makine ürününün kullanıcı arayüzü üzerinden çalışır; çalışma zamanı işlemesi sahne verilerini yönetir. Entegrasyon ve sahne verileri için geliştirici belgelerine bakın.
- Artis, Agent SDK ve Agent Studio farklı katmanlardır. SDK, kontrollü bir tuval iş birliği arayüzü sağlar; Agent Studio ise konuşmaları, tuval düzenlemeyi, tasarımı ve medya iş akışlarını bir uygulamada birleştirir.
- Genel sitenin tuvali bir özellik demosudur; tam Agent Studio düzenleyicisi değildir ve entegre edilmiş her ürünü temsil etmez.
- Entegre ana makineler kendi tuval araçlarını ve öğe türlerini yapılandırır. Kaydetme, kurtarma ve dışa aktarma davranışı her ana makine uygulamasını izler. Onun arayüzünü ve mesajlarını takip edin.

## Ürün Ortamları

Artis başka yaratıcı ürünlere gömülebilir. Agent Studio, deponun `apps` dizinindeki yapay zekâ tabanlı yaratıcı çalışma alanıdır; tarayıcı arayüzü yerel veya uzak bir App Service’e bağlanır. Projeler ve dosyalar bağlı serviste kalır; servis değiştirmek projeleri taşımaz. Bağlantı ayrıntıları için [Çalışma alanı, servisler ve projeler](./studio-workspace/) bölümüne bakın.

Ajan ve medya üretim servisleri ayrı ayrı yapılandırılır. Kullanılabilir modeller ve üretim görevleri, yapılandırılan sağlayıcıya, modele ve desteklenen yeteneklere bağlıdır. Artis’i entegre eden diğer ürünler kendi servislerini ve veri depolamasını kullanır; [Ortamlar ve okuma yolları](./product-environments/) bölümüne bakın.

## Eksiksiz Bir Görevle Başlayın

Düzenlemeyi sürdürebileceğiniz web sayfası dosyaları oluşturmak için [etkinlik sayfası eğitiminden](./studio-file-works/) başlayın. Poster ve etkileşimli prototip için [fikirden teslime eğitimini](./studio-quickstart/) izleyin, ardından [danışma](./studio-creative/) ve [UI tasarım sistemlerini](./studio-ui-design/) inceleyin. Geliştiriciler [entegrasyon yollarında](./developer-overview/) yalnızca tuvali, kendi ajanlarını veya tam çalışma alanını seçebilir.
