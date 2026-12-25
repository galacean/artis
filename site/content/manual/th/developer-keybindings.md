# กำหนดค่าคีย์ลัดของ Artis

Artis เปิดเผย `artis.keybinding` ซึ่งแมปชุดคีย์ผสมไปยัง Commands หรือตัวจัดการที่กำหนดเอง Commands สามารถเข้าสู่ History ได้ ตัวจัดการเหมาะสำหรับการกระทำที่ไม่ใช่คำสั่ง เช่น undo/redo และการออกจากโหมดแก้ไข หรือการกระทำที่ต้องใช้บริบทขณะรันไทม์

## คีย์ลัดในตัว

โปรไฟล์เริ่มต้นคือ `default` `Cmd` ไม่ขึ้นกับแพลตฟอร์ม: จะจับคู่ `metaKey` บน macOS และ `ctrlKey` บน Windows/Linux

| Command | คีย์ลัดเริ่มต้น | การกระทำ |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | Undo / redo |
| `item.delete` | `Delete` | ลบรายการที่เลือก |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | จัดกลุ่ม / ยกเลิกการจัดกลุ่ม |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | จัดแนว |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | จัดกึ่งกลางแนวนอน / แนวตั้ง |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | กระจายแนวนอน / แนวตั้ง |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | นำไปไว้ด้านหน้า / ส่งไปไว้ด้านหลัง |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | เลื่อนไปข้างหน้า / ถอยหลังหนึ่งเลเยอร์ |
| `selection.all` | `Cmd+A` | เลือกทั้งหมด |
| `state.exitToMove` | `Esc` | ออกจาก State ปัจจุบันเพื่อไปยัง Move |
| `text.exit` | `Esc` ขณะแก้ไขข้อความ | ออกจากโหมดแก้ไขข้อความ |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | ซูมเข้า / ออก |
| `viewport.resetZoom` | `Cmd+0` | รีเซ็ตการซูม |
| `viewport.fit` | `Cmd+Shift+0` | ปรับมุมมองให้พอดีกับ viewport |

`Esc` สามารถใช้ซ้ำได้ในขอบเขตที่แยกจากกันโดยสิ้นเชิง: จะออกไปยัง Move เมื่ออยู่นอกการแก้ไขข้อความ และออกจากการแก้ไขข้อความขณะกำลังแก้ไข เมื่อ textarea/input ได้รับโฟกัส การผูก `global` จะถูกข้าม และอนุญาตเฉพาะการผูก `editing` เท่านั้น

## ลงทะเบียนและจัดการการผูก

ลงทะเบียน `commandId` หรือ `handler`:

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

การเลือกคำสั่งในตัวจะเปิดใช้การเติมข้อความอัตโนมัติและการตรวจสอบชนิดสำหรับ `args` ของคำสั่งนั้น ละเว้น `args` เมื่อคำสั่งยอมรับออบเจ็กต์ว่าง ใช้ `KeyBindingSpec<'viewport.move'>` เพื่อรักษาชนิดพารามิเตอร์ของคำสั่งเมื่อประกาศการผูกแยกต่างหาก

การยกเลิกการลงทะเบียนการผูกในตัวจะปิดใช้งานแทนที่จะลบออก ส่วนการผูกที่กำหนดเองจะถูกลบ `getAll()` อ่านการผูกสำหรับโปรไฟล์ที่ใช้งานอยู่ `on()` สมัครรับการลงทะเบียน การเปลี่ยนแปลงคีย์ สถานะเปิดใช้งาน และการเปลี่ยนแปลงโปรไฟล์ และคืนค่าฟังก์ชันยกเลิกการสมัครรับ

## ความขัดแย้งและโปรไฟล์

- `register` / `setKey` โยน `DuplicateComboError` เมื่อ ID อื่นใช้ชุดคีย์ผสมเดียวกันในขอบเขตเดียวกัน
- ขอบเขตที่ต่างกันสามารถใช้ชุดคีย์ผสมซ้ำสำหรับสถานะที่แยกจากกันโดยสิ้นเชิง เช่น Escape
- ไม่มีการแทนที่ด้วย `force`; ต้องยกเลิกการลงทะเบียนหรือเปลี่ยนเจ้าของปัจจุบันก่อน
- ใช้ `saveProfile(id)`, `switchProfile(id)` และ `deleteProfile(id)` สำหรับโปรไฟล์ที่กำหนดเอง โปรไฟล์ `default` ไม่สามารถลบได้

การแทนที่คีย์และสถานะปิดใช้งานจะถูกเก็บใน localStorage ส่วนโปรไฟล์ที่ใช้งานอยู่จะถูกเก็บแยกต่างหาก สภาพแวดล้อมที่ไม่มี localStorage รวมถึงโหมดความเป็นส่วนตัวหรือ SSR จะใช้ที่เก็บในหน่วยความจำแทน ตัวจัดการและ ID ของคำสั่งจะไม่ถูกบันทึกถาวร; `pauseAll()` ใช้ได้เฉพาะขณะรันไทม์เท่านั้น `artis.keybinding` ปัจจุบันใช้ `LocalStorageKeyBindingStore` และไม่มีจุดฉีดที่เก็บข้อมูลกำหนดเองแบบสาธารณะ

เหตุการณ์คีย์บอร์ดมาจาก `Control` ขณะรันไทม์ การผูกที่ตรงกันจะยอมรับเหตุการณ์นั้นเพื่อไม่ให้ถูกส่งต่อไปยัง Gizmos ด้วย ส่วนเหตุการณ์ที่ไม่ตรงกันจะไปตามเส้นทางเดิม (ตัวอย่างเช่น space-to-pan)

ดู [เอกสารอ้างอิง API ของ Artis](../../api/artis/) สำหรับ `KeyBindingStore` และชนิดการผูกที่สมบูรณ์
