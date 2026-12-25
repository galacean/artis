# SSS

İş akışına göre bir yanıt bulun. Bu sayfadaki adımlar Agent Studio'yu açıklar; entegre ana bilgisayarlar, entegrasyonlarının tanımladığı araçları ve ayarları sunar.

## Tuval ve Düzenleme

### Bazı araçlar neden kullanılamıyor?

Agent Studio'da araçlar, tuval yüklendikten sonra ve mevcut seçime göre kullanılabilir hale gelir. Seçimi temizleyin veya eylemi destekleyen bir öğe seçin ve bir ajanın tuval işlemi uygulayıp uygulamadığını kontrol edin. Entegre ana bilgisayarlar yalnızca yapılandırılmış araçlarını gösterir.

### Yakınlaştırdıktan sonra içeriği kaybettim. Ne yapmalıyım?

Agent Studio'da genel kompozisyonu görüntülemek için **Fit canvas** seçeneğini kullanın veya bir öğe seçip **Focus selection** seçeneğini kullanın. Tuval üstü menüsünden bir yakınlaştırma düzeyi seçin. Entegre ana bilgisayarlar kontrolleri kendi arayüzlerine göre yerleştirir.

### Geri alma neden beklediğim durumu geri yüklemedi?

Geri alma, düzenleme geçmişinde kaydedilen işlemleri tersine çevirir. Agent Studio'da üretim görevleri ve harici kaynak yükleme tek bir tuval düzenleme komutu olarak kaydedilmez; entegre ana bilgisayarlar kendi geçmiş kapsamlarını tanımlar. İlgisiz değişiklikleri geri almamak için tekrar tekrar geri almadan önce mevcut tuvali kontrol edin.

### İçe aktarılan bir görsel veya video görünmedi. Ne yapmalıyım?

Biçimin desteklendiğini, dosyanın erişilebilir olduğunu ve tuvalin kilidinin açık olduğunu doğrulayın. Varlığın yüklenmesini bekleyin; hâlâ başarısız olursa dosyayı yeniden seçin ve ürün sınırlarını kontrol edin.

## Ajan İş Birliği

### Ajan yanıt verdi, ancak tuval değişmedi. Bu beklenen bir durum mu?

Evet. Sıradan konuşma tuvali değiştirmez. Öneriler doğrulamadan geçmelidir; onay gerektirmeyen geçerli işlemler otomatik olarak çalışır, diğerleri ise Apply veya Reject bekler. Oluşturulan bir çıktı otomatik olarak bağlanmaz.

### Bir öneri neden tuvalin değiştiğini söylüyor?

Bir öneri oluşturulduktan sonra tuval revizyonu değişirse, öneri eskimiş hale gelir ve uygulanamaz. Mevcut tuvali kontrol edin ve ajandan en son durumuna göre yeni bir öneri oluşturmasını isteyin.

### Bir işlem neden onay gerektiriyor?

Öneri, silme, değiştirme ve toplu değişikliklerin hedeflerini listeler. Her hedefi ve etkiyi kontrol edin, ardından ürün onayını izleyin. Emin değilseniz öneriyi reddedin.

### Ajan çalışırken tuval neden kilitli?

Agent Studio, tuval işlemlerini uygularken mevcut penceredeki düzenleme kontrollerini kilitler. Tamamlanmasını bekleyin ve sonucu inceleyin. Diğer iş birliği yapan pencereler hâlâ düzenleme yapabilir ve öneri işlemelerinin ayrı bir sürüm kontrolü vardır. Bir hata sonrasında devam etmeden önce kısmi değişiklikleri inceleyin. Entegre ana bilgisayarlar kendi kilitleme davranışlarını tanımlar.

## Çalışma Alanı ve Üretim

### Dili veya temayı nasıl değiştiririm?

“Ayarlar → Genel” bölümünü açın, görüntüleme dilini ve temayı seçin veya sistemi izleyin. Dil varsayılan olarak tarayıcıyı izler. Değişiklik taslakları ve çalışan görevleri korur; mevcut mesajları veya çalışmaları çevirmez. Bkz. [çalışma alanı ayarları](../studio-workspace/#görüntüleme-dili-tema-ve-bildirimler).

### Neden mesaj gönderemiyorum?

Önce hizmet bağlantısını ve seçili Agent'ın kullanılabilirliğini kontrol edin. API Providers kullanıyorsanız API key, hizmet adresi ve model yapılandırmasını doğrulayın.

### Hangi ajan proje dosyalarını düzenleyebilir?

Yerel Codex veya çalışma alanı sunan uzak ajan gibi dosya erişimli bir ajan seçin. Oturumunu ve çalıştırma iznini doğrulayın. API Providers dosyaları doğrudan okuyup yazmadan sohbet ve tuval işlemlerine yardımcı olur.

### Başka bir hizmete bağlanınca eski projem neden kayboldu?

Her servis kendi projelerini saklar. Adresi kontrol edip özgün servise bağlanın. Özel `--data-dir` kullandıysanız aynı dizini kullanın. Aynı adlı proje oluşturmak eski veriyi önceki serviste bırakır. Taşımak için işletmecinin yöntemini kullanın.

### Dosya üretildiği halde tuval neden eski içeriği gösteriyor?

Çalışmayı seçip kayan araç çubuğundaki “Çalışma bilgileri”nden eşitleme ve tanılamayı kontrol edin. Tuval son kaydedilmiş içeriği gösteriyor olabilir; “Proje ve tuvale eşitlendi” durumunu bekleyin. Yeni çalışma henüz görünmüyorsa veya çalışma alanı durumu kullanılamıyorsa özgün sohbetteki Agent'tan inceleyip düzeltmesini isteyin; çakışma varsa önce taslağı koruyup birleştirin. Bkz. [etkinlik sayfası örneği](../studio-file-works/).

### Çevrimiçi Artis'e tek bir npx komutuyla bağlanabilir miyim?

Eşleştirme sayfasında `npx` görünüyorsa komutun tamamını kopyalayın. `pnpm app:connect` gösteriliyorsa bağımlılıkları kurulmuş Artis deposunun kökünde çalıştırın. İki yöntem de CLI'ı genel olarak kurmayı gerektirmez. Bkz. [Artis Connect bağlantı kılavuzu](../artis-connect/).

### Bir sağlayıcı yapılandırıldıktan sonra neden hiçbir model mevcut değil?

API anahtarını, Base URL'yi ve hesabın modelleri listeleyip listeleyemediğini kontrol edin. Ön ayarlı bir sağlayıcı modelleri keşfedemiyorsa, ayarlar izin verdiğinde özel bir model kimliği girin. Bir görev göndermeden önce kaydedilen durumu bekleyin.

### Görsel, video veya ses üretimi neden kullanılamıyor?

Medya hizmetleri ajan hizmetinden ayrı olarak yapılandırılır. Medya sağlayıcısını, modelini ve istenen çıktı türü desteğini kontrol edin, ardından yeniden denemeden önce ayarların kaydedilmesini bekleyin.

### Oluşturulan bir kullanıcı arayüzü çıktısı neden tuvalde görünmedi?

Üretim ve ekleme ayrı adımlardır. Çıktıyı önizleyin, ardından eklemeyi seçin veya amaçlanan revizyona geçin. Tuvalin değiştiğini varsaymadan önce eklenmiş durumunu bekleyin.

### Bir konuşma veya kullanıcı arayüzü tasarım görevi kesintiye uğrarsa ne yapmalıyım?

Önce yerel hizmet bağlantısını kontrol edin. Bir konuşmayı geçmişinden kurtarın veya kontrolü yeniden bağlayın. Tamamlanmamış bir kullanıcı arayüzü tasarım taslağına devam edilebilir veya bu taslak terk edilebilir.

## Kaydetme ve Dışa Aktarma

### Birden çok pencereden yapılan düzenlemelerin kaydedildiğini nasıl doğrularım?

Aynı projedeki tuval düzenlemeleri senkronizasyon yoluyla birleşir. Başlıktaki çevrimiçi sayısını ve kaydetme durumunu kontrol edin. İş birliği yeniden bağlanıyorsa veya kaydetme başarısız oluyorsa pencereyi açık tutun, yerel hizmeti kontrol edin ve kurtarmayı bekleyin. Senkronizasyon tamamlanmadan pencereyi kapatmaktan veya yenilemekten kaçının. Bkz. [Pencereler Arası Tuval İş Birliği](../studio-collaboration/).

### Başka bir pencere tuvali düzenledikten sonra bir ajan önerisi neden işlenemedi?

Manuel düzenlemeler birleşebilir, ancak ajan önerileri işleme anında sürümü ve içeriği yine de kontrol eder. Bir öneri oluşturulduktan sonra paylaşılan tuval değişirse senkronize edin ve mevcut sonucu inceleyin, ardından ajandan yeni bir öneri oluşturmasını isteyin.

### Seçimim neden dışa aktarma seçeneklerinde yok?

Dışa aktarma iletişim kutusu, öğe türüne göre desteklenen biçimleri listeler. Tamamlanmamış kullanıcı arayüzü çıktıları ve tasarım sistemleri tuval seçimi dışa aktarımları değildir. İletişim kutusunun öğe gruplarını kontrol edin ve seçimi doğrulayın.

### Dışa aktarma başarısız olursa ne yapmalıyım?

Seçilen içeriğin ve biçimin desteklendiğini, gerekli boyutların tamamlandığını ve iletişim kutusu hatasını okuduğunuzu kontrol edin. Efektler ve prototipler dışa aktarılmadan önce üretimi tamamlamalıdır.

Sorun devam ederse ürün sürümünü, yeniden üretme adımlarını ve arayüz hatasını kaydedin, ardından ana bilgisayar ürününün destek ekibiyle iletişime geçin.

## Gereksinimler, Sürümler ve Kullanım

### Bazı değişikliklerde neden Apply düğmesi yok?

Studio, onay gerektirmeyen geçerli işlemleri otomatik olarak yürütür. Gerektiğinde düzenleme yapmadan tartışma talep edin. Silme veya değiştirme gibi onay gerektiren işlemler bir karar bekler. Bkz. [öneriler](../agent-proposals/).

### Gereksinimler onaylandıktan sonra neden bir çıktı eklenir?

Gereksinimler üretimi yetkilendirir, tuval onayı belirli düzenlemeleri inceler ve bir çıktı eklemek/değiştirmek tuvalde kullanılan çıktıyı seçer. Bunlar ayrı kararlardır; bkz. [danışma](../studio-creative/).

### Bir tasarım sistemini nerede oluştururum?

Genel ajana sorun ve danışma ile onayı tamamlayın, ardından sonraki bir kullanıcı arayüzü görevinde sonucu proje sistemlerinden seçin. Kısayol çıktıları yalnızca prototip/görseldir. Bkz. [tasarım sistemleri](../studio-ui-design/).

### Kullanım neden kısmi veya bilinmiyor?

Bazı model veya medya hizmetleri tam istatistik bildirmez. Bilinmiyor, sıfır veya doğru bir faturalama tutarı değildir. Tuval düzenlemelerini durdurmak veya geri almak, kabul edilmiş ücretli bir üretimi geri almaz.

### Ürünüm tüm Studio'yu benimsemek zorunda mı?

Hayır. Artis'i tek başına kullanın veya genel Agent SDK'yı ve model hizmetinizi ekleyin. Tam Studio başka bir referans yoludur. Bkz. [geliştirici genel bakışı](../developer-overview/).
