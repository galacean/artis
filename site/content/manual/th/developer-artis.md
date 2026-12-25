# การผสานรวม Artis Canvas

Artis ทำงานในเบราว์เซอร์และต้องมีคอนเทนเนอร์ที่ถูกเมานต์โดยมีขนาดที่ไม่เป็นศูนย์ ตัวอย่างนี้แสดงวงจรชีวิตขั้นต่ำ: สร้างอินสแตนซ์ โหลดรายการ และทำลายอินสแตนซ์

## หมายเหตุการผสานรวม

- สร้างอินสแตนซ์ฝั่งไคลเอนต์ ในหน้า SSR ให้รอจนกว่าคอนเทนเนอร์จะถูกเมานต์
- กำหนดขนาดที่มั่นคงและไม่เป็นศูนย์ให้คอนเทนเนอร์ก่อนการสร้าง
- เรียก `run()` หนึ่งครั้งต่ออินสแตนซ์ หากต้องการแทนที่เอกสารทั้งหมด ให้ทำลายอินสแตนซ์เดิมและสร้างใหม่
- ใช้ Commands/Operations สำหรับการเขียนที่สามารถเลิกทำได้ จัดเก็บ Schema ทางธุรกิจแทน Player ID ในขณะรันไทม์
- เรียก `dispose()` และลบตัวรับฟังเหตุการณ์ของโฮสต์เมื่อคอมโพเนนต์ถูกถอดหรือเมื่อเส้นทางเปลี่ยน

สำหรับการเลือกโหมดและอินพุตการรัน ดู [Artis API](../../api/artis/) และ [หัวข้อการผสานรวม SceneArtis](../developer-scene/)

## การติดตั้งและสภาพแวดล้อมเบราว์เซอร์

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math` เป็น peer dependency ให้ใช้เวอร์ชันที่ประกาศโดยแพ็กเกจ Artis ต้องใช้ browser DOM, Canvas และ WebGL ในแอปพลิเคชัน SSR ให้สร้างอินสแตนซ์หลังจากคอนเทนเนอร์ฝั่งไคลเอนต์ถูกเมานต์ กำหนดขนาดที่มั่นคงและไม่เป็นศูนย์ให้คอนเทนเนอร์:

```css
.artis-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 1px;
  min-height: 1px;
  overflow: hidden;
}
```

## การเชื่อมต่อขั้นต่ำ

สมัครรับเหตุการณ์ที่ต้องใช้ก่อน `run()` เรียก `run()` เพียงครั้งเดียวต่ออินสแตนซ์ หากเปลี่ยนทั้งเอกสาร ให้เลิกใช้อินสแตนซ์เก่าแล้วสร้างใหม่

```ts
import { Artis, ArtisItemType } from '@galacean/artis'
import type { ItemSchema } from '@galacean/artis'

const items: ItemSchema[] = [{
  type: ArtisItemType.TEXT,
  id: 'title',
  name: 'Title',
  property: {
    position: [120, 80],
    width: 320,
    text: 'Hello Artis',
    fontSize: 48,
    fontFamily: 'sans-serif',
    lineHeight: 56,
    color: [0, 0, 0, 1],
  },
}]

export async function mountCanvas (container: HTMLElement): Promise<() => void> {
  const artis = new Artis(container, { enableHistory: true })
  const onReady = (): void => console.info('Artis ready')
  artis.on('artis.ready', onReady)
  try {
    await artis.run({ items })
  } catch (error) {
    artis.dispose()
    throw error
  }

  return () => {
    artis.off('artis.ready', onReady)
    artis.dispose()
  }
}
```

ทำลายอินสแตนซ์หากการเริ่มต้นล้มเหลว เช่นเดียวกับเมื่อถอดคอมโพเนนต์

## ตัวเลือกการสร้าง

ใช้ `ArtisOptions` สำหรับสถานะเริ่มต้นของอินสแตนซ์ ใช้เนมสเปซที่เกี่ยวข้องสำหรับการเปลี่ยนแปลงในขณะรันไทม์

| ฟิลด์ | ค่าเริ่มต้น | วัตถุประสงค์ |
| --- | --- | --- |
| `background` | ไม่ได้ตั้งค่า | พื้นหลัง `color`, `image`, `chess-board` หรือ `dot-board` |
| `enableHistory` | `true` | บันทึกคำสั่งที่สามารถเลิกทำได้ |
| `maxHistoryLength` | `100` | ขีดจำกัดประวัติ ต้องเป็นจำนวนเต็มอย่างน้อย 1 |
| `states` / `defaultState` | `[]` / `move` | State ที่เพิ่มและ ID ของ State เริ่มต้น |
| `preferences` | ค่าเริ่มต้นที่มีในตัว | การตั้งค่าหน้าเริ่มต้น รายการ ไม้บรรทัด ภาพหน้าจอ การปรับขนาด และการโหลดแบบอะซิงโครนัส |
| `gizmoConfigs` | `[]` | การแทนที่ Gizmo ระดับผลิตภัณฑ์ รวมตามลำดับอาร์เรย์ |
| `perf` | `false` | เปิดใช้งานการเก็บข้อมูลประสิทธิภาพระหว่างการสร้าง ยังต้องมีมอนิเตอร์เพื่อรับรายงาน |
| `fallbackSize` | `[1024, 1024]` | ค่าสำรองสำหรับขนาดทรัพยากรที่หายไปหรือไม่ถูกต้อง ทั้งสองค่าต้องเป็นจำนวนบวกที่มีขอบเขตจำกัด |
| `fontLoadMaxAttempts` | `3` | จำนวนครั้งสูงสุดในการโหลดฟอนต์ รวมครั้งแรก ขั้นต่ำคือ 1 |
| `editGotoPlaying` | `true` | ตัว Renderer เล่นต่อหรือไม่หลังจากการรีเฟรชการแก้ไข |
| `assetImportProvider` | ไม่ได้ตั้งค่า | ความสามารถในการอัปโหลดไฟล์ของโฮสต์และการประมวลผล Effect ล่วงหน้า |
| `contextRecovery` | ไม่ได้ตั้งค่า | คอลแบ็กการสูญเสียและการกู้คืนบริบท WebGL การตั้งค่าจะเปิดใช้งานการกู้คืน |

`preferences` เป็นการตั้งค่าของผู้ใช้ปลายทาง ส่วน `gizmoConfigs` เป็นค่าเริ่มต้นการโต้ตอบระดับผลิตภัณฑ์ ทั้งสองไม่สามารถใช้แทนกันได้ ดู [การกำหนดค่า Gizmo](../developer-gizmo-config/) และ [Artis API](../../api/artis/)

## การเขียน ประวัติ และการจัดเก็บ

เส้นทางการเปลี่ยนแปลงที่ควรเข้าสู่ History ผ่าน `artis.command` หรือเมธอด `artis.operations` ที่รองรับด้วย Command และรอ Command แบบอะซิงโครนัส `completion`:

```ts
const create = artis.command.execute('item.create', { schemas: [schema] })
await create.completion

const update = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [160, 80] },
})
await update.completion

if (artis.history.canUndo()) artis.history.undo()
```

`artis.command.executePlan()` จัดกลุ่มคำสั่งซิงโครนัสที่รองรับสองถึงสี่คำสั่งเป็นหนึ่งทรานแซกชันที่สามารถเลิกทำได้ `commandId` ของแต่ละขั้นตอนกำหนดการเสร็จสิ้นและการตรวจสอบชนิดสำหรับ `args` ใช้ `AtomicCommandStep` เพื่อกำหนดชนิดอาร์เรย์ของขั้นตอน และ `getAtomicPlanCommands()` เพื่อค้นหาคำสั่งที่รองรับซึ่งลงทะเบียนบนอินสแตนซ์ปัจจุบัน

```ts
artis.command.executePlan([
  { commandId: 'transform.move', args: { itemIds: ['title'], deltaPosition: [24, 0] } },
  { commandId: 'item.setVisibility', args: { itemIds: ['label'], visible: true } },
])
```

จัดเก็บ `items` ที่ได้จาก `artis.item.getItemSchemas(undefined, true)` พร้อมกับ `ruler` ที่ได้จาก `artis.operations.rulerData` การแก้ไขออบเจกต์ระดับต่ำโดยตรง เช่น Elements, Items, Store หรือ Player จะไม่เข้าสู่ History และอาจข้ามการซิงโครไนซ์ `scene.datachange` อาจเกิดบ่อยระหว่างการลากและการอัปเดตทรัพยากรแบบอะซิงโครนัส ให้ debounce, throttle หรือจัดเก็บตามเวอร์ชัน

ID ทางธุรกิจอาจแตกต่างจาก ID รันไทม์ของ Player จัดเก็บเฉพาะ ID ทางธุรกิจที่มั่นคงและไม่ซ้ำ เนมสเปซที่พบบ่อยได้แก่ `element`, `operations`, `item`, `command`, `history`, `selection`, `view`, `states`, `gizmos`, `preferences`, `keybinding` และ `screenshot` ดู [เอกสารอ้างอิง API](../../api/artis/) สำหรับสัญลักษณ์และชนิดที่สมบูรณ์

## เหตุการณ์ ข้อผิดพลาด และการกู้คืน

สมัครรับ `artis.ready`, `scene.loaded` และเหตุการณ์ทางธุรกิจก่อนเรียก `run()` ใช้ `scene.datachange` เพื่อเข้าคิวการจัดเก็บ และ `artis.error` / `artis.warning` สำหรับการวินิจฉัยของโฮสต์ ดู [เหตุการณ์และสถานะ](../developer-events/) สำหรับเพย์โหลด จังหวะเวลา และพฤติกรรมการกู้คืน

เมื่อกำหนดค่า `contextRecovery` แล้ว Artis จะจัดการการสูญเสียและการกู้คืนบริบท WebGL การเขียนอาจถูกบล็อกระหว่างการกู้คืน `recreate()` ส่งคืนอินสแตนซ์ใหม่ ตัวรับฟังทางธุรกิจจะไม่ย้ายจากอินสแตนซ์เดิม ดังนั้นให้แทนที่การอ้างอิงและผูกใหม่ รอให้คำสั่งและงานทรัพยากรแบบอะซิงโครนัสเสร็จสิ้นก่อนสร้างใหม่

## แอสเซ็ต ภาพหน้าจอ และ UMD

โฮสต์จัดเตรียม `assetImportProvider` สำหรับการนำเข้าภาพ วิดีโอ และ Effect ในเครื่อง ใช้ `artis.screenshot.generateByItemIds()` สำหรับภาพหน้าจอบางส่วน HTML Cards จะถูกแรสเตอร์ที่ขนาดปัจจุบันก่อนรวมกับองค์ประกอบอื่น

สำหรับการติดตั้งแบบ UMD ให้โหลด GE runtime ก่อน จากนั้นโหลดปลั๊กอินตามลำดับการพึ่งพา และโหลด Artis เป็นลำดับสุดท้าย `editor-gizmo` ขึ้นอยู่กับปลั๊กอิน GUI, rich-text และ multimedia ดู [เอกสารอ้างอิง UMD ของแพ็กเกจ](https://github.com/galacean/artis/blob/HEAD/packages/artis/README.md#load-the-umd-build-from-a-cdn) สำหรับชื่อโกลบอลและตัวอย่างสคริปต์ที่สมบูรณ์ ให้โฮสต์แอสเซ็ต CDN ด้วยตนเองในสภาพแวดล้อมการผลิต

## รายการตรวจสอบการผสานรวม

- คอนเทนเนอร์ถูกเมานต์และมีขนาดที่ไม่เป็นศูนย์ก่อนการสร้าง
- ID ของรายการไม่ซ้ำและมั่นคง การจัดเก็บทางธุรกิจไม่เก็บ Player ID
- การเขียนดำเนินการผ่าน Commands/Operations และรองานอะซิงโครนัส
- เหตุการณ์ข้อมูลความถี่สูงถูกรวมเข้าด้วยกัน
- ตัวรับฟังของโฮสต์ถูกลบและเรียก `dispose()` เมื่อถอดคอมโพเนนต์
- การนำเข้าอ้างอิงจากรากแพ็กเกจ `@galacean/artis`

## สิ่งที่ผลิตภัณฑ์แบบ Canvas-Only ยังต้องมี

วงจรชีวิตข้างต้นไม่ต้องใช้ agent, daemon, ข้อมูลรับรองโมเดล หรือบริการทำงานร่วมกันของ Studio ให้เพิ่มเครื่องมือ การจัดเก็บ แอสเซ็ต และการส่งออกของคุณเองตามต้องการ

บันทึก `items` และ `ruler` ไปยังบริการของคุณ และเมื่อเปิดใหม่ให้ส่งทั้งสองค่าไปยังอินสแตนซ์ใหม่ผ่าน `run({ items, ruler })` เพื่อกู้คืนรายการทางธุรกิจและข้อมูลไม้บรรทัด เหตุการณ์ `scene.datachange` ไม่ได้ยืนยันว่าแบ็กเอนด์บันทึกแล้ว ให้จัดการ throttling คำขอที่ล้มเหลว และลำดับเวอร์ชัน และแสดงสถานะการบันทึก

ใช้ URL ทรัพยากรที่มั่นคง ภาพหน้าจอไม่สามารถแทนที่ schema ที่แก้ไขได้ ให้ประกอบความสามารถในการส่งออกตามชนิดองค์ประกอบโดยไม่ต้องนำโมเดลเข้ามา ภายหลังให้ปฏิบัติตาม [การผสานรวม agent](../developer-agent-integration/) เพื่อเพิ่ม Bridge โดยไม่ต้องสร้างเปลือกผลิตภัณฑ์ใหม่
