# Eğitim: Bir Fikirden Teslim Edilebilir Ürüne

Luma yaratıcı atölyesi için düzenlenebilir bir afiş ve kayıt prototipi hazırlayın. Düzenlenmeye devam edilebilen web sayfası kaynak kodu teslim etmek için [dosya çalışması örneğine](../studio-file-works/) bakın.

## 1. Çalışma Alanını Hazırlayın

[Çalışma alanında](../studio-workspace/) sohbet modeli ve görsel hizmeti ayrı yapılandırılır. Görsel hizmeti yoksa alıştırmayı yerel bir görselle tamamlayabilirsiniz. API key bilgisini yalnızca ayarlara girin.

## 2. Bir Proje Oluşturun ve Bir Yön Tartışın

Önce Agent'ın tasarım yönünü belirlemesini sağlayın.

```text
为 Luma 创作工作坊设计一张竖版活动海报。
主题是“把灵感变成作品”，面向初次尝试 AI 创作的人。
先讨论视觉方向，用问题卡确认缺少的关键需求，再生成素材。
标题和说明文字需要在画布上单独编辑。
```

Ana görsel, başlık ve açıklama üç ayrı öğe olmalıdır. Metin bitmap'e işlendiğinde ayrı bir metin katmanı olarak düzenlenemez.

## 3. Gereksinimleri Tamamlayın ve Onaylayın

Örneğin üstte başlık alanı bulunan, içinde metin olmayan parlak dikey bir ana görsel isteyin. Üretmeden önce miktarı ve korunması gereken metni kontrol edin. Gereksinimler açıksa Agent doğrudan çalışabilir; önce [planı incelemek](../studio-creative/) istiyorsanız isteğinizde belirtin.

![Görsel seçenekleri, özel yanıtlar ve onay denetimli soru kartı](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Görsel seçenekleri, özel yanıtlar ve onay denetimli soru kartı

## 4. Düzenlenebilir Bir Kompozisyon Oluşturun

Üretimden sonra materyal kartını ve tuvali kontrol edin. Ana görsel zaten tuvaldeyse tekrar eklemeyin; henüz eklenmediyse görseli tuvale sürükleyin. Üretimin başarılı olması, tuvale eklenmesi ve kaydedilmesi üç ayrı durumdur.

Başlığı ve açıklamayı ana görselin üzerine yerleştirin. Metin görselin arkasında kalıyorsa [katman sırasını](../canvas-editing/) kontrol edin.

![Üretilen görsel sonuç kartı ve sonraki işlemler](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/sXeGS528tVMAAAAAQZAAAAgADuimAQFr/original)

> Üretilen görsel sonuç kartı ve sonraki işlemler

![İngilizce tuvalde üretilmiş poster](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/cWnDTaEKoTAAAAAAQWAAAAgADuimAQFr/original)

> İngilizce tuvalde üretilmiş poster

Ayrı seçim kutusu ve metin araç çubuğu bağımsız düzenlenebilir metni gösterir; ana görsel bitmap olarak kalır. Dışa aktarmadan katman sırasını ve okunurluğu kontrol edin.

Değişiklik kapsamını sınırlamak için başlığı referans olarak Agent'a gönderin.

```text
把引用的标题向上移动一点，并提高字号。
保持主图、背景和说明文字不变。
```

Onay gerektirmeyen değişiklikler otomatik uygulanır. [İnceleme](../agent-proposals/) gerektiğinde önerinin yalnızca başlığı etkilediğini kontrol edin.

Bir görseli seçim araç çubuğundan kırpın. Genişletme uyumlu bir görsel hizmeti gerektirir; önce yapılandırılmış yeteneği ve genişletme alanını gözden geçirin. Bir canvas düzenlemesini geri almak, gönderilmiş bir oluşturma isteğini geri almaz. Bkz. [Medya Oluşturma ve Yeniden Kullanma](../studio-media/).

## 5. Eşitlemeyi Kontrol Edin ve Posteri Dışa Aktarın

Birden fazla pencere tuval içeriğini paylaşır; seçimler, yakınlaştırma ve geri alma geçmişi bağımsızdır.

Kapatmadan veya yenilemeden önce başlık çubuğunun kaydetme durumunu kontrol edin. Yeniden bağlanma veya kaydetme başarısız olursa sayfayı açık tutun ve sorunu çözün; yenileme, eşitlenmemiş düzenlemeleri koruyamaz.

Teslim edilecek içeriği seçin ve Seçimi Dışa Aktar'ı açın. Bir görsel formatı ve boyutları seçin; görselleri uygun şekilde ayrı ayrı veya birlikte dışa aktarın. Netliği ve kompozisyonu kontrol etmek için indirileni açın. Kaydetme, düzenlenebilir proje durumunu korur; dışa aktarma bir teslim dosyası oluşturur. Bkz. [Kaydetme, Kurtarma ve Dışa Aktarma](../studio-delivery/).

## 6. Bir Etkinlik Kayıt Prototipi Oluşturun

Aynı projede yeni bir konuşma başlatın ve gereksinimleri genel agent ile tartışın:

```text
为 Luma 创作工作坊制作桌面端报名页面，包含活动介绍、课程安排和报名表单。
先确认设计方向与图片策略，再生成交互原型。
表单仅用于演示，不连接真实报名服务。
```

UI tasarımı tercihlerinde hedef cihazı ve tasarım yönergesini belirtebilirsiniz. Varsayılan görünüm alanı masaüstünde 1440×900, telefonda 390×844'tür.

Yerleşimi ve etkileşimleri önizleyip eserin tuvale eklenip eklenmediğini kontrol edin. Başka tasarım için prototipi referans verin, değişiklikleri açıklayın ve güncelleme ya da ayrı alternatif belirtin. Adları ve sürüm menülerini kontrol edin. Geçmişi önizlemek tuvalde bağlı sürümü değiştirmez.

![Prototip, masaüstü ve tasarım sistemi için UI Design denetimleri](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pDSETYLJ5NsAAAAAQEAAAAgADuimAQFr/original)

> Prototip, masaüstü ve tasarım sistemi için UI Design denetimleri

![Yerleşik tasarım sistemleri ve Artis Standard önizlemesi](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/IRFTT6K0SykAAAAAQJAAAAgADuimAQFr/original)

> Yerleşik tasarım sistemleri ve Artis Standard önizlemesi

![Tuvalde gösterilen kayıt prototipi](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/PhOBSpMHDV4AAAAAQXAAAAgADuimAQFr/original)

> Tuvalde gösterilen kayıt prototipi

![v1 ve Tuvale eklendi durumunu gösteren eser kartı](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/idcUQKXBJtUAAAAAQHAAAAgADuimAQFr/original)

> v1 ve Tuvale eklendi durumunu gösteren eser kartı

HTML veya ZIP dışa aktarın ve açılan sayfayı ve varlıkları kontrol edin. Gösterim etkileşimleri, bağlı bir iş arka ucu anlamına gelmez. Diğer çıktı türleri için bkz. [UI Prototipleri, Görseller ve Tasarım Sistemleri](../studio-ui-design/).

![Seçimi dışa aktarmadaki HTML prototip seçenekleri](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pH1tQKk_Kq8AAAAAQNAAAAgADuimAQFr/original)

> Seçimi dışa aktarmadaki HTML prototip seçenekleri

[Yaratıcı danışma](../studio-creative/) veya [birden çok pencere](../studio-collaboration/) ile devam edin ya da [SSS](../faq/)'ye başvurun.
