# Element Editor Kullanıcı Arayüzünü Entegre Etme

`@galacean/design-system-ui`, React formları ve HTML önizlemeleri sağlar. `@galacean/design-system/element-editor`, çerçeveden bağımsız şemalar, alan bağlamaları ve düzenleme işlemleri sağlar. Seçim kapsamı, genel geçmiş, izinler ve belge kalıcılığı ana uygulamaya (host) aittir.

## İş Öğelerini Seçme

Düzenlenebilir alanları ve seçim kapsamını `ElementEditorSchema` ile tanımlayın; paketin yerleşik panelini değiştirmeye gerek yoktur. SVG öğeleri için örnek:

```tsx
import { useEffect, useState } from 'react'
import { SchemaElementEditor } from '@galacean/design-system-ui'
import type { ElementEditorSchema } from '@galacean/design-system/element-editor'
import type { Artis } from '@galacean/artis'

const schema: ElementEditorSchema = {
  id: 'my-svg-editor',
  selection: { namespace: 'svg', excludeSelector: 'defs, clipPath, mask, symbol, metadata' },
  sections: [{ title: 'Appearance', fields: [
    { key: 'fill', label: 'Fill', control: 'color', binding: { kind: 'style', property: 'fill' } },
    { key: 'strokeWidth', label: 'Stroke width', control: 'number', min: 0,
      binding: { kind: 'attribute', name: 'stroke-width' } },
  ] }],
}

export function SvgEditor ({ artis, cardId }: { artis: Artis; cardId: string }) {
  const [element, setElement] = useState<Element | null>(null)
  useEffect(() => {
    const targeting = artis.htmlCard.elementTargeting
    const off = targeting.on('selectionchange', selection => setElement(selection?.element ?? null))
    const entered = targeting.enter(cardId, { ...schema.selection, selectableRoot: 'body' })
    if (!entered) off()
    return () => { off(); if (entered) targeting.exit() }
  }, [artis, cardId])
  return <SchemaElementEditor schema={schema} element={element} />
}
```

Seçim kuralları iframe tıklamalarına/üzerine gelmelere, ana uygulama isabet testine, programatik `select()` çağrılarına ve döndürülen mesaj doğrulamasına tutarlı biçimde uygulanır. Bir kartın kurallarının güncellenmesi, o kartın seçim oturumunu yeniden oluşturur. HTML ve SVG iş akışlarına açık ad alanları verin ve dahil etme/hariç tutma seçicilerini belirtin.

## Alanlar ve Bağlamalar

Alanlar `key`, `label`, `control` ve `binding` ile birlikte `options`, `min/max/step`, `defaultValue`, `validate` ve `visibleWhen` bildirebilir.

| Bağlama | Davranış |
| --- | --- |
| `{ kind: 'style', property }` | Yazar tarafından belirlenen veya hesaplanan CSS'i okur/yazar; Tailwind bir değeri ifade edemediğinde satır içi CSS'e geri dönebilir |
| `{ kind: 'attribute', name }` | Tam özniteliği okur/yazar ve büyük/küçük harf durumunu korur; `null` veya boş bir dize özniteliği kaldırır |
| `{ kind: 'text' }` | Yaprak metni düzenler; yapıyı korumak için alt öğeler mevcut olduğunda yazma işlemlerini reddeder |
| `{ kind: 'handler', name }` | Ana uygulamada kayıtlı bir `ElementEditorFieldHandler` öğesine devreder |

Birimsiz değerler için `number`, CSS uzunlukları için `length` kullanın. Bir `length` alanı birimleri, ön ayarları ve özel bir varsayılanı tanımlayabilir; `auto` gibi anahtar sözcükler birim değil, ön ayardır. `calc()`, `var()` ve güvenli biçimde ayrıştırılamayan değerleri sessizce üzerine yazmak yerine koruyun.

Token önerisini yalnızca tam eşleşme için gösterin. Bir Token, sabit değer veya ayrık değeri yalnızca kullanıcı açıkça seçtikten sonra yazın. `tailwindClassToken` ve `detachToken` gibi düzenleme niyetini işlem üzerinden iletin; yalnızca nihai CSS değerini göndermeyin.

## Geçmiş ve Kalıcılık

`SchemaElementEditor` varsayılan olarak yerel geri alma, yineleme ve sıfırlama sağlar. Ana uygulama genelinde geçmiş için `onMutation(mutation)` geçirin ve ana uygulamanın `undo/redo` çağırmasına izin verin; yerel denetimleri gizlemek için `showActions={false}` ayarlayın. `changed` false olduğunda yeni bir geçmiş girdisi kaydetmeyin.

Basit akışlar için bir `schema` ve `element` geçirin. Bir oturumu seçim değişiklikleri veya panel kaldırılmaları arasında korumak için ana uygulamanın `createElementEditorSession()` oluşturmasına ve önbelleğe almasına izin verin; her render'da yeni bir oturum oluşturmayın. Oturum boyunca şemayı sabit tutun ve alanlar veya seçim kuralları değiştiğinde `schema.id` / `sessionKey` değerlerini açıkça değiştirin.

Kalıcılık ana uygulamaya aittir. HTML belgeleri için yalnızca form değerlerini kaydetmek SVG/DOM ağacını kaybettireceğinden, tam kurallı belgeyi serileştirin. Zaman uyumsuz yazı tipi yüklemesinden döndürülen geri alma/yineleme işlemlerini ana uygulama işlemine dahil edin.

## Özel Denetimler ve Yazı Tipleri

Karmaşık alanlar için `ElementEditorFieldHandler` kaydedin. Özel denetimler `renderField()` kullanır ve geçmiş grubunu kapatmak için sürekli sürükleme/giriş sonrasında `onInteractionEnd()` çağırır.

`HtmlElementQuickEditPanel` içindeki `renderField`, normal stil satırının denetimini değiştirir; `getFieldOptions` yer tutucu metni, satır içi opaklığın salt okunur durumunu ve iptal geri çağrısını ayarlar. `ElementEditorFieldControl` içindeki `dropdown`, seçim alanlarında açılır listeyi etkinleştirir; `opacityInputReadOnly`, renk alanının satır içi opaklık girdisini salt okunur yapar.

Yazı tipi seçenekleri ana uygulama yazı tipi kitaplıklarından ve sistem yazı tiplerinden gelir. Web yazı tiplerini yüklemek için ana uygulamanın `resolveStylesheets` ile birlikte `prepareElementFont()` kullanın. Stilleri yalnızca başarılı yüklemeden sonra uygulayın; başarısızlık durumunda yeni eklenen stil sayfalarını kaldırın ve özgün değeri koruyun. Yazı tipi URL'lerini, proxy'leri ve kalıcılığı ana uygulama yapılandırır; SDK iş alan adlarını içermez.

## Entegrasyon Kontrol Listesi

- HTML/SVG seçim kapsamları yalıtılmıştır ve işaretçi seçimi programatik `select()` ile eşleşir.
- Formu açmak, varsayılanları okumak ve öğeler arasında geçiş yapmak DOM'a yazmaz.
- Düzenlemeler, toplu işlemler, geri alma/yineleme ve sıfırlama değerleri ve Token bağlamalarını geri yükler.
- İlgisiz öznitelikler korunur ve metin yazma işlemleri alt öğeleri olan öğelerin yerini alamaz.
- Tam belgeyi kaydedip yeniden açtıktan sonra düğüm ağacı, öznitelikler ve stiller bozulmadan kalır.
