# Artis Connect ile yerel ajanınızı bağlayın

Eşleştirmeden sonra Studio yerel projelere erişip görev başlatabilir. Yalnızca güvendiğiniz siteleri eşleştirin. Projeler ve dosyalar bilgisayarınızda saklanır; ajan istemleri ve ilgili dosyaları model servisine gönderebilir ve hesap kotanızı kullanabilir.

## İlk bağlantı

1. `node -v` ile sürümün 24 veya üzeri olduğunu doğrulayın. nvm kullanıyorsanız önce `nvm use 24` çalıştırabilirsiniz. Oturum açmış ajanı aynı terminalde kullanabildiğinizi doğrulayın.
2. Sitedeki Artis App’i açıp komutu kopyalayın. `--app-url` sonrasındaki tam adresi ve tırnakları koruyun. Adres dağıtım yolunu ve bağlantı noktasını içerir.
3. Çalıştırma yerini tabloya göre seçin. Terminali açık bırakın, otomatik açılan sekmedeki siteyi doğrulayın ve tarayıcı istediğinde yerel ağ erişimine izin verin.

| Komut başlangıcı | Nerede çalıştırılır |
| --- | --- |
| `pnpm app:connect` | Artis kaynak deposunun kökünde. pnpm 10+ gerekir. İlk kullanımda `pnpm install --frozen-lockfile` çalıştırın. Eksik derleme çıktıları otomatik hazırlanır; genel bağlantı gerekmez. |
| `npx` | Tam komutu herhangi bir dizinde çalıştırın. npx sitenin belirttiği yayımlanmış sürümü alır; kaynak kodu indirmeniz gerekmez. |

Aynı derleme yerel önizlemede ve HTTPS sitesinde aynı komut başlangıcını kullanır. Yeniden bağlanırken geçerli eşleştirme sayfasından tekrar kopyalayın. Daha önce `--data-dir` belirttiyseniz özgün dizin argümanını sona ekleyin.

## Gerçek bir değişiklikle doğrulayın

Örnek konuşma ve tuval ana sayfada kalır. Demodaki düğme Studio’yu açar ve kendi isteğinizi yazabilirsiniz.

Yeni bir projeye görsel ekleyin. Ajanınızdan bu görseli tuvale ana görsel olarak yerleştirmesini ve yeşil renkte “Bahar” başlığını eklemesini isteyin. Sayfayı yenileyin ve görsel ile başlığı ayrı ayrı taşıyabildiğinizi doğrulayın.

[Görsel değiştirme onayını](../agent-proposals/) denemek için görsel ekleyip “Ana görseli ekteki görselle değiştir, konumu ve açıyı koru” deyin. Kabul edildiğinde katman sayısı değişmeden yeni görsel görünmeli; reddedildiğinde özgün görsel kalmalıdır.

## Bağlantıyı kesme ve yeniden bağlanma

- **Proje görünmüyor**: Terminaldeki `Project data directory` bilgisini kontrol edip yeniden başlatırken aynı `--data-dir` değerini kullanın. Ctrl+C servisi durdurur ancak kayıtlı projeleri korur.
- **Sayfa açılmıyor**: Terminaldeki eşleştirme bağlantısını kullanın. Tek kullanımlıktır, 5 dakika sonra sona erer; paylaşmayın. Tarayıcı yetkisi varsayılan olarak 8 saattir ve servis durduğunda geçersiz olur. Yeni bağlantı için komutu tekrar çalıştırın.
- **Ajan bulunamıyor**: Yerel kurulumu ve oturumu kontrol edip Ayarlar → Modeller ve sağlayıcılar bölümünden yeniden algılayın.
