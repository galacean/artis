# Görünüm Alanı, Geçmiş ve Kısayollar

Görünüm alanı kontrolleri, tuvali nasıl gördüğünüzü değiştirir; öğeleri doğrudan değiştirmez. Düzenleme geçmişi, ürün tarafından kaydedilen değişiklikleri geri almanıza veya yinelemenize olanak tanır.

## Kaydırma ve Yakınlaştırma

Tuvali büyütmek veya küçültmek için yakınlaştırma kontrollerini, başka bir alanı görüntülemek için kaydırmayı kullanın. **Tuvali sığdır** genel kompozisyonu gösterir; **Seçimi odakla** seçili öğeleri görünüm alanına getirir. Agent Studio'da üstteki yakınlaştırma menüsü %50, %100, %150 ve %200 seçeneklerini sunar; artı/eksi düğmeleri yakınlaştırmayı %5 oranında ayarlar. Entegre ana bilgisayarlar bu kontrolleri kendi arayüzlerine göre yerleştirir. Yakınlaştırma görünüm alanını değiştirir, öğe boyutlarını değiştirmez; kaydırma görüntülenen alanı taşır.

Bir öğeyi bulamıyorsanız önce **Tuvali sığdır** seçeneğini kullanın. Yalnızca geçerli seçimi incelemek için **Seçimi odakla** seçeneğini belirleyin. Yakınlaştırmayı sıfırlamak öğeleri taşımaz veya silmez.

## Geri Al ve Yinele

Geri al ve yinele, düzenleme geçmişinde kaydedilen komutları tersine çevirir veya geri yükler. Agent Studio'da oluşturulan görevler ve harici kaynak yüklemesi, tek bir geri alınabilir tuval komutu olarak kaydedilmez. Entegre ana bilgisayarlar kendi geçmiş kapsamlarını tanımlar. İlgisiz değişiklikleri geri almaktan kaçınmak için art arda geri almadan önce tuvali kontrol edin.

Agent Studio'da üstteki geri al/yinele düğmelerini veya bunların kısayollarını kullanın. Bir ajan önerisini uygulamak tuvali değiştirir. Sonuç beklediğiniz gibi değilse tuvali inceleyin ve başka bir değişiklik istemeden önce ilgili işlemi geri alın.

Aynı projedeki iş birliği yapan pencereler için geri alma, geçerli pencerede başlatılan değişiklikleri izler. Başka bir pencereden yapılan düzenlemeler doğrudan onun geri alma yığınına girmez; geri alma sonucu paylaşılan tuvale eşitlenir. Seçim, kaydırma ve yakınlaştırma yerel kalır. Bkz. [Pencereler Arası Tuval İş Birliği](../studio-collaboration/).

## Kısayollar

Kısayollar Artis tuval etkileşiminin bir parçasıdır. Yaygın varsayılanlar şunlardır:

| Eylem | macOS | Windows |
| --- | --- | --- |
| Geri al | Cmd+Z | Ctrl+Z |
| Yinele | Cmd+Shift+Z | Ctrl+Shift+Z |
| Seçimi sil | Delete | Delete |
| Grupla / grubu çöz | Cmd+G / Cmd+Shift+G | Ctrl+G / Ctrl+Shift+G |
| Tümünü seç | Cmd+A | Ctrl+A |
| Yakınlaştır / uzaklaştır | Cmd+= / Cmd+- | Ctrl+= / Ctrl+- |
| Yakınlaştırmayı sıfırla | Cmd+0 | Ctrl+0 |
| Görünüm alanını sığdır | Cmd+Shift+0 | Ctrl+Shift+0 |
| Geçerli düzenleme durumundan çık | Esc | Esc |

Agent Studio, macOS'ta `Cmd` ve Windows'ta `Ctrl` kullanır. Entegre ana bilgisayarlar varsayılanları değiştirebilir veya devre dışı bırakabilir; ürün tarafından görüntülenen kısayolları izleyin.

Agent Studio'da `V` Seçim aracını seçer, `H` El aracını seçer ve `Esc` geçerli düzenleme durumundan çıkar. Bir giriş alanı odaklandığında, onun metin düzenleme kısayolları öncelik kazanır. Entegre ana bilgisayarlar yeniden eşlenen kısayolları arayüzde görüntüler.

## Düzenleme Korumaları

Silmeden veya toplu değişiklikler yapmadan önce seçimi kontrol edin. Agent Studio, tuval işlemlerini uygularken geçerli penceredeki düzenleme kontrollerini kilitler; tamamlanmasını bekleyin ve devam etmeden önce sonucu inceleyin. Entegre ana bilgisayarlar kendi kilitleme davranışlarını tanımlar.
