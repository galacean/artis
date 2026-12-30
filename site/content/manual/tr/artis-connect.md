# Artis Connect ile yerel ajanınızı bağlayın

Eşleştirmeden sonra Studio yerel projelere erişip görev başlatabilir. Yalnızca güvendiğiniz siteleri eşleştirin. Projeler ve dosyalar bilgisayarınızda saklanır; ajan istemleri ve ilgili dosyaları model servisine gönderebilir ve hesap kotanızı kullanabilir.

## İlk bağlantı

1. `node -v` ile sürümün 24 veya üzeri olduğunu doğrulayın. nvm kullanıyorsanız önce `nvm use 24` çalıştırabilirsiniz. Oturum açmış ajanı aynı terminalde kullanabildiğinizi doğrulayın.
2. Artis App’i açıp komutu kopyalayın. Resmî sitede kararlı npm sürümü için `npx @galacean/artis-connect` kullanılır. Varsa `@beta`, `@alpha` ve `--app-url` seçeneklerini adres ve tırnak işaretleriyle birlikte koruyun.
3. Çalıştırma yerini tabloya göre seçin. Terminali açık bırakın, otomatik açılan sekmedeki siteyi doğrulayın ve tarayıcı istediğinde yerel ağ erişimine izin verin.

| Komut başlangıcı | Nerede çalıştırılır |
| --- | --- |
| `pnpm app:connect` | Artis kaynak deposunun kökünde. pnpm 10+ gerekir. İlk kullanımda `pnpm install --frozen-lockfile` çalıştırın. Eksik derleme çıktıları otomatik hazırlanır; genel bağlantı gerekmez. |
| `npx` | Depoyu klonlamadan veya Artis’i genel olarak kurmadan herhangi bir klasörde çalıştırın. İlk indirmeyi onaylamadan önce npm’in gösterdiği paket adını kontrol edin. |

Projede eski bir sürüm varsa boş bir klasör kullanın veya `npx @galacean/artis-connect@latest` ile kararlı sürümü seçin. Kendi sitenizde `--app-url` seçeneğini koruyun.

### npx olmadan bağlanma · `npx: command not found`

`node -v` en az 24 sürümünü gösteriyorsa ve `npm -v` bir sürüm numarası veriyorsa kopyaladığınız komutun yalnızca başındaki `npx` ifadesini `npm exec --` ile değiştirin. Resmî kararlı sürüm için aşağıdaki komutu çalıştırın.

```sh
npm exec -- @galacean/artis-connect
```

npm’in bağımsız değişkenleri Connect’e iletmesi için çift tireyi `--` koruyun. Ön sürümde veya kendi sitenizde sürüm etiketini, `--app-url` seçeneğini ve tırnak işaretleriyle birlikte tam adresi koruyun.

Node.js eskiyse veya npm yoksa [Node.js 24 veya üstünü yükleyin](https://nodejs.org/en/download), terminali yeniden açıp `node -v` ve `npx --version` komutlarını çalıştırın.

## Gerçek bir değişiklikle doğrulayın

Örnek konuşma ve tuval ana sayfada kalır. Demodaki düğme Studio’yu açar ve kendi isteğinizi yazabilirsiniz.

Yeni bir projeye görsel ekleyin. Ajanınızdan bu görseli tuvale ana görsel olarak yerleştirmesini ve yeşil renkte “Bahar” başlığını eklemesini isteyin. Sayfayı yenileyin ve görsel ile başlığı ayrı ayrı taşıyabildiğinizi doğrulayın.

[Görsel değiştirme onayını](../agent-proposals/) denemek için görsel ekleyip “Ana görseli ekteki görselle değiştir, konumu ve açıyı koru” deyin. Kabul edildiğinde katman sayısı değişmeden yeni görsel görünmeli; reddedildiğinde özgün görsel kalmalıdır.

## Projeleri saklama, yedekleme ve taşıma

Connect ilk açılışta veri klasörünü oluşturur. Terminalde `Project data directory` gerçek yolu gösterir. `--data-dir` seçeneği `ARTIS_CONNECT_DATA_DIR` değişkeninden önceliklidir. İkisi de ayarlanmamışsa CLI şu yolları kullanır.

- macOS · `~/Library/Application Support/Artis`
- Windows · `%LOCALAPPDATA%\Artis`
- Linux · `$XDG_DATA_HOME/artis`

Linux’ta `XDG_DATA_HOME` tanımlı değilse `~/.local/share/artis` kullanılır. npm önbelleğini temizlemek varsayılan klasördeki projeleri silmez.

Connect’i başlattığınız terminalde Ctrl+C tuşlarına basıp hizmetin durmasını bekleyin. Veri klasörünün tamamını güvenli bir yere kopyalayın. Geri yüklemek için yedeği yeni bir klasöre kopyalayın ve ilk komuta gerçek yolu kullanarak `--data-dir "/path/to/restored-copy"` ekleyin. Projeleri ve dosyaları kontrol edene kadar asıl klasörü saklayın.

### Connect verileri açamazsa

Connect desteklenen bir ön sürümün verilerini tanıdığında dizini ve proje sayısını gösterir. `y` girerseniz eski veriler aynı üst dizindeki bir yedeğe taşınır ve yolu terminalde gösterilir. Eski projeler yedekte kalır. İşlemi iptal edip verileri yerinde bırakmak için Enter veya Ctrl+C tuşlarına basın.

`--json` ile veya etkileşimsiz terminalde otomatik yedekleme yapılmaz. Ayrı denemek için `--data-dir "./artis-new"` ile yeni ve boş bir klasör seçin. Bilinmeyen sürümlerde güncellemeleri kontrol edin veya veriyi oluşturan sürümü kullanın. Yedek kimlik bilgileri içerebilir, güvenli bir yerde saklayın.

## Bağlantıyı kesme ve yeniden bağlanma

- **Proje görünmüyor**: Terminaldeki `Project data directory` bilgisini kontrol edip yeniden başlatırken aynı `--data-dir` değerini kullanın. Ctrl+C servisi durdurur ancak kayıtlı projeleri korur.
- **Sayfa açılmıyor**: Terminaldeki eşleştirme bağlantısını kullanın. Tek kullanımlıktır, 5 dakika sonra sona erer; paylaşmayın. Tarayıcı yetkisi varsayılan olarak 8 saattir ve servis durduğunda geçersiz olur. Yeni bağlantı için komutu tekrar çalıştırın.
- **Ajan bulunamıyor**: Yerel kurulumu ve oturumu kontrol edip Ayarlar → Modeller ve sağlayıcılar bölümünden yeniden algılayın.
