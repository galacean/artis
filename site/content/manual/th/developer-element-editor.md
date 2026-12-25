# ผสานรวม UI ของ Element Editor

`@galacean/design-system-ui` มีฟอร์ม React และตัวอย่าง HTML `@galacean/design-system/element-editor` มีสคีมาที่ไม่ขึ้นกับเฟรมเวิร์ก การผูกฟิลด์ และธุรกรรมแก้ไข โฮสต์เป็นเจ้าของขอบเขตการเลือก ประวัติส่วนกลาง สิทธิ์ และการบันทึกเอกสาร

## เลือกองค์ประกอบทางธุรกิจ

กำหนดฟิลด์ที่แก้ไขได้และขอบเขตการเลือกด้วย `ElementEditorSchema` ไม่จำเป็นต้องเปลี่ยนแผงที่มาพร้อมแพ็กเกจ ตัวอย่างสำหรับองค์ประกอบ SVG:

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

กฎการเลือกมีผลสม่ำเสมอกับการคลิก/โฮเวอร์ใน iframe การทดสอบการชนของโฮสต์ `select()` แบบโปรแกรม และการตรวจสอบข้อความที่ส่งกลับ การอัปเดตกฎของการ์ดจะสร้างเซสชันการเลือกใหม่ กำหนดเนมสเปซที่ชัดเจนให้กับโฟลว์ธุรกิจ HTML และ SVG พร้อมตัวเลือก include/exclude

## ฟิลด์และการผูก

ฟิลด์สามารถประกาศ `key`, `label`, `control` และ `binding` รวมถึง `options`, `min/max/step`, `defaultValue`, `validate` และ `visibleWhen`

| การผูก | พฤติกรรม |
| --- | --- |
| `{ kind: 'style', property }` | อ่าน/เขียน CSS ที่เขียนไว้หรือคำนวณได้; สามารถถอยกลับไปใช้ CSS แบบ inline เมื่อ Tailwind ไม่สามารถแสดงค่าได้ |
| `{ kind: 'attribute', name }` | อ่าน/เขียนแอตทริบิวต์ที่แน่นอนและรักษาตัวพิมพ์; `null` หรือสตริงว่างจะลบมัน |
| `{ kind: 'text' }` | แก้ไขข้อความใบ; ปฏิเสธการเขียนเมื่อมีองค์ประกอบลูกอยู่เพื่อรักษาโครงสร้าง |
| `{ kind: 'handler', name }` | มอบหมายให้ `ElementEditorFieldHandler` ที่ลงทะเบียนโดยโฮสต์ |

ใช้ `number` สำหรับค่าที่ไม่มีหน่วย และ `length` สำหรับความยาว CSS ฟิลด์ `length` สามารถกำหนดหน่วย พรีเซ็ต และค่าเริ่มต้นที่กำหนดเอง คำสำคัญเช่น `auto` เป็นพรีเซ็ต ไม่ใช่หน่วย รักษา `calc()`, `var()` และค่าที่ไม่สามารถแยกวิเคราะห์ได้อย่างปลอดภัยแทนการเขียนทับโดยไม่แจ้ง

แสดงคำแนะนำ Token เฉพาะเมื่อตรงกันทุกประการ เขียน Token ค่าคงที่ หรือค่าที่แยกออกจากกันเฉพาะหลังจากผู้ใช้เลือกอย่างชัดเจน ส่งเจตนาการแก้ไขเช่น `tailwindClassToken` และ `detachToken` ผ่านธุรกรรม; อย่าส่งเฉพาะค่า CSS สุดท้าย

## ประวัติและการบันทึก

`SchemaElementEditor` มีการเลิกทำ ทำซ้ำ และรีเซ็ตภายในเครื่องโดยค่าเริ่มต้น สำหรับประวัติทั่วทั้งโฮสต์ ให้ส่ง `onMutation(mutation)` และให้โฮสต์เรียก `undo/redo`; ตั้งค่า `showActions={false}` เพื่อซ่อนตัวควบคุมภายในเครื่อง อย่าบันทึกรายการประวัติใหม่เมื่อ `changed` เป็น false

สำหรับโฟลว์ง่ายๆ ให้ส่ง `schema` และ `element` เพื่อรักษาเซสชันข้ามการเปลี่ยนการเลือกหรือการถอดแผง ให้โฮสต์สร้างและแคช `createElementEditorSession()`; อย่าสร้างเซสชันใหม่ในการเรนเดอร์แต่ละครั้ง รักษาสคีมาให้เสถียรระหว่างเซสชันและเปลี่ยน `schema.id` / `sessionKey` อย่างชัดเจนเมื่อฟิลด์หรือกฎการเลือกเปลี่ยน

การบันทึกเป็นของโฮสต์ สำหรับเอกสาร HTML ให้ทำซีเรียลไลซ์เอกสารมาตรฐานที่สมบูรณ์แทนการบันทึกเฉพาะค่าฟอร์ม ซึ่งจะสูญเสียทรี SVG/DOM รวมการดำเนินการเลิกทำ/ทำซ้ำที่ส่งคืนจากการโหลดฟอนต์แบบอะซิงโครนัสในธุรกรรมของโฮสต์

## ตัวควบคุมที่กำหนดเองและฟอนต์

ลงทะเบียน `ElementEditorFieldHandler` สำหรับฟิลด์ที่ซับซ้อน ตัวควบคุมที่กำหนดเองใช้ `renderField()` และเรียก `onInteractionEnd()` หลังจากการลาก/ป้อนข้อมูลต่อเนื่องเพื่อปิดกลุ่มประวัติ

ใน `HtmlElementQuickEditPanel` ใช้ `renderField` แทนตัวควบคุมในแถวสไตล์ปกติ และใช้ `getFieldOptions` กำหนดข้อความตัวอย่าง สถานะอ่านอย่างเดียวของความทึบในบรรทัด และ callback สำหรับยกเลิก ใน `ElementEditorFieldControl` ใช้ `dropdown` เปิดรายการแบบเลื่อนลงในช่องเลือก และ `opacityInputReadOnly` ทำให้ช่องความทึบในบรรทัดของช่องสีเป็นแบบอ่านอย่างเดียว

ตัวเลือกฟอนต์มาจากไลบรารีฟอนต์ของโฮสต์และฟอนต์ระบบ ใช้ `prepareElementFont()` กับ `resolveStylesheets` ของโฮสต์เพื่อโหลดเว็บฟอนต์ ใช้สไตล์เฉพาะหลังจากโหลดสำเร็จ; เมื่อล้มเหลว ให้ลบสไตล์ชีตที่เพิ่มใหม่และรักษาค่าเดิม โฮสต์กำหนดค่า URL ฟอนต์ พร็อกซี และการบันทึก; SDK ไม่ฝังโดเมนธุรกิจ

## รายการตรวจสอบการผสานรวม

- ขอบเขตการเลือก HTML/SVG แยกออกจากกัน และการเลือกด้วยตัวชี้ตรงกับ `select()` แบบโปรแกรม
- การเปิดฟอร์ม การอ่านค่าเริ่มต้น และการสลับองค์ประกอบไม่เขียนลง DOM
- การแก้ไข ธุรกรรมแบบกลุ่ม การเลิกทำ/ทำซ้ำ และการรีเซ็ตคืนค่าฟิลด์และการผูก Token
- แอตทริบิวต์ที่ไม่เกี่ยวข้องถูกเก็บรักษา และการเขียนข้อความไม่สามารถแทนที่องค์ประกอบที่มีลูกได้
- หลังจากบันทึกและเปิดเอกสารทั้งหมดอีกครั้ง ทรีโหนด แอตทริบิวต์ และสไตล์ยังคงอยู่ครบถ้วน
