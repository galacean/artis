# Artis Klavye Kısayollarını Yapılandırma

Artis, tuş kombinasyonlarını Komutlara veya özel işleyicilere eşleyen `artis.keybinding` sunar. Komutlar Geçmiş'e girebilir. İşleyiciler, geri al/yinele ve düzenleme modundan çıkma gibi komut olmayan eylemler veya çalışma zamanı bağlamı gerektiren eylemler için uygundur.

## Yerleşik Kısayollar

Varsayılan profil `default`'dir. `Cmd` platformdan bağımsızdır: macOS'ta `metaKey` ile, Windows/Linux'ta `ctrlKey` ile eşleşir.

| Komut | Varsayılan kısayol | Eylem |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | Geri al / yinele |
| `item.delete` | `Delete` | Seçili öğeleri sil |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | Grupla / grubu çöz |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | Hizala |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | Yatay / dikey ortala |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | Yatay / dikey dağıt |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | Öne getir / arkaya gönder |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | Bir katman ileri / geri taşı |
| `selection.all` | `Cmd+A` | Tümünü seç |
| `state.exitToMove` | `Esc` | Move için geçerli State'ten çık |
| `text.exit` | Metin düzenlenirken `Esc` | Metin düzenlemeden çık |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | Yakınlaştır / uzaklaştır |
| `viewport.resetZoom` | `Cmd+0` | Yakınlaştırmayı sıfırla |
| `viewport.fit` | `Cmd+Shift+0` | Görünüm alanına sığdır |

`Esc`, birbirini dışlayan kapsamlarda yeniden kullanılabilir: metin düzenleme dışında Move'a çıkar ve metin düzenlenirken metin düzenlemeden çıkar. Bir textarea/input odaklandığında, `global` bağlamaları atlanır ve yalnızca `editing` bağlamalarına izin verilir.

## Bağlama Kaydetme ve Yönetme

Bir `commandId` veya `handler` kaydedin:

```ts
artis.keybinding.register({
  id: 'vendor.panRight',
  combo: { key: 'arrowright', alt: true },
  commandId: 'viewport.move',
  args: { deltaX: 16, deltaY: 0 },
})

artis.keybinding.register({
  id: 'vendor.save',
  combo: { key: 's', ctrl: true },
  handler: () => saveCurrentScene(),
  label: 'Save',
})

artis.keybinding.setKey('item.delete', { key: 'x', ctrl: true })
artis.keybinding.disable('item.delete')
artis.keybinding.enable('item.delete')
artis.keybinding.unregister('vendor.save')
```

Yerleşik bir komut seçmek, `args` için tamamlama ve tür denetimini etkinleştirir. Komut boş bir nesneyi kabul ettiğinde `args` öğesini atlayın. Bir bağlamayı ayrı olarak bildirirken komutun parametre türlerini korumak için `KeyBindingSpec<'viewport.move'>` kullanın.

Yerleşik bir bağlamanın kaydını silmek onu devre dışı bırakır, silmez; özel bağlamalar kaldırılır. `getAll()`, etkin profil için bağlamaları okur. `on()`, kayıt, tuş değişiklikleri, etkin durum ve profil değişikliklerine abone olur ve bir abonelikten çıkma işlevi döndürür.

## Çakışmalar ve Profiller

- `register` / `setKey`, aynı kapsamda başka bir kimlik aynı kombinasyonu kullandığında `DuplicateComboError` fırlatır.
- Farklı kapsamlar, Escape gibi birbirini dışlayan durumlar için bir kombinasyonu yeniden kullanabilir.
- `force` geçersiz kılma yoktur; önce mevcut sahibin kaydını silin veya değiştirin.
- Özel profiller için `saveProfile(id)`, `switchProfile(id)` ve `deleteProfile(id)` kullanın. `default` profili silinemez.

Tuş geçersiz kılmaları ve devre dışı durumları localStorage'da saklanır; etkin profil ayrı olarak saklanır. Gizlilik modu veya SSR dahil localStorage olmayan ortamlar bellek içi depolamaya geri döner. İşleyiciler ve komut kimlikleri kalıcı olarak saklanmaz; `pauseAll()` yalnızca çalışma zamanındadır. `artis.keybinding` şu anda `LocalStorageKeyBindingStore` kullanır ve genel bir özel depo enjeksiyon noktası yoktur.

Klavye olayları çalışma zamanı `Control` öğesinden gelir. Eşleşen bir bağlama olayı kabul eder, böylece olay Gizmo'lara da iletilmez; eşleşmeyen bir olay özgün yolu izler (örneğin, kaydırmak için boşluk tuşu).

Eksiksiz `KeyBindingStore` ve bağlama türleri için [Artis API başvurusu](../../api/artis/) bölümüne bakın.
