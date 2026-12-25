# เหตุการณ์ Artis และการเชื่อมต่อกับโฮสต์

เหตุการณ์ระดับบนสุดของ Artis ใช้รูปแบบการตั้งชื่อ `<domain>.<action>` `BaseArtisEvents` ใช้ร่วมกันระหว่าง Artis และ SceneArtis; Artis ปกติยังเปิดเผยเหตุการณ์เกี่ยวกับ State ของการแก้ไขด้วย ดู [Artis API](../../api/artis/) สำหรับประเภทเพย์โหลดที่สมบูรณ์

## การสมัครรับเหตุการณ์และการล้างข้อมูล

สมัครรับเหตุการณ์ก่อน `run()` เมื่อต้องการสังเกตการเริ่มต้นหรือการโหลด ส่งการอ้างอิงฟังก์ชันเดียวกันไปยัง `on()` และ `off()` เมื่อ unmount ให้ลบตัวรับฟังของโฮสต์ก่อนเรียก `dispose()` อินสแตนซ์จะล้างการสมัครรับเหตุการณ์ของตัวเอง โฮสต์ต้องล้าง closures, timers และคิวการบันทึกข้อมูลด้วย

```ts
import type { Artis, ArtisEvents } from '@galacean/artis'

export function bindEditorEvents (artis: Artis): () => void {
  const onSelection = (ids: ArtisEvents['selection.change'][0]): void => {
    updateSelectionPanel(ids)
  }
  const onReady = (): void => hideEditorLoading()

  artis.on('selection.change', onSelection)
  artis.on('artis.ready', onReady)
  return () => {
    artis.off('selection.change', onSelection)
    artis.off('artis.ready', onReady)
  }
}
```

`artis.init` ทำงานแบบซิงโครนัสระหว่างการสร้าง ก่อนที่ผู้เรียกมักจะได้รับอินสแตนซ์ ใช้ `artis.ready` สำหรับการเริ่มต้นแอปพลิเคชัน

## การบันทึกข้อมูลและ UI ภายในเครื่อง

`scene.datachange` ทำงานหลังการซิงโครไนซ์คำสั่ง การอัปเดตทรัพยากรแบบอะซิงโครนัส และ undo/redo อาจทำงานบ่อยระหว่างการลาก เหตุการณ์ส่ง `ArtisData` ดูวิธีบันทึกสถานะการแก้ไขใน[คู่มือข้อมูล](../developer-data/)

ใช้ debounce, throttle หรือเขียนตามเวอร์ชันแทนการส่งคำขอเครือข่ายสำหรับทุกเหตุการณ์ แยกการอัปเดต UI ภายในเครื่องออกจากการบันทึกข้อมูลแบบเต็ม: ใช้ `item.propertychange` สำหรับแผงคุณสมบัติ `selection.change` / `selection.preselectchange` สำหรับการเลือกและการชี้ และ `view.transform` สำหรับการซูมและการเลื่อน

## ประวัติ ข้อผิดพลาด และการกู้คืน WebGL

`history.change` รายงานการ execute, undo, redo และการเปลี่ยนแปลงประวัติอื่น ๆ เพย์โหลดของ `item.dragstart`, `item.drag` และ `item.dragend` เป็นสตริงประเภทการโต้ตอบ ไม่ใช่ Item ID; ให้สอบถาม API การเลือกสำหรับองค์ประกอบที่เลือก

`artis.error` แสดงถึงความล้มเหลวจริงและมีสแนปช็อตการวินิจฉัย `artis.warning` หมายความว่า runtime ลดประสิทธิภาพลงและทำงานต่อ อย่าถือว่าเป็นนโยบายข้อผิดพลาดเดียวกัน `renderer.contextlost` และ `renderer.contextrestored` รายงานการกู้คืน WebGL; เหตุการณ์ที่กู้คืนแล้วอาจรวมถึงความล้มเหลวในการซิงโครไนซ์ เมื่อเปิดใช้งานตัวเลือกคอนสตรัคเตอร์ `contextRecovery` คอลแบ็กของมันเหมาะสำหรับการจัดการการกู้คืน ขณะที่เหตุการณ์ renderer ระดับบนสุดเหมาะสำหรับการอัปเดต UI

| เหตุการณ์ | เพย์โหลด | วัตถุประสงค์ |
| --- | --- | --- |
| `artis.ready` | ไม่มี | อินสแตนซ์พร้อมโต้ตอบ เหตุการณ์จะเกิดก่อนที่ Promise ของ `run()` จะสำเร็จ |
| `scene.loaded` | ไม่มี | โหลดฉากของ Player แล้ว; อาจทำงานซ้ำเมื่อ SceneArtis สลับฉาก |
| `scene.datachange` | `ArtisData` | ข้อมูลที่แก้ไขเปลี่ยนแปลง |
| `selection.change` | `string[]` | เลือก ID องค์ประกอบทางธุรกิจแล้ว |
| `selection.preselectchange` | `string \| undefined` | การเลือกก่อนล่วงหน้าด้วยการชี้เปลี่ยน |
| `item.propertychange` | `{ id, propertyKeys }` | รายการและฟิลด์ที่เปลี่ยนแปลง |
| `history.change` | `HistoryOperation` | สถานะประวัติเปลี่ยน |
| `renderer.contextlost` | ไม่มี | บริบท WebGL หายไป |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | ผลการกู้คืนบริบทและการซิงโครไนซ์ |
| `artis.error` / `artis.warning` | ข้อมูลการวินิจฉัย | จัดการความล้มเหลวและปัญหาที่กู้คืนได้แยกจากกัน |
| `font.loadfailed` | `FontLoadFailedEventInfo` | การกู้คืนหลังจากความพยายามโหลดฟอนต์ทั้งหมดล้มเหลว |

`item.errorCreate` ใช้เฉพาะกับความล้มเหลวของทรัพยากรระหว่างการสร้างรายการ สถานะข้อผิดพลาดถูกตั้งค่าและการโหลดยังคงทำงานอยู่เมื่อมันทำงาน สถานะข้อผิดพลาดเป็นเพียง runtime และไม่ถูกบันทึกใน Schema; ข้อความข้อผิดพลาดที่กำหนดเองจะถูกบันทึก ก่อนใช้ฟอนต์สำรอง ให้ตรวจสอบว่ารายการยังมีอยู่และค่าฟอนต์ไม่เปลี่ยนแปลง ใช้คำสั่งเดียวกันเพื่อให้การสำรองที่มาช้าไม่สามารถเขียนทับการแก้ไขของผู้ใช้ในภายหลังได้

`item.errorCreate` และ `font.loadfailed` อาจรวมถึงสถานะ HTTP และ URL ของทรัพยากรที่เป็นทางเลือก คำสั่งยังเปิดเผย `failure` / `failures` (`CommandFailureInfo`) พร้อมบริบทของขั้นตอน การจำแนกประเภท รายการ และคำขอ ความล้มเหลวของสื่อทั่วไปไม่จำเป็นต้องปฏิเสธ `completion`; ตรวจสอบการวินิจฉัยก่อนบันทึกหรือรายงานความสำเร็จ ดู [การแก้ไขปัญหาความล้มเหลวของทรัพยากร](../developer-troubleshooting/)

## เหตุการณ์เฉพาะ Artis

Artis ปกติยังเปิดเผยเหตุการณ์ State และการแก้ไขรูปภาพ:

| เหตุการณ์ | เพย์โหลด | วัตถุประสงค์ |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | State ของการแก้ไขเปลี่ยน |
| `image-cut.change` | `{ box: Box2 }` | ขอบเขตพิกเซลของการครอบตัดรูปภาพเปลี่ยน |
| `image-expand.change` | `{ box: Box2 }` | ขอบเขตพิกเซลของการขยายรูปภาพเปลี่ยน |

`source` คือบริบทของโฮสต์ที่ส่งไปยัง `states.activate/push/pop` State เริ่มต้นจะเปิดใช้งานระหว่างการสร้าง ดังนั้นผู้บริโภคภายนอกมักได้รับเฉพาะการเปลี่ยนสถานะในภายหลัง

SceneArtis ไม่ส่งต่อเหตุการณ์ State ระดับบนสุดเหล่านี้ สมัครรับ `StateManager` สาธารณะเฉพาะเมื่อใช้งานส่วนขยาย State/Gizmo ขั้นสูง:

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

การเล่น การหยุด และการสลับฉากแบบอ่านอย่างเดียวก็สามารถกระตุ้นเหตุการณ์ StateManager ได้เช่นกัน ดู [Artis API](../../api/artis/) สำหรับรูปแบบเหตุการณ์ที่สมบูรณ์

## การกู้คืนจากความล้มเหลวในการโหลดฟอนต์

`fontLoadMaxAttempts` มีค่าเริ่มต้นเป็นสามครั้ง รวมถึงคำขอแรก `font.loadfailed` ทำงานเฉพาะหลังจากความพยายามทั้งหมดล้มเหลว หลังจากแก้ไข URL สำรองแล้ว ให้เรียกใช้คำสั่งฟอนต์เดียวกันและรอ `completion`:

```ts
artis.on('font.loadfailed', async info => {
  const item = artis.item.getArtisItem(info.itemId)
  if (item?.type !== ArtisItemType.TEXT ||
      item.property.fontFamily !== info.fontFamily ||
      item.property.fontUrl !== info.fontUrl) return

  const fontUrl = await resolveFallbackFont(info)
  const current = artis.item.getArtisItem(info.itemId)
  if (current?.type !== ArtisItemType.TEXT ||
      current.property.fontFamily !== info.fontFamily ||
      current.property.fontUrl !== info.fontUrl) return

  const command = artis.command.execute('item.setFontFamily', {
    itemId: info.itemId,
    fontFamily: info.fontFamily,
    fontUrl,
  })
  await command.completion
})
```

ตรวจสอบรายการและค่าฟอนต์อีกครั้งก่อนใช้การสำรองแบบอะซิงโครนัส เพื่อให้การตอบกลับที่มาช้าไม่สามารถเขียนทับการแก้ไขในภายหลังได้ อย่าเพิกถอน URL ของ `blob:` ขณะที่ undo/redo อาจยังอ้างอิงถึงมันอยู่

## เหตุการณ์บนออบเจกต์อื่น

สิ่งเหล่านี้ไม่ใช่เหตุการณ์ระดับบนสุดของ Artis:

- เหตุการณ์ความคืบหน้าและการเสร็จสิ้นบน `artis.operations.exporter`
- เหตุการณ์ `stateChange`, `transitionError` และเหตุการณ์ registry ของ StateManager บน `artis.states`
- คอลแบ็ก `activate/deactivate` จาก `PluginSystem` ที่กำหนดเอง
- เหตุการณ์ Native DOM, Effects Player และ Gizmo ที่กำหนดเอง

## ความแตกต่างระหว่าง Artis และ SceneArtis

Artis ปกติส่งต่อ `state.change`, `image-cut.change` และ `image-expand.change` SceneArtis ไม่ส่งต่อเหตุการณ์ระดับบนสุดเหล่านี้; ส่วนขยาย State/Gizmo ขั้นสูงสามารถสมัครรับ `sceneArtis.states` ได้ ควรใช้เนมสเปซสาธารณะและเหตุการณ์ที่ใช้ร่วมกันสำหรับการเล่น การโหลดฉาก และการเปลี่ยนแปลงข้อมูล

ดู [ส่วนขยายและการโต้ตอบ](../developer-extensions/) สำหรับการผูกแป้นพิมพ์และการรวม State/Command และ [Artis API](../../api/artis/) สำหรับประเภทเหตุการณ์ที่สมบูรณ์

## เชื่อมต่อเหตุการณ์กับบริบทของ Agent

เหตุการณ์บน Canvas กระตุ้นบริบทของโฮสต์และคิวการบันทึก; Bridge `subscribe()` ให้การเปลี่ยนแปลงที่ปรับให้เป็นมาตรฐาน อ่านสแนปช็อตใหม่ก่อนงานและประมวลผลใบรับหลังงาน เหตุการณ์การเลือก/มุมมองไม่ได้ยืนยันการบันทึก และแต่ละเหตุการณ์ไม่ควรเริ่มงานโมเดลใหม่

เมื่อ unmount ให้ยกเลิกคำขอของโฮสต์ที่กำลังดำเนินการ ยกเลิกการสมัครรับเหตุการณ์ กำจัด Bridge แล้วจึงกำจัด Artis ผูกใหม่หลังการสร้างใหม่และป้องกันการตอบกลับเก่าไปถึง canvas ใหม่ ดู [การรวม Agent](../developer-agent-integration/)
