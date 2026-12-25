# Çalışma Alanı, Hizmetler ve Projeler

Projeler bağlı serviste saklanır. Yerel servis dosyaları bilgisayarınızda, uzak servis ise işletmecinin ortamında tutar. Servis değiştirmek görünen projeleri ve ajanları değiştirir. Farklı servislerdeki aynı adlı projeler bağımsızdır.

## Yerel CLI ajanını çevrimiçi sayfaya bağlama

[Artis Connect](../artis-connect/) çevrimiçi Studio’yu yerel ajanınıza bağlar. Terminali açık bırakın ve yeniden bağlanırken aynı veri dizinini kullanın.

## Yeni konuşmada proje dosyalarını kullanma

Aynı projede “Dünkü logoyu kayıt sayfasının başlığına koy” diyebilirsiniz. Proje araçları olan ajanlar materyalleri ve kayıtlı eserleri ada göre bulabilir. Birden fazla sürüm varsa özgün dosya adını belirtin veya ilgili tuval kartını referans verin.

Aynı konuşmanın iki penceresi çalışma alanını paylaşır. Farklı konuşmalar kendi taslaklarını tutar ve kayıtlı eserleri paylaşır. Boştaki alanlar durup sonraki dosya erişiminde yeniden başlayabilir. Uzak ortamların süresi dolabilir; eserin kaydedildiğini kontrol edin.

## Hizmet ve Model Yapılandırması

| Amaç | Gereksinim |
| --- | --- |
| Sohbet veya tuval düzenleme | Oturum açmış ajan veya yapılandırılmış API sağlayıcısı |
| [Web sayfası dosyalarını oluşturma veya düzenleme](../studio-file-works/) | Yerel Codex gibi dosya erişimli ajan. API Providers proje dosyalarını doğrudan okuyup yazamaz |
| Görsel, video veya ses üretme | Ayrı medya servisi ve çıktı türü için model kimliği |

Model listesi boşsa API anahtarını, Base URL’yi ve hesap izinlerini kontrol edin veya model kimliğini elle girin. Anahtarları yalnızca ayarlara yazın. Yerel ajan yoksa oturum açmış şekilde terminalden çalıştığını doğrulayıp algılamayı yineleyin. [SSS](../faq/) bölümüne bakın.

## Proje dosyalarını yükleme

Bir seferde en fazla 8 dosya yükleyin; her biri en fazla 100 MiB olabilir. Tuvale yükleme kart oluşturur; sohbette referans verilince mesajla gönderilir. Yalnızca tamamlanmayan yüklemeleri tekrarlayın. Kartı kaldırmak proje dosyasını hemen silmez.

PDF, tablo, Markdown, metin, model ve bağımsız HTML uygun görüntüleyicilerde açılır; diğer biçimler indirilebilir. Yükleme ZIP açmaz veya komşu dosyaları toplamaz. Çok dosyalı sayfaları [dosya eseri](../studio-file-works/) olarak teslim edin.

### 3D model görüntüleme

GLB/glTF kartına çift tıklayın; sürükleme döndürür, tekerlek yakınlaştırır. Azaltılmış hareket açıkken animasyonlar duraklatılmış başlar. glTF’nin referans verdiği dokuları ve tamponları da sağlayın. Bağımlılıklar eksikse veya önizleme çalışmazsa özgün dosya indirilebilir.

### Biçime göre görüntüleyici seçme

Ayarlar → Birlikte aç bölümünde `.md` için düz metin seçmek, varsayılanı izleyen Markdown kartlarında kaynağı gösterir. Aynı satırdaki `.htm` ve `.html` gibi uzantılar ayarı paylaşır. Tüm varsayılanları sıfırlamak arama sonuçları dışındaki biçimleri de etkiler.

Tercihler aynı tarayıcıdaki aynı kökenli sekmeler arasında eşitlenir. Özgün dosyaları, diğer kullanıcıların ayarlarını ve yerel tuval görsellerini değiştirmez.

### Görüntüleyici kurma ve tek kartı değiştirme

Ayarlar → Eklentiler → Eklenti yükle yolunda dosya veya URL seçin. Etkinleştirince okuyucu bu servise bağlı tarayıcılarda kullanılabilir.

İki Markdown kartından birinde Markdown Outline kullanırken diğerinde tam metni koruyun. Varsayılanı izle tek kart seçimini kaldırır. Devre dışı bırakmak seçimleri korur, kaldırmak siler.

## Görüntüleme Dili, Tema ve Bildirimler

Tercihler tarayıcıda saklanır. Dil değişikliği aynı kökenli sekmeler arasında eşitlenir; taslaklar, çalışan görevler ve mevcut metin korunur. Sohbet veya çıktı için başka dil belirtilmedikçe yeni görevler görüntüleme dilini kullanır. Arapça arayüz yönünü değiştirir, tuval koordinatlarını korur.

Masaüstü bildirimleri tarayıcı izni gerektirir. Ayarlar → Genel yerel proje veri dizinini de gösterir.

## Proje Oluşturma ve Yönetme

Ana sayfadan istek göndermek proje oluşturur. Ek yükleme başarısızsa tekrar denemeden projenin oluşup oluşmadığını kontrol edin. Aynı projedeki konuşmalar tuval ve materyalleri paylaşır. Boş tuval için yeni proje oluşturun. Silmeden önce adı doğrulayın.

## Çalışma alanı Skill’leri oluşturma

Ajandan toplantı notu veya marka yazım kurallarını kurulabilir Skill olarak paketlemesini isteyin. Etkinleştirilince aynı servisin tüm kullanıcılarına uygulanır. Tek projede denemek için kuralları mevcut konuşmada verin. [Eklentiler, slaytlar ve Skill’ler](../studio-plugins/) bölümüne bakın.

## Birden Fazla Pencerede Düzenleme

Aynı projenin pencereleri tuval içeriğini paylaşır; seçim, görünüm alanı ve geri alma geçmişi ayrıdır. [Çoklu pencere iş birliğine](../studio-collaboration/) bakın.

Kaynak koddan çalıştırma veya dağıtım için [geliştirme kılavuzuna](https://github.com/galacean/artis/blob/HEAD/docs/developing.md) bakın.
