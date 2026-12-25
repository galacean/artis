# Kaydetme, Kurtarma ve Dışa Aktarma

Düzenleme veya oluşturma sonrasında proje durumunu doğrulayın ve neyi teslim edeceğinizi seçin. Kaydetme ve dışa aktarma farklıdır: kaydetme, proje veya tuval durumunu korur; dışa aktarma ise indirilebilir dosyalar oluşturur.

## Otomatik Kaydetme ve Eşitleme

Agent Studio, düzenlemeleri paylaşılan proje tuvali aracılığıyla otomatik olarak eşitler ve kalıcı hale getirir. Çalışma alanı başlığı yükleme veya kaydetme durumunu gösterir. Başarısız bir durumun üzerine gelerek hatayı inceleyin ve kaydetmeyi yeniden deneme denetimini kullanın. Sağ üst köşe ayrıca çevrimiçi tuval sayısını veya bir iş birliği yeniden bağlanma durumunu gösterir.

Birden fazla pencereden yapılan manuel düzenlemeler aynı proje tuvalinde birleşir. Çalışma alanı artık sizden disk kopyası ile tarayıcı kopyası arasında seçim yapmanızı istemez. Seçim ve görünüm alanı yerel kalır ve geri alma, geçerli pencerede başlatılan düzenlemeleri izler. Bkz. [Pencereler Arası Tuval İş Birliği](../studio-collaboration/).

Bir pencereyi kapatmadan önce kaydetme durumunu doğrulayın. Bir kesinti sırasında bekleyen düzenlemeler geçerli oturumda kalır: sayfayı açık tutun, bağlantıyı geri yükleyin ve eşitlemeyi bekleyin. Agent önerileri yine de tuval sürümünü ve içeriğini denetler. Bir öneri güncelliğini yitirirse veya gönderim başarısız olursa, yeni bir öneri istemeden önce geçerli tuvali inceleyin.

## Kesintiye Uğrayan Görevleri Kurtarma

Bir konuşma kesintiye uğrarsa hizmet bağlantısını kontrol edin ve konuşmayı geçmişten yeniden açın. Tamamlanmamış bir UI tasarım taslağı **Devam Et** veya **Vazgeç** seçeneklerini sunar; devam etmek proje taslağını yeniden kullanır, vazgeçmek ise bu iş akışını sonlandırır. Medya görev durumu özgün konuşmada kalır; çalışma alanı medya görevlerini sürdürmez. **Yeniden Oluştur** yeni bir görev oluşturur.

## Dosya çalışmalarını eşitleme ve proje arşivi

Dosya oluştururken eşitleme ve tanılamayı “Çalışma bilgileri”nden kontrol edin. Arşivi kaydetmeden önce “Proje ve tuvale eşitlendi” durumunu ve başlık çubuğundaki kayıt durumunu bekleyin.

Sol üstteki proje menüsünden “Proje arşivi”ni açarak eşitlenmiş çalışmaları ve tuvali kaydedebilir veya geri yükleyebilirsiniz. Geri yükleme tüm çevrimiçi pencereleri etkiler; kapsamını doğrulayın. Eşitlenmemiş taslaklar arşive dahil değildir; sohbet geçmişi ve çalışan görevler de arşiv zamanındaki durumlarına dönmez.

Geri yüklemeden sonra Agent'ın proje güncellemelerini almasını sağlayın; çakışma varsa taslağı koruyup karşılaştırın ve birleştirin. Adımlar ve sandbox kurtarma için [dosya çalışması örneğine](../studio-file-works/) bakın.

## Seçimi dışa aktarma

Tuval içeriğini seçip “Seçimi dışa aktar”ı açın; iletişim kutusu öğe türüne göre biçim ve ayarlar sunar.

| İçerik | Biçim ve işlem | Ayarlanabilir seçenekler |
| --- | --- | --- |
| Görsel | PNG, JPEG, WebP; birden fazla görsel ayrı veya birlikte dışa aktarılabilir | Özgün, hazır veya özel boyutlar; JPEG/WebP kalitesi |
| Grup | PSD veya görsel | Seçilen biçime göre ayarlar |
| Video | MP4, GIF, JPEG önizleme | Özel boyutlar; GIF kare hızı |
| Animasyon | Effects JSON | İletişim kutusundaki seçenekler |
| Tamamlanmış HTML prototipi | Ayrı indirme veya ZIP | Sayfayı ve bağımlı kaynakları kontrol edin |

Tasarım yönergeleri kendi çıktı menüsünden Markdown veya ZIP olarak dışa aktarılır; tamamlanmamış UI taslakları bitmiş ürün olarak dışa aktarılamaz. Düzenlemeye devam edilecek projeler için proje kaydı ve arşiv kullanın.

Dışa aktarma sırasında ilerlemeyi izleyebilir veya işlemi iptal edebilirsiniz. Hata olursa mesajı ve parametreleri kontrol edin; başarılıysa dosyayı açıp boyutları, kapsamı ve içeriği inceleyin. Sorun giderme için [sık sorulan sorulara](../faq/#kaydetme-ve-dışa-aktarma) bakın.

![Seçimi dışa aktarmadaki HTML prototip seçenekleri](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pH1tQKk_Kq8AAAAAQNAAAAgADuimAQFr/original)

> Seçimi dışa aktarmadaki HTML prototip seçenekleri
