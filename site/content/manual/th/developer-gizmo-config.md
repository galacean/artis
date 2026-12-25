# กำหนดค่าลักษณะและการโต้ตอบของ Gizmo

GizmoConfig ใช้ API การตั้งค่าที่แยกจาก `preferences` เพื่อกำหนดความกว้างเส้น สี แปรง มาสก์ ระยะการซูม และแฮนเดิล โดย definition ค่าเริ่มต้น และชนิดข้อมูลที่มีมาให้ยึดตามการส่งออก 2D ของ `@galacean/effects-plugin-editor-gizmo` และ [Artis API](../../api/artis/)

## ค่าเริ่มต้น ณ เวลาสร้าง

ใช้ `gizmoConfig(definition, partial)` เพื่อรวมคำจำกัดความกับการแทนที่:

```ts
import { Artis, gizmoConfig, maskConfig, viewportNavigationConfig } from '@galacean/artis'

const artis = new Artis(container, {
  gizmoConfigs: [
    gizmoConfig(maskConfig, { brushSize: 30 }),
    gizmoConfig(viewportNavigationConfig, { zoomStep: 0.05 }),
  ],
})
```

การแทนที่ใช้กลไกการรวมแบบ `ConfigManager.set` โดยแทนที่เฉพาะฟิลด์ที่ปรากฏในค่าบางส่วนเท่านั้น ฟิลด์อื่นคงค่าเริ่มต้นไว้ การแทนที่หลายรายการสำหรับโทเค็นเดียวจะรวมตามลำดับในอาร์เรย์ การแทนที่ ณ เวลาสร้างเป็นค่าพื้นฐานเริ่มต้นของผลิตภัณฑ์ ไม่ใช่การล็อก

`preferences` และ `gizmoConfigs` แยกจากกัน: ตัวแรกเก็บการตั้งค่าของผู้ใช้ปลายทาง ส่วนตัวหลังกำหนดค่าเริ่มต้นด้านการโต้ตอบและภาพของผลิตภัณฑ์ เมื่อเริ่มต้น ไม้บรรทัดจะใช้ค่า `enabled` และ `linesVisible` จาก `preferences.ruler`

## อ่านและอัปเดตขณะรันไทม์

```ts
const configs = artis.gizmoManager.configs
const current = configs.get(maskConfig)
configs.set(maskConfig, { brushSize: current.brushSize + 4 })

const off = configs.onChange(maskConfig, change => {
  console.log(change.partial, change.previous, change.current)
})

configs.reset(maskConfig)
off()
```

| API | พฤติกรรม |
| --- | --- |
| `get(definition)` | เริ่มต้นค่าเริ่มต้นเมื่ออ่านครั้งแรก และส่งคืนสำเนาแบบอ่านอย่างเดียวที่ถูกแช่แข็ง |
| `set(definition, partial)` | รวมแบบตื้นกับค่าบางส่วน ไม่ส่งเหตุการณ์เมื่อค่าไม่เปลี่ยนแปลง |
| `reset(definition)` | คืนค่าเริ่มต้นของคำจำกัดความ |
| `onChange(definition, listener)` | สมัครรับโทเค็นเดียวและส่งคืนฟังก์ชันยกเลิกการสมัครรับ |

ห้ามแก้ไขออบเจ็กต์ที่ส่งคืนจาก `get()` หรือค่าที่ซ้อนอยู่ภายใน การกำหนดค่าในตัวใช้ TypeScript เป็นหลักสำหรับการตรวจสอบฟิลด์ การตรวจสอบขณะรันไทม์เพิ่มเติมจะทำงานเฉพาะเมื่อคำจำกัดความประกาศ `validate`

## ตระกูลการกำหนดค่าในตัว

โทเค็นในตัวที่ใช้บ่อย:

| วัตถุประสงค์ | การกำหนดค่า |
| --- | --- |
| การซูมด้วยล้อและการเลื่อน | `viewportNavigationConfig` |
| การแสดงไม้บรรทัด การโต้ตอบและการสแนปเส้นไกด์ | `rulerConfig` |
| ขอบเขตวิวพอร์ต มาสก์ภายนอก และพื้นที่ปลอดภัย | `viewportOverlayConfig` |
| การเลือกก่อนเลือก การเลือกภูมิภาค และตัวอย่างวิดีโอ | `selectionPreviewConfig` |
| เส้นบอกแนวการ snap สำหรับย้าย/ปรับขนาด | `selectionSnapConfig` |
| โครงร่างการแปลง แฮนเดิล ป้ายกำกับ และไอคอนรายการ | `resizeSelectionConfig` |
| กริดการครอบตัดและการขยายภาพ | `imageCutConfig`, `imageExpandConfig` |
| มาสก์แบบแปรง | `maskConfig` |
| กล่องแก้ไขข้อความ Sprite แบบแม่นยำ | `spriteTextEditConfig` |
| ไอคอนตอบกลับวิดีโอ/ตัวสร้าง | `iconConfig` |
| โครงร่างการสร้างรายการ | `itemCreateConfig` |
| เชเดอร์การโหลด | `loadingConfig` |
| การแก้ไขรายการย่อยของเอฟเฟกต์ | `effectsEditModeConfig` |

ใช้ชนิดการกำหนดค่าใน [Artis API](../../api/artis/) สำหรับฟิลด์ ค่าเริ่มต้น และชนิดข้อมูลที่แน่นอน แทนการดูแลตารางฟิลด์แบบเต็มชุดที่สองในคู่มือ

## ความแตกต่างของ SceneArtis

หลังการสร้าง SceneArtis จะบังคับ `viewportOverlayConfig.outerMaskEnabled` เป็น `false` การแทนที่ ณ เวลาสร้างสำหรับฟิลด์นี้จะไม่คงอยู่ หากผลิตภัณฑ์ต้องการมาสก์ภายนอก ให้ตั้งค่าผ่าน ConfigManager ขณะรันไทม์หลังจากสร้างอินสแตนซ์แล้ว

## การกำหนดค่าแบบกำหนดเอง

Gizmo แบบกำหนดเองสามารถกำหนดโทเค็นที่นำหน้าด้วยชื่อธุรกิจด้วย `defineConfig` และเพิ่มลงใน `ArtisOptions.gizmoConfigs` คำจำกัดความที่แตกต่างกันซึ่งมี ID เดียวกันจะขัดแย้งกัน สีของ Gizmo ในตัวใช้รูปแบบ `0xRRGGBBAA` (เช่น สีน้ำเงินทึบ `0x3B82F6FF`) สองหลักสุดท้ายคือค่าอัลฟา โดย `00` คือโปร่งใสทั้งหมด และ `FF` คือทึบ สำหรับสีเติมกึ่งโปร่งใส ให้ระบุอัลฟาในค่าสี โดยไม่ใช้ฟิลด์ตั้งค่าอัลฟาแยกต่างหากอีกต่อไป ตรวจสอบความกว้างเส้น ระยะการชน และขนาดแฮนเดิลที่ระดับ DPR และการซูมที่แตกต่างกัน

ดู [Extensions](../developer-extensions/) สำหรับคำแนะนำเกี่ยวกับวงจรชีวิตของ Gizmo และ State แบบกำหนดเอง
