# Artis Geliştirici Sorun Giderme

Önce örnek yaşam döngüsünün geçerli olduğunu doğrulayın, ardından başarısız aşamayı belirlemek için belirtileri ve olayları kullanın. Tarayıcı kaynakları ve ana makine izinleri Artis'in kendisi dışında da başarısız olabilir.

## Hızlı Kontroller

1. Kapsayıcı bağlanmış ve oluşturma sırasında sıfır olmayan boyutlara sahip.
2. İçe aktarımlar `@galacean/artis` paket kökünden geliyor.
3. `run()` / `reproduce()`'yu eşzamanlı olarak çağırmayın; promise'leri bekleyin ve Command `completion`.
4. Kaynak URL'leri geçerli biçimler ve MIME türleri kullanarak geçerli sayfadan çapraz kaynak olarak erişilebilir.
5. Rotaları değiştirirken veya bağlantıyı kaldırırken `dispose()`'yu çağırın ve ana makine dinleyicilerini kaldırın.

## Kapsayıcı Boyutu Sorunları

Artis, başlatma sırasında kapsayıcı boyutlarını okur. Bağlanmamış bir kapsayıcı, yerleşimi yapılmamış bir üst öğe, `display: none` veya tanımsız bir üst yükseklik sıfır boyutlarla sonuçlanabilir.

- Oluşturmadan önce `container.getBoundingClientRect()`'yu kontrol edin.
- Üst öğelere açık boyutlar verin; gizli bir panel görünür hale geldiğinde görünüm alanını yeniden değerlendirin.
- Player iç bileşenlerini değiştirmek yerine genel görünüm alanı API'lerini kullanın.

## Takılan Yüklemeler veya Başarısız Sahne Geçişleri

Bir örnekte aynı anda yalnızca bir yükleme veya kurtarma işlemi ilerliyor olmalıdır. Önceki işlem sonuçlanmadan başka bir `run()` veya `reproduce()` başlatmayın. SceneArtis geçişi için `switchScene()` sonucunu ve `scene.loaded` / `artis.error` olaylarını inceleyin. Tamamlanmamış bir Player'ı düzenlemeye devam etmeyin.

## Görsel, Video, Yazı Tipi veya JSONScene Yükleme Hataları

Yanıt durumunu, yönlendirmeler sonrası CORS'u, MIME türlerini, yazı tipi biçimini ve JSONScene `dataPath` / kaynak havuzu referanslarını kontrol etmek için tarayıcının Ağ panelini kullanın. Başarısız bir ara durumun sunucu verilerinin üzerine yazmaması için son başarılı sürümü koruyun.

## Bir Komut Tamamlanıyor ancak Bir Varlık Hâlâ Başarısız Oluyor

Çözümlenmiş bir `completion`, her kaynağın yüklendiğini garanti etmez. Örneğin, `item.create` içindeki sıradan medya hataları çözümleme semantiğini korurken, gömülü bir Frame sahne derlemesi hâlâ reddedebilir. Tamamlandıktan sonra komutun `failure` / `failures`'sunu inceleyin. Bir toplu işlem erken reddedilirse, diğer kaynak görevleri hâlâ çalışıyor olabilir.

Ayrıntılar `code`, `stage`, `itemId`, `assetType` ve isteğe bağlı `status`, `statusText`, `resourceUrl` ve `requestUrl` içerebilir. Bunları HTTP hatalarını, orijinal kaynağı ve gerçek istek URL'sini ayırt etmek için kullanın. İçe aktarma başarısını yalnızca Promise durumundan çıkarsamayın. Oluşturma hataları ayrıca `item.errorCreate` yayar; bkz. [Events](../developer-events/).

## Geri Al/Yinele Çalışmıyor

Kalıcı yazmalar `artis.command.execute()` veya Command destekli `artis.operations` üzerinden yapılmalıdır. Store, Player, Items veya çalışma zamanı nesnelerine doğrudan yazmalar otomatik olarak History'ye girmez. Toplu eylemler için mevcut toplu işlem/Command mekanizmasını kullanın ve yalnızca eşzamansız kaynaklar tamamlandıktan sonra kaydedin.

## HTML Kart Etkileşimi veya Ekran Görüntüsü Sorunları

Kart Türünün kayıtlı olduğunu, ana makinenin kaplama `pointer-events`, `z-index` veya `transform`'yu geçersiz kılmadığını ve temizliğin yeniden oluşturma ve `dispose()` üzerinde çalıştığını doğrulayın. Ekran görüntüsü almadan önce oluşturma/yakalama promise'ini bekleyin. Dahili kaplama düğümlerini doğrudan taşımayın.

## WebGL Bağlam Kaybı

`renderer.contextlost` ve `renderer.contextrestored` olaylarını dinleyin. Kayıp sırasında Player'a bağlı yazmaları duraklatın ve bir kurtarma durumu gösterin. `await artis.recreate()` kullanıyorsanız, referansı döndürülen örnekle değiştirin ve ana makine dinleyicilerini yeniden bağlayın. Bir örnek `dispose()` sonrasında yeniden kullanılamaz.

## Yeniden Üretilebilir Bir Sorun Bildirin

Artis/Effects/Gizmo/tarayıcı sürümlerini, Artis veya SceneArtis modunu, kapsayıcı boyutlarını, kaynak URL türünü, ilgili olay sırasını ve son başarılı işlemi ekleyin. Minimal, temizlenmiş bir `ItemSchema` / JSONScene ekleyin; tam iş varlıklarını veya erişim belirteçlerini yüklemeyin.

## Agent ve İş Akışı Entegrasyonunu Teşhis Edin

| Belirti | Önce kontrol edin |
| --- | --- |
| Kayıtlı komut yok | `agentCallable` meta verileri ve kayıtlı yeteneklerle kesişimi |
| Geçerli teklif yürütülmüyor | Ana makine onayı, yürütme çağrısı ve geçerli oturum bağlaması |
| Yürütme eskimiş hale geliyor | Onay sırasındaki düzenlemeler ve paylaşılan sürüm değişiklikleri; bağlamı yenileyin |
| Tuval değişti ancak agent bekliyor | Eylemi yeniden yapmadan önce dayanıklı makbuz ve raporlama |
| Medya veya kullanıcı arayüzü kullanılamıyor | Bağımsız sağlayıcı, yetenekler, yetkilendirme, iş akışı/eser durumu |
| Yenilemeden sonra sorular veya sonuçlar kayboluyor | Kalıcı sorgular, olay yeniden oynatma, devam/giden kutusu |

Teşhis için sırlar veya hassas kullanıcı içeriği olmadan teklif/çalıştırma korelasyonunu kullanın. Sınırlar için [architecture](../developer-ai-native-architecture/) ve uygulama modülleri için [Studio integration](../developer-studio-integration/) bölümlerine bakın.
