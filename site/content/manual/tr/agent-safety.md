# Tuval Değişiklikleri ve Onay

Bir öneri, oluşturulduğu tuval revizyonuna bağlıdır. Bu revizyon değiştiğinde öneri geçersiz hale gelir ve daha yeni düzenlemelerin üzerine yazılmasını önlemek için en güncel tuvalden yeniden oluşturulmalıdır.

## Tuval Değişikliklerinden Sonra Öneriler

Bir öneri oluşturulduktan sonra siz veya başka bir işlem tuvali düzenlerse, mevcut sonucu inceleyin. Arayüz önerinin geçersiz olduğunu veya tuval revizyonunun artık eşleşmediğini belirtiyorsa eski öneriyi yeniden uygulamayın. Aracıdan mevcut tuvalden yeni bir öneri oluşturmasını isteyin.

Tuval revizyonu, daha yeni düzenlemelerin eski bir öneri tarafından üzerine yazılmasını önler. Tuval değişti durumu gördüğünüzde hangi düzenlemelerin zaten mevcut olduğunu doğrulayın, ardından kalan değişikliği yeniden talep edin. Revizyon denetimini atlayarak eski bir öneriyi çalıştırmaya zorlamayın.

## Yüksek Riskli İşlemler

Silme işlemi hedef öğeleri kaldırır, değiştirme işlemi hedef içeriğin üzerine yazar ve toplu değişiklikler birden fazla öğeye uygulanır. İşlem hedeflerini ve etkisini kontrol edin, ardından ana ürünün onay istemini izleyin. Emin değilseniz öneriyi reddedin veya kapsamını daraltın.

Geri alınması zor değişiklikler için daha küçük öneriler isteyin ve her birinden sonra tuvali inceleyin. Bir onay birden fazla hedef listeliyorsa karar vermeden önce her hedefi kontrol edin.

## Aracı Çalışırken

Agent Studio, tuval işlemlerini uygularken geçerli penceredeki düzenleme denetimlerini kilitler. Diğer işbirliği yapan pencereler proje tuvalini yine de değiştirebilir. Öneri işlemeleri paylaşılan tuval sürümünü ve içeriğini denetler; bunlar değişirse yeni bir öneri istemeden önce senkronize edin ve sonucu inceleyin. Yeniden düzenleme yapmadan önce yürütmenin tamamlanmasını bekleyin ve bir hata sonrasında kısmi değişiklik olup olmadığını kontrol edin. Entegre ana ürünler kendi kilitleme politikalarını tanımlar.

Agent Studio, bir görev çalışırken mesajları ve etkinliği korur. Aracı bir tuval komutu sonucunu beklerken veya bir öneriyi uygularken proje ya da konuşma geçişini engeller. Çalıştırmayı tamamlayın veya durdurun, ardından geçiş yapıp tuvali inceleyin.

## Gereksinimler ve Tuval Onayı Ayrı Kapsamlara Sahiptir

Gereksinim onayı üretim planını kapsar; rastgele tuval düzenlemelerine izin vermez. Tuval işlemlerinin kendi politikası ve onay gereksinimleri vardır. Oluşturulan çıktılar yine de açık ekleme veya sürüm değiştirme gerektirebilir. Bkz. [Yaratıcı Danışmanlık ve Onay](../studio-creative/).

İzinleri ve risk düzeylerini ana ürün belirler; bir aracının metni ürün onayının yerini alamaz. Geliştirici entegrasyonu için bkz. [Canvas Bridge Entegrasyonu](../canvas-agent/).
