# Налаштування сполучень клавіш Artis

Artis надає `artis.keybinding`, який зіставляє комбінації клавіш із Commands або користувацькими обробниками. Commands можуть потрапляти до History. Обробники підходять для дій, що не є командами, як-от undo/redo та вихід із режиму редагування, або для дій, яким потрібен контекст виконання.

## Вбудовані сполучення клавіш

Типовий профіль — `default`. `Cmd` не залежить від платформи: він відповідає `metaKey` на macOS і `ctrlKey` на Windows/Linux.

| Command | Типове сполучення | Дія |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | Undo / redo |
| `item.delete` | `Delete` | Видалити вибрані елементи |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | Групувати / розгрупувати |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | Вирівняти |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | Центрувати по горизонталі / вертикалі |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | Розподілити по горизонталі / вертикалі |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | Перемістити на передній план / на задній план |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | Перемістити вперед / назад на один шар |
| `selection.all` | `Cmd+A` | Вибрати все |
| `state.exitToMove` | `Esc` | Вийти з поточного State до Move |
| `text.exit` | `Esc` під час редагування тексту | Вийти з редагування тексту |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | Збільшити / зменшити масштаб |
| `viewport.resetZoom` | `Cmd+0` | Скинути масштаб |
| `viewport.fit` | `Cmd+Shift+0` | Вписати в області перегляду |

`Esc` можна повторно використовувати у взаємовиключних областях: поза редагуванням тексту він виходить до Move, а під час редагування — виходить із редагування тексту. Коли у фокусі перебуває textarea/input, сполучення `global` пропускаються, і дозволені лише сполучення `editing`.

## Реєстрація та керування прив'язками

Зареєструйте або `commandId`, або `handler`:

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

Вибір вбудованої команди вмикає автодоповнення та перевірку типів для її `args`. Пропустіть `args`, якщо команда приймає порожній об'єкт. Використовуйте `KeyBindingSpec<'viewport.move'>`, щоб зберегти типи параметрів команди під час окремого оголошення прив'язки.

Скасування реєстрації вбудованої прив'язки вимикає її, а не видаляє; користувацькі прив'язки видаляються. `getAll()` читає прив'язки для активного профілю. `on()` підписується на реєстрацію, зміни клавіш, стан увімкнення та зміни профілю й повертає функцію скасування підписки.

## Конфлікти та профілі

- `register` / `setKey` викидає `DuplicateComboError`, коли інший ID використовує ту саму комбінацію в тій самій області.
- Різні області можуть повторно використовувати комбінацію для взаємовиключних станів, як-от Escape.
- Немає перевизначення `force`; спершу скасуйте реєстрацію або змініть поточного власника.
- Використовуйте `saveProfile(id)`, `switchProfile(id)` і `deleteProfile(id)` для користувацьких профілів. Профіль `default` не можна видалити.

Перевизначення клавіш і стани вимкнення зберігаються в localStorage; активний профіль зберігається окремо. Середовища без localStorage, зокрема режим приватності або SSR, переходять на зберігання в пам'яті. Обробники та ID команд не зберігаються; `pauseAll()` існує лише під час виконання. `artis.keybinding` наразі використовує `LocalStorageKeyBindingStore` і не має публічної точки впровадження користувацького сховища.

Події клавіатури надходять із середовища виконання `Control`. Зіставлена прив'язка приймає подію, тож її не буде додатково передано до Gizmos; незіставлена подія проходить початковим шляхом (наприклад, space-to-pan).

Повні типи `KeyBindingStore` і прив'язок див. у [довідці API Artis](../../api/artis/).
