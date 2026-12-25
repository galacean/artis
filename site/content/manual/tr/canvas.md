# Canvas Kavramları ve Modları

Artis, yaratıcı ürünler için etkileşimli bir tarayıcı canvas'ı sunar. Öğeleri düzenlemek ve düzenlemeleri gözden geçirmek için kullanın. Agent Studio, bu kılavuzda açıklanan kontrolleri sağlar; entegre ana bilgisayarlar kendi araç çubuklarını, özellik panellerini, kaydetme kontrollerini ve dışa aktarma seçeneklerini tanımlar. [Bir Kompozisyonu Düzenleme ve Yerleştirme](../canvas-editing/) bölümünü izlemeden önce ürününüzün sunduğu modu ve araçları belirleyin.

## Canvas, Görüntü Alanı ve Öğeler

- **Tuval**, yaratıcı içeriğin düzenlendiği alandır.
- **Görünüm alanı**, tuvalin hangi bölümünün hangi ölçekte göründüğünü belirler; yakınlaştırma ve kaydırma yalnızca görüntüleme biçimini değiştirir.
- **Öğe**, metin, görsel, video, animasyon veya kapsayıcı gibi düzenlenebilir bir nesnedir. Türü ve özellikleri mevcut moda ve ana ürüne bağlıdır.

## Yaygın Öğe Türleri

- **Metin**: Başlıklar, açıklamalar ve diğer metinler. Agent Studio yazı tipi, boyut, kalınlık, hizalama, renk ve dış çizgi kontrolleri sağlar; entegre ana bilgisayarlar kendi metin özelliklerini tanımlar.
- **Görseller ve video**: Konumlandırılabilen bağımsız canvas öğeleri. Agent Studio görsel kırpmayı destekler ve desteklenen canvas öğelerini dışa aktarır; entegre ana bilgisayarlar kendi içe aktarma, düzenleme ve dışa aktarma kapsamlarını tanımlar.
- **Çerçeveler, gruplar ve kartlar**: Öğeleri düzenler veya prototipler ve tasarım sistemleri gibi yapıtları barındırır. Bazı eylemler yalnızca bağlam menüsünde görünür.
- **Efektler**: Statik görsellerden farklı önizleme ve dışa aktarma davranışına sahip Galacean Effects içeriği. Agent Studio efektleri önizler ve tek bir efekti JSON olarak dışa aktarır.

Bir öğe seçildiğinde araç çubuğu öğenin türüne ve seçili öğe sayısına göre değişir. Bir işlem görünmüyorsa tuvalin hazır olduğunu, seçim türünün desteklendiğini ve Agent tarafından geçici olarak kilitlenmediğini kontrol edin.

## GIF Görselleri

Artis görsel kaynaklarında GIF çözümlemeyi ve tuvalde oynatmayı destekler; GIF yerleşimde bir görsel öğesi olarak kalır. Oynatma, kaynağın kare gecikmelerini ve döngü bilgisini izler; statik ekran görüntüleri ve PNG, JPEG, WebP dışa aktarımları animasyonu korumaz. Studio'da dosya sohbete eklenebilir; Agent'ın dosyayı okuyabilmesi veya görseli anlayabilmesi dosya erişimine ve görsel yeteneklerine bağlıdır. Bkz. [ekler ve tuval öğesi referansları](../studio-chat/).

## Artis ve SceneArtis

- **Artis**, iş öğesi verileriyle çalışır ve posterler, beyaz tahtalar, kartlar ve varlık kompozisyonları gibi düzenleme deneyimlerine uygundur.
- **SceneArtis**, Galacean Effects sahne verileriyle çalışır ve birden fazla sahneyi, görüntü alanı boyutlarını ve animasyon önizlemelerini destekleyebilir.

Artis ve SceneArtis ayrı canvas modlarıdır. Entegre bir ürün, entegrasyon sırasında modunu ve sunduğu araçları seçer. SceneArtis sahne ve animasyon özellikleri, Artis iş öğesi modunun genel kontrolleri değildir.

| İçerik türü | Mod | Onayla |
| --- | --- | --- |
| Metin, görseller ve iş öğelerinden oluşan bir kompozisyon | Artis | Ana bilgisayar, ihtiyacınız olan öğe türlerini ve düzenleme özelliklerini sunar |
| Mevcut bir Galacean Effects sahnesi | SceneArtis | Sahne, görüntü alanı ve oynatma kontrolleri kullanılabilir |

Bu tablo modları açıklar; kullanıcıların her ana bilgisayarda çalışma zamanı modlarını değiştirebileceği anlamına gelmez.

## Galacean Effects ve Artis

Galacean Effects, temel gerçek zamanlı oluşturma ve sahne çalışma zamanını sağlar. Artis, bunun üzerine yaratıcıya yönelik öğe düzenleme, seçim, görüntü alanı ve geçmiş yetenekleri oluşturur. Yaratıcılar, ana bilgisayar ürün arayüzü aracılığıyla düzenleme yapar. Sahne verileri veya entegrasyon ayrıntıları için [geliştirici referansına](../canvas-agent/) ve API belgelerine bakın.

![Tuval çalışma zamanı katmanları](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/L0n1QZmxf9kAAAAAQCAAAAgADuimAQFr/original)

> Tuval çalışma zamanı katmanları

## Agent Studio'da Canvas Kullanımı

Agent Studio canvas'ı, bir proje çalışma alanında ajan konuşmasının yanında yer alır. Canvas hazır olduğunda:

1. Bir öğe seçmek için sol araç çubuğundaki **Seç**'i kullanın; görüntü alanını taşımak için **El**'e geçin.
2. Bir çerçeve veya metin oluşturmak için sol araçları kullanın ya da görsel, video veya efekt yüklemek için **Ekle**'yi açın.
3. Düzenleme, gruplama, sıralama, sohbete ekleme veya dışa aktarma için bir öğe seçerek kayan araç çubuğunu ya da bağlam menüsünü kullanın.
4. Geri al, yinele, yakınlaştır, canvas'ı sığdır, seçimi odakla veya otomatik düzen çalıştır için üst kontrolleri kullanın.

Bazı eylemler yalnızca belirli öğeler veya seçimler için görünür. Bir ajan öneri uygularken canvas geçici olarak kilitlenir; bitmesini bekleyin ve devam etmeden önce sonucu inceleyin.

## Sonraki Adımlar

- [Bir Kompozisyonu Düzenleme ve Yerleştirme](../canvas-editing/)
- [Görüntü Alanı, Geçmiş ve Kısayollar](../canvas-viewport/)
- [Sahneler ve Önizleme](../canvas-scenes/)
