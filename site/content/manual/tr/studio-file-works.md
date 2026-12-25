# Dosya eseri uygulaması: Etkinlik sayfası oluşturma ve düzenleme

“Hafta Sonu Yaratıcılık Atölyesi” kayıt sayfasıyla aynı eseri düzenlemeyi, anlık görüntüleri geri yüklemeyi ve ortak değişiklikleri birleştirmeyi öğrenin. Yalnızca etkileşimli prototip için [UI tasarımına](../studio-ui-design/) bakın.

## 1. Dosya izinlerini ve konumu doğrulayın

Yerel Codex gibi oturum açmış, dosya oluşturabilen bir ajan gerekir. API Providers sohbeti ve tuval işlemlerini destekler ancak web dosyalarını doğrudan düzenleyemez. Proje [bağlı serviste](../studio-workspace/) saklanır; servis değiştirmek projeyi taşımaz.

## 2. Projeyi ve ilk eseri oluşturun

Genel ajana istediğiniz sayfayı anlatın:

> Basit bir etkinlik kayıt sayfası oluştur.
> Etkinlik “Hafta Sonu Yaratıcılık Atölyesi”, zaman cumartesi öğleden sonra, yer “Duyurulacak”.
> Tanıtım, program ve kayıt düğmesi olsun; gerçek kayıt veya ödeme servisine bağlanmasın.
> Web dosyalarını üret ve daha sonra düzenleyebilmem için mevcut tuvale tek eser olarak yerleştir.

Uygulama dosyaları denetleyip tuvale eşitler. Görevin tamamını tekrarlamamak için devam etmeden önce bu sonucu kontrol edin.

## 3. Eseri ve kayıt durumunu kontrol edin

Dosya eserini seçip yüzen araç çubuğundaki eser bilgilerini açın; eşitleme ve tanı durumunu inceleyin.

| Durum | Anlamı | Sonraki adım |
| --- | --- | --- |
| Denetleniyor | Dosyalar kontrol ediliyor | Sonucu bekleyin |
| Denetim geçti, eşitleme bekliyor | Servisin kaydetmesi bekleniyor | Bağlantıyı koruyun |
| Proje ve tuvale eşitlendi | Değişiklik kaydedildi ve gösterildi | İçeriği ve görünümü inceleyin |
| Onarım gerekli | Yeni değişiklik uygulanamıyor | Tanıyı ajana verin; önceki geçerli içerik korunabilir |
| Çakışma | Başka düzenleme veya proje sürümü değişikliği | Taslağı koruyup sürümleri karşılaştırın |
| Güncel oluşturma durumu kullanılamıyor | İlerleme sorgulanamıyor | Kayıtlı içeriği kontrol edip özgün konuşmanın ajanına sorun |

Başlıktaki tuval kayıt durumunu da kontrol edin. Eski önizleme yeni değişikliğin kaydedildiğini göstermez. Yeni eser yoksa özgün konuşmada tanıları inceletin.

## 4. İçeriği veya tuval konumunu değiştirin

Özgün konuşmada devam edin:

> Kayıt düğmesini yeşil yap ve başlığı “İlhamı esere dönüştür” olarak değiştir.
> Özgün eseri güncelle, tuvaldeki konumunu ve boyutunu koru.

Uygulama aynı kartı günceller ve düzeninizi korur. İşlemler için [tuval düzenlemeye](../canvas-editing/) bakın.

Bir web sayfasını seçip kayan araç çubuğunda **Eser dosyalarını düzenle** seçeneğine tıklayın. Yerleşik HTML görüntüleyicide, statik önizlemedeki bir başlığa tıklayarak metni, rengi veya yazı tipi boyutunu değiştirebilirsiniz. **Kaynak** bölümünde HTML ve CSS birlikte düzenlenir. Düzenleme modunu değiştirmeden önce kaydedin. Markdown ve düz metin genel düzenleyicide açılır. PDF ve elektronik tablolar salt okunurdur.

Kaynak değişmişse veya kaydetme başarısızsa metninizi koruyun ve birleştirmeden önce güncel sürümü kontrol edin.

React veya Vue projelerinden derlenen sayfalarda dosya düzenleme düğmesi gizlenir. Ajandan kaynak bileşeni değiştirmesini, yeniden derlemesini ve aynı kartı güncellemesini isteyin. Derleme başarısız olursa son kaydedilen sayfa görüntülenebilir. Başka bir sohbette çalışmaya devam edebilirsiniz.

## 5. “Etkinlik taslağı”nı kaydedip geri yükleyin

Eşitleme bitince proje anlık görüntülerinde “Etkinlik taslağı”nı kaydedin. Güncel sürüm etiketi proje ile aynı içeriği belirtir; aynı içeriğin birden fazla adı olabilir.

Kartı taşıyıp taslağı geri yükleyin. Yeni yerleşimin anlık görüntüsü henüz kaydedilmediyse geri yükleme öncesi otomatik anlık görüntüyle geri alınabilir. Zaten “Yerleşim 2” olarak kaydettiyseniz onu geri yükleyin; ek kopya oluşturulmaz.

Anlık görüntüyü silmek yalnızca o kaydı kaldırır; mevcut eser, tuval ve diğer görüntüler korunur.

Geri yükleme tüm bağlı pencerelerde kayıtlı eserleri ve paylaşılan tuvali günceller. Kaydedilmemiş düzenlemeleri kopyalayın ve önce ekip arkadaşlarınızla görüşün. Devam etmeden önce asıl sohbetteki ajandan güncellenmiş projeyi okumasını isteyin. Anlık görüntüler eşitlenmemiş taslakları içermez. Geri yükleme sohbet geçmişini korur ve eski görevleri yeniden başlatmaz. [Kaydetme, kurtarma ve dışa aktarmaya](../studio-delivery/) bakın.

## 6. Eşzamanlı değişiklikleri birleştirin

Taslağınız henüz eşitlenmemişken Zhou aynı kayıt sayfasını düzenler. Kendi metninizi ve talimatlarınızı koruyun, ardından dosya erişimi olan bir ajandan sürümleri karşılaştırmasını isteyin.

> Kayıt sayfasında çakışma var. Taslağımı projedeki kayıtlı sürümle karşılaştır.
> Yeşil düğmemi koru ve eklenen etkinlik yerini birleştir. Aynı metin için çelişen talepler varsa önce bana sor.
> Birleştirmeyi yeniden denetle ve projeye eşitlenip eşitlenmediğini söyle.

Dosya tekrar değişirse yeniden karşılaştırın. Birleştirilemeyen dosyalar ve çelişen gereksinimler için siz karar verirsiniz. Ardından denetim ve eşitlemenin bitmesini bekleyin.

## 7. Kesinti, durdurma veya sandbox yenilenmesi

- **Bağlantı kesildi**: Bekleyen düzenlemeleri koruyun, sayfayı açık tutup özgün servise yeniden bağlanın. Devam etmeden aynı proje ve konuşmayı kontrol edin.
- **Elle durduruldu**: Kaydedilmiş sonuçları inceleyin. Durdurma bunları geri almaz; başlamış üretim kullanım oluşturabilir.
- **Sandbox yeniden oluşturuldu**: Özgün görev biter. Destekleyen servisler kayıtlı eserleri ve girdi dosyalarını tekrar okuyabilir; kaydedilmemiş taslaklar ve yarıda kalan görevler garanti edilmez. Eseri kontrol edip yeni görev gönderin.
- **Model veya araç yok**: Servis yeteneklerini, ajan oturumunu, hesap izinlerini ve ürün lisanslarını kontrol edin. Yeniden bağlanmak tek başına bunları çözmez.
