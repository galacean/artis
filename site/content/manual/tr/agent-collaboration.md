# Artis ve Agent entegrasyonu: Genel bakış

Agent, mevcut tuvali ve açıklamanızı dikkate alarak yaratıcı öneriler sunabilir. Tuval kurallarını atlayarak içeriği doğrudan değiştirmez: ana uygulama, işlemin desteklenip desteklenmediğini, hedefin geçerli olup olmadığını ve onayınızın gerekip gerekmediğini kontrol eder.

## İş birliği süreci

Artis tuvali sağlar; ana uygulama Agent'ı bağlar ve mevcut yaratım bağlamını sunar. Agent hedeflerinize göre önerilerde bulunur; ana uygulama bunları doğrular ve yürütme politikasına göre işler. Agent Studio, doğrulamadan geçen ve onay gerektirmeyen önerileri otomatik olarak uygular; onay gerektiren öneriler, sizin uygulamanızı veya reddetmenizi bekler. Sıradan soru ve cevaplar tuvali otomatik olarak değiştirmez.

Önce hedefinizi ve gerekli bağlamı belirtin, ardından çalışma ve değişiklik durumunu izleyin, istendiğinde hedefleri ve riskleri onaylayın ve son olarak tuvaldeki gerçek sonucu kontrol edin. Önce yönü tartışmak veya üretim planını onaylamak için [yaratıcı danışma ve onay](../studio-creative/) bölümünü kullanın; eksiksiz bir görev için [fikirden teslimata uygulamalı örneğe](../studio-quickstart/) bakın.

## Konulara göre okuma

- [Tuval bağlamı ve sohbet](../agent-context/)
- [Önerileri inceleme ve uygulama](../agent-proposals/)
- [Sürüm değişiklikleri ve onay sınırları](../agent-safety/)

Artis kendi başına Agent'a bağımlı değildir; Canvas Bridge API'si ve politika yapılandırması için [geliştirici referansına](../canvas-agent/) bakın.
