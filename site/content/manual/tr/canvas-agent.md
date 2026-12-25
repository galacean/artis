# Canvas Bridge Entegrasyonu

Canvas Bridge, anlık görüntüler, abonelikler, teklif doğrulama ve yürütme için genel `@galacean/artis-agent-sdk` bağlantı katmanıdır. Bir ana bilgisayar örneği için [Kendi Ajanınızı Bağlayın](../developer-agent-integration/) veya ürün davranışı için [teklif incelemesi](../agent-proposals/) bölümlerine bakın.

## Giriş Noktaları ve Yaşam Döngüsü

| Giriş noktası | Amaç |
| --- | --- |
| `@galacean/artis-agent-sdk` | Bridge ve protokol için tarayıcı girişi |
| `@galacean/artis-agent-sdk/bridge` | Bridge API'si ve ilke türleri |
| `@galacean/artis-agent-sdk/protocol` | Artis çalışma zamanını yüklemeden JSON-güvenli DTO'lar ve ayrıştırıcılar |

Bridge oluşturmadan önce Artis’i çalıştırın. Değiştirme veya kaldırmada ana uygulama isteklerini iptal edin, abonelikleri kaldırın, `bridge.dispose()` çağırın ve son olarak Artis’i serbest bırakın. Eski oturumdan geciken önerilerin yeni tuvali etkilemesini önleyin.

| Yöntem | Amaç |
| --- | --- |
| `getSnapshot()` | Bir görev göndermeden önce mevcut bağlamı tekrar okuyun |
| `subscribe(listener)` | Belgeyi, seçimi, görünüm alanını ve kullanılabilirliği izleyin; bir abonelikten çıkma işlevi döndürür |
| `validate(proposal)` | Mevcut durumu ve ilkeyi kontrol edin, durum ve onay gereksinimlerini döndürün |
| `execute(proposal)` | Yeniden doğrulayın ve yürütün; ana bilgisayar onay arayüzünü göstermez |
| `locate(target)` | İlgili tuval hedeflerini bulun |
| `dispose()` | Bridge dinleyicilerini ve yaşam döngüsü kaynaklarını serbest bırakın |

## Önce Harici Girdiyi Ayrıştırın

Model/ağ sınırlarında `parseCanvasCommandProposal()` kullanın. Ayrıştırma hatalarını bildirin, denetlenmemiş yükleri yürütmeyin. Arka uç tüketicileri `parseCanvasSnapshot()` ve `parseCanvasCommandResult()`'yi de kullanabilir.

Doğrulama `valid/rejected/stale/unsupported` döndürür. Yalnızca `valid` yürütme kararına girer; `requiresConfirmation` doğru olduğunda kullanıcı onayı alın. Doğrulama, rıza oluşturmaz. Ayrıştırma, ret makbuzları ve yürütme için [ana bilgisayar döngüsü](../developer-agent-integration/) bölümüne bakın.

## Bağlam ve Yetenek Keşfi

Snapshot öğeleri, seçimi, görünümü, sürümü ve yetenekleri içerir; kısaltılabilir. `document.changed` deltaları birleştirilip debounce edilir; sürüm beklemeden önce ilerleyerek yeni düzenlemeleri korur. Seçim değişiklikleri belge sürümünü artırmaz.

`capabilities.commands`, kayıtlı Artis komutlarını ajan ilkesiyle kesiştirir. `atomicCommands`, `maxCommands`, salt okunur durum ve kaynak ilkesi yürütmeyi daha da kısıtlar. Her SDK komutunu koşulsuz olarak modele açığa çıkarmayın.

## İlke SDK'ya ve Ana Bilgisayara Aittir

`CommandAgentMetadata`, `agentCallable`, `risk`, `changesDocument`, `requiresConfirmation`, `argsSchema` ve `resolveTargetIds` tanımlar. Artis kayıt defteri komutları kaydeder, yürütür ve geri alır; ajan yetkilendirme ilkesini saklamaz.

`agentCommandMetadata` aracılığıyla özel meta veriler sağlayın; yerleşikleri `getBuiltInAgentCommandMetadata()` ile inceleyin. Varlık, kilitler ve salt okunur kontrollerin uygulanması için iç içe referanslar dahil her okuma/yazma hedefini çözümleyin. Model tarafından sağlanan risk, ana bilgisayar ilkesini zayıflatamaz. [Artis uzantıları](../developer-extensions/) bölümüne bakın.

Açık bir HTTPS alan adı izin listesi kullanın ve belirteçleri, çerezleri ve sırları argümanlardan hariç tutun. `allowedResourceDomains` kaynakları kısıtlar; sunucu yetkilendirmesinin veya varlık yaşam döngüsü yönetiminin yerini almaz.

## Makbuzlar, Eşzamanlılık ve Kurtarma

`baseCanvasRevision` uyuşmazsa `stale` döner. Güncel bağlamı okuyup yeni öneri isteyin. `execute()` yeniden doğrular; onay sırasındaki düzenlemeler yürütmeyi engelleyebilir. Eski öneriyi sürümünü değiştirerek zorlamayın.

Makbuzlar komut sonuçlarını, etkilenen öğeleri ve snapshot’ı içerir. Hata kalıcı değişiklik veya eksik geri alma bırakabilir. `persistent`, `documentDiff` ve `recovery` alanlarını inceleyin; `failed` hiçbir şey değişmedi demek değildir.

Makbuz önbelleğe alma sınırlıdır ve örneğe özeldir. Bir `proposalId`'yi farklı içerik için yeniden kullanmayın. Kalıcı tekilleştirme, kalıcılık ve sonuç raporlama ana bilgisayara aittir. Raporlama başarısız olursa, uygulanan bir değişikliği tekrarlamadan önce makbuzu yeniden deneyin.

Atomik planlar, tek bir geri alınabilir geçmiş işlemi olarak yalnızca 2–4 uygun eşzamanlı komutu destekler. Harici medya efektleri bunun dışındadır. Çok kullanıcılı ana bilgisayarlar paylaşılan sürümler ve koşullu işlemeler gerektirir; [mimari sınırlar](../developer-ai-native-architecture/) bölümüne bakın.

[Agent SDK API](../../api/agent-sdk/), [ajan öğreticisi](../developer-agent-integration/) ve [Studio uygulaması](../developer-studio-integration/) bölümlerini okuyun.
