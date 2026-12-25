# ผสานรวมฉาก SceneArtis

ใช้ `SceneArtis` เมื่ออินพุตเป็น Galacean Effects `JSONScene` หรือเมื่ออินสแตนซ์เดียวต้องสลับฉาก จัดการตัวแปร viewport หรือควบคุมการเล่นระดับฉาก สำหรับ `ItemSchema[]` ที่ธุรกิจเป็นเจ้าของ ให้ใช้ [การผสานรวม Artis Canvas](../developer-artis/)

## การผสานรวมขั้นต่ำ

```ts
import { SceneArtis } from '@galacean/artis'
import type { SceneArtisRunInput, spec } from '@galacean/artis'

export async function mountScene (
  container: HTMLElement,
  scene: spec.JSONScene,
): Promise<() => void> {
  const artis = new SceneArtis(container)
  const input: SceneArtisRunInput = {
    sources: [{ url: scene, views: [{ viewSize: [1080, 1920] }] }],
  }
  try {
    await artis.run(input)
  } catch (error) {
    artis.dispose()
    throw error
  }
  return () => artis.dispose()
}
```

คอนเทนเนอร์ต้องถูก mount และมีขนาดไม่เป็นศูนย์ URL ระยะไกลถูกดึงโดยเบราว์เซอร์และต้องอนุญาต CORS ส่งออบเจ็กต์ JSONScene ที่โหลดแล้วเพื่อหลีกเลี่ยงการร้องขอซ้ำ

## อินพุตและตัวแปร Viewport

`run()` ยอมรับหนึ่งแหล่งข้อมูลหรือมากกว่า:

```ts
type SceneArtisRunInput = {
  sources: SceneSourceInput[]
  activeSceneId?: string
  typeTable?: ArtisItemTypeTable
  showStandardProduct?: boolean
}

type SceneSourceInput = {
  url: spec.JSONScene | string
  ruler?: Partial<RulerSceneData>
  views?: SceneView[]
}
```

แต่ละแหล่งข้อมูลสร้างฉากต้นฉบับ แต่ละรายการ `views` เพิ่มตัวแปรขนาด ดังนั้นหนึ่งแหล่งข้อมูลสร้างฉาก `1 + views.length` `activeSceneId` มีค่าเริ่มต้นเป็นฉากแรก ใช้ `typeTable` เพื่อแก้ความกำกวมของประเภทสำหรับ Generator, Card, Effects และรายการที่คล้ายกัน `showStandardProduct` สามารถทำเครื่องหมายฉากต้นฉบับแรกเป็นแบบอ่านอย่างเดียว

| ฟิลด์ `SceneView` | คำอธิบาย |
| --- | --- |
| `viewSize` | ขนาดแคนวาส `[width, height]` |
| `safeArea` | ระยะขอบ `[top, bottom, left, right]` |
| `direction` | ทิศทางการปรับขนาด `x` หรือ `y` |
| `tick` | เวลาตัวอย่างที่ส่งไปยัง `gotoAndStop` หลังการสร้าง |
| `ruler` | ไม้บรรทัดของมุมมองนี้ ค่าเริ่มต้นเป็นค่าว่างและไม่สืบทอดเส้นไกด์จากฉากต้นฉบับ |

การ reflow ของ SizeAdapt ถูกควบคุมโดย `preferences.sizeAdapt.enabled` ไม่ใช่โดยตัวเลือก `run()`

## การเล่น การสลับ และการแก้ไข

| API | วัตถุประสงค์ |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | อ่านสำเนาแยกของฉากที่ใช้งานหรือรายการฉาก |
| `switchScene(sceneId)` | จัดคิวการสลับฉากและรวมไว้ใน undo/redo |
| `play(time?)` / `stop(time?)` / `seek(time)` | เล่น หยุด หรือ seek ฉาก |
| `setPlaying(playing)` | ตั้งค่าการเล่น เรียก `seek()` ก่อนเมื่อต้องการเวลา |
| `setSafeAreaEnabled(enabled)` | แสดงหรือซ่อนพื้นที่ปลอดภัย |
| `exportScene*()` | ส่งออกข้อมูล JSONScene ที่โคลนแล้วของปัจจุบัน ที่เลือก หรือทั้งหมด |
| `recreate()` / `reproduce(input)` | สร้างใหม่จากสถานะปัจจุบันหรือสแนปช็อตที่บันทึกไว้ |

`switchScene()` ส่งคืน `Promise<SceneSwitchResult>` ให้รอจนเสร็จแล้วตรวจสอบ `result.ok` การสลับฉากจะทำงานตามคิวภายใน อย่าเรียก `run()` และ `reproduce()` พร้อมกัน

ใช้ `command.execute()` หรือ `operations` เพื่อแก้ไขข้อมูลแทนการเขียนไปยัง Store หรือ Player ขณะรันไทม์ SceneArtis ซิงโครไนซ์การแก้ไข Item กลับไปยัง JSONScene รวมถึง undo/redo

## การคงอยู่ การกู้คืน และการกำจัด

payload ของ `scene.datachange` คือ `ArtisData` บันทึกสถานะการแก้ไขรวมถึงไม้บรรทัดด้วย `exportSnapshot()` และกู้คืนด้วย `reproduce()` ส่วน `exportScene*()` ส่งออก JSON สำหรับเล่นโดยไม่มีไม้บรรทัด ใช้ debounce การรวม หรือการจัดการเวอร์ชันสำหรับการบันทึกที่เกิดขึ้นบ่อย

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

สมัครรับ `scene.loaded`, `artis.ready`, `artis.error` และ `renderer.contextlost` ก่อน `run()` เรียก `dispose()` และลบตัวฟังโฮสต์หลังข้อผิดพลาดในการเริ่มต้นหรือเมื่อ unmount เครื่องหมายการเล่นและอ่านอย่างเดียวไม่แทนที่การอนุญาตของโฮสต์

## รายการตรวจสอบการผสานรวม

- `sources`: จัดหาแหล่งข้อมูลอย่างน้อยหนึ่งแหล่ง อนุญาต CORS สำหรับแอสเซ็ตระยะไกลหรือส่งออบเจ็กต์ที่แยกวิเคราะห์แล้ว
- ลำดับ `safeArea` คือ `[top, bottom, left, right]`
- แก้ไขผ่าน Commands/Operations และคงอยู่ด้วย `exportSnapshot()`
- อย่ารัน `run()` และ `reproduce()` พร้อมกัน กำจัดเมื่อ tear down

ดู [เอกสารอ้างอิง Artis API](../../api/artis/) สำหรับประเภทที่สมบูรณ์
