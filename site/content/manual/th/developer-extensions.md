# ขยาย Artis และการโต้ตอบบน Canvas

ควรประกอบ namespace สาธารณะของ Artis เป็นหลัก อย่าแก้ไข Store, Player, `GizmoManager.activeGizmos` หรือการเชื่อมต่อภายใน ตั้งชื่อนำหน้า ID ของส่วนขยายด้วย namespace ของธุรกิจ เช่น `vendor.review.set` เพื่อหลีกเลี่ยงการชนกับ Commands, States, Gizmos และ Configs ที่มีมาในระบบ

## เลือกจุดขยาย

| ความต้องการ | จุดขยาย | ประวัติ |
| --- | --- | --- |
| จัดเก็บข้อมูลเมตาทางธุรกิจบนรายการ | `item.updateExtension` Command | ย้อนกลับได้ |
| เพิ่มการกระทำทางธุรกิจที่ย้อนกลับได้ | `artis.command.registerCommand` | กำหนดโดย Command |
| นำเข้ารูปภาพ วิดีโอ หรือ Effects ในเครื่อง | `ArtisOptions.assetImportProvider` + `asset.import` | ย้อนกลับได้ |
| เพิ่มประเภท HTML Card | `artis.htmlCard.registry.register` | กำหนดโดยคำสั่งแก้ไข Card |
| เพิ่ม State ของเครื่องมือหรือการโต้ตอบบน Canvas | `artis.states` + `artis.gizmos` | State สามารถแยกประวัติได้ |
| เพิ่มปุ่มลัดแป้นพิมพ์ | `artis.keybinding.register` | ขึ้นอยู่กับ Command ที่ผูกไว้ |
| จัดการชุดส่วนขยายที่ไม่สามารถโหลดได้ | วงจรชีวิตของโฮสต์หรือ `PluginSystem<Artis>` | กำหนดโดยส่วนขยาย |
| เปลี่ยนรูปลักษณ์ของเครื่องมือที่มีมาในระบบ | `ArtisOptions.gizmoConfigs` | ไม่ |

ขยาย `ArtisItemMap` แล้วเรียก `item.registerItemAdapter()` ก่อน `run()` เพื่อเพิ่มชนิดองค์ประกอบที่ใช้กระบวนการคำสั่งและประวัติเดิม

### ข้อตกลงการสืบทอดเอดิเตอร์

เอดิเตอร์ที่กำหนดเองให้สืบทอด `BaseArtis` และใช้งาน `createStore()` กับ `createInstance()` ส่วน `BaseStore` ที่กำหนดเองต้องมี `items` และ `unbind()` หากใช้ `Artis` หรือ `SceneArtis` โดยตรง ให้ประกอบความสามารถผ่านจุดขยายสาธารณะ

ใช้กระบวนการ `run()` ของคลาสฐาน โดย hook การสร้างจะทำงานภายใน `super()` ก่อนเริ่มต้นฟิลด์ของคลาสลูก สร้างออบเจ็กต์ State แยกสำหรับแต่ละอินสแตนซ์ และเรียกเมธอด `super` ที่ตรงกันเมื่อเขียนทับ `prepareGizmo()` หรือ `onReady()`

สำหรับ `recreate()` ให้ `createInstance()` สร้างเอดิเตอร์ชนิดเดิมและติดตั้งส่วนขยายของอินสแตนซ์ใหม่ เก็บข้อมูลการแก้ไขด้วย `captureRecreationInitializer()` ก่อนคืนทรัพยากร จากนั้นคืนทรัพยากรที่เป็นของตนเองใน `disposeVariantResources()` และส่งคืน Promise ของการทำความสะอาด

## ข้อมูลเมตาและ Commands

`ItemSchema.extension` จัดเก็บข้อมูลทางธุรกิจที่ปลอดภัยต่อ JSON ซึ่งไม่ใช่คุณสมบัติการเรนเดอร์ ใช้ Command ที่มีมาในระบบเมื่อการเปลี่ยนแปลงต้องเข้าสู่ประวัติ ทริกเกอร์การซิงโครไนซ์ข้อมูล และเขียนกลับไปยัง SceneArtis JSON:

```ts
const command = artis.command.execute('item.updateExtension', {
  itemId: 'title',
  extension: { 'vendor.review': { status: 'approved' } },
  mode: 'merge',
})
await command.completion
```

`merge` รวมฟิลด์ระดับแรก; `replace` แทนที่ออบเจกต์ส่วนขยายทั้งหมด อย่าจัดเก็บ DOM nodes, ฟังก์ชัน, การอ้างอิงแบบวงกลม, Player Items หรือออบเจกต์ไบนารีขนาดใหญ่ `operations.setItemExtension()` และ `deleteItemExtensions()` เขียนโดยตรงและไม่สร้างรายการประวัติ

Command ที่กำหนดเองควรบันทึกสแนปช็อตก่อนการทำงานและใช้งาน `execute()`, `undo()` และ `redo()` ห่อการทำงานในฟังก์ชันธุรกิจที่มีชนิดข้อมูล: คำอธิบายพารามิเตอร์ของ factory ที่กำหนดเองไม่ได้จำกัด Command IDs แบบสตริงใด ๆ ที่จุดเรียกใช้อื่น หลีกเลี่ยงการแทนที่ ID ที่มีมาในระบบ Command ที่กำหนดเองจะถูกบันทึกใน diagnostic traces โดยค่าเริ่มต้น; ตั้งค่า `recordable: false` สำหรับคำสั่งทางเทคนิคภายใน `cancelBatch()` เพียงยกเลิกการรวมประวัติเท่านั้น ไม่ได้ย้อนกลับคำสั่งลูกที่ทำงานไปแล้ว

## นำเข้าทรัพยากรในเครื่อง

การนำเข้า `File` ในเครื่องต้องใช้ `assetImportProvider` ระหว่างการสร้าง:

```ts
const provider: ArtisAssetImportProvider = {
  async uploadAsset ({ kind, file, signal }) {
    const form = new FormData()
    form.append('kind', kind)
    form.append('file', file)
    const response = await fetch('/api/assets', { method: 'POST', body: form, signal })
    if (!response.ok) throw new Error(`upload failed: ${response.status}`)
    return await response.json() as { url: string }
  },
  async prepareEffect ({ file }) {
    return { file, warnings: [] }
  },
}
```

ส่ง `signal` ไปยังคำขอเครือข่ายเพื่อให้การยกเลิกหรือการกำจัดอินสแตนซ์สามารถยกเลิก I/O ได้ ส่งคืน URL แบบถาวรที่ไม่ว่างเปล่า; อย่าบันทึก URL ชั่วคราวที่ใช้ได้เฉพาะในหน้าปัจจุบัน การเตรียม Effect สามารถส่งคืนไฟล์ทดแทน ขนาด และคำเตือนได้

## HTML Cards

Card Types จับคู่ `cardType` ที่บันทึกไว้กับ HTML ขณะรันไทม์ และต้องลงทะเบียนก่อนสร้าง Card Item ที่สอดคล้องกัน โหมดเนื้อหาคือ `inline`, `dom` และ `document` แบบหลายไฟล์ ใช้การอัปเดตด้วย `artis.htmlCard.patch()`; เรียก `refresh()` เมื่อไม่มีตัวจัดการแพตช์ ตรวจสอบ `source` ที่ตกลงกันบนข้อความ iframe ทำ sandbox HTML ที่ไม่น่าเชื่อถือและทำความสะอาดก่อนแทรกลงใน DOM

ก่อนยกเลิกการลงทะเบียน Card Type ตรวจสอบให้แน่ใจว่าไม่มีอินสแตนซ์ของประเภทนั้นเหลืออยู่บน Canvas แล้วเรียก `artis.htmlCard.registry.unregister(type)`

## States และ Gizmos

เพิ่ม `BaseState` ที่กำหนดเองด้วย `options.states` และระบุ ID ของ State เริ่มต้นด้วย `defaultState` โดย ID ของ State ต้องไม่ซ้ำกัน เครื่องมือในตัว `imageCut`, `imageExpand`, `imageMask` และ `imageTextEdit` มีให้ใน `Artis`

State จัดการวงจรชีวิตของเครื่องมือ; Gizmo จัดการการวาด การทดสอบการชน และอินพุต ส่วนขยายง่าย ๆ สามารถลงทะเบียน State และ Gizmo factory ได้แบบอะตอมมิก:

```ts
const registration = artis.states.registerBundle({
  gizmos: [['vendor.review-guide', ({ owner }) => new ReviewGuideGizmo(owner)]],
  states: [new BaseState('vendor.review', 'Review', {
    gizmos: ['vendor.review-guide'],
  })],
})

artis.states.activate('vendor.review')
// Leave the bundle's State before disposing the registration.
artis.states.activate('move')
registration.dispose()
```

`registerBundle()` จะย้อนกลับหากขั้นตอนการลงทะเบียนใดล้มเหลว ใช้ `replace()` อย่างชัดเจนสำหรับ ID ที่มีอยู่; อย่าใช้อินสแตนซ์ Gizmo ที่ผูกกับวงจรชีวิตซ้ำ เครื่องมือที่ซับซ้อนสามารถขยาย `BaseState` และใช้งาน `onEnter/onExit/onSuspend/onResume`; ใช้ `push()/pop()` สำหรับการแทนที่ชั่วคราว ดู [Artis API](../../api/artis/) สำหรับลำดับ State/Gizmo วงจรชีวิตของเครื่องมือ และความแตกต่างของ SceneArtis

## วงจรชีวิตของ Plugin

ประกอบ plugin ของผลิตภัณฑ์ฝั่งโฮสต์ Plugin สามารถประกาศ dependencies และใช้งาน `activate/deactivate`; ปิดใช้งานก่อนกำจัด Artis ขยาย `BaseArtis` เฉพาะเมื่อใช้งานตัวแปรแหล่งข้อมูลใหม่และรักษาสัญญาที่สมบูรณ์ของ Renderer, Item, State, Gizmo, event, recovery และ disposal

ดู [Keyboard Shortcuts](../developer-keybindings/), [GizmoConfig](../developer-gizmo-config/) และ [Events](../developer-events/) สำหรับรายละเอียดการเชื่อมต่อที่เกี่ยวข้อง

## หมายเหตุการใช้งาน

### Commands ที่กำหนดเอง

สำหรับ Command IDs ที่มีมาในระบบ `registerCommand()` จะตรวจสอบอาร์กิวเมนต์ของ factory และชนิดผลลัพธ์ที่เป็นรูปธรรมเทียบกับ `CommandRegistry` สำหรับ ID ที่กำหนดเอง ให้ใส่คำอธิบายประกอบ factory ด้วย `(args: Args) => ...` หรือ `CommandFactory<Args, Result>`

Command ที่กำหนดเองควรบันทึกสแนปช็อตก่อนการทำงานและใช้งาน `execute()`, `undo()` และ `redo()` หลังการลงทะเบียน ให้ห่อการทำงานในฟังก์ชันธุรกิจที่มีชนิดข้อมูล:

```ts
type SetReviewArgs = { itemId: string; reviewed: boolean }

function setReviewed (artis: Artis, args: SetReviewArgs): Command {
  return artis.command.execute('vendor.review.set', args)
}
```

คำอธิบายพารามิเตอร์ของ factory ที่กำหนดเองไม่ได้จำกัด Command IDs แบบสตริงใด ๆ ที่จุดเรียกใช้อื่น อย่าแทนที่ ID ที่มีมาในระบบ Command ที่กำหนดเองจะถูกบันทึกใน diagnostic traces โดยค่าเริ่มต้น; ตั้งค่า `recordable: false` สำหรับคำสั่งทางเทคนิคภายใน `cancelBatch()` เพียงยกเลิกการรวมประวัติและไม่ได้ย้อนกลับคำสั่งลูกที่ทำงานไปแล้ว

### การนำเข้าทรัพยากร

เมื่ออัปโหลด File ในเครื่อง ให้ส่ง `signal` ไปยังคำขอเครือข่ายเพื่อให้การยกเลิกหรือการกำจัดอินสแตนซ์สามารถยกเลิก I/O ได้ ส่งคืน URL แบบถาวรที่ไม่ว่างเปล่า; อย่าบันทึก URL ชั่วคราวที่จำกัดขอบเขตหน้าเป็นทรัพยากรทางธุรกิจ การเตรียม Effect สามารถส่งคืนไฟล์ทดแทน ขนาด และคำเตือนได้ เริ่มการนำเข้าผ่าน `asset.import` และรอให้เสร็จสิ้น:

```ts
const command = artis.command.execute('asset.import', {
  kind: 'image',
  source: { type: 'file', file },
  select: true,
})
await command.completion
```

### วงจรชีวิตของ State และ Gizmo

การเปลี่ยน State จะสร้างกราฟ Gizmo เป้าหมายที่สมบูรณ์ก่อนยืนยัน hook การออกจาก State เก่าและการเข้าสู่ State ใหม่ เมื่อล้มเหลว State เก่าและ Gizmos ยังคงใช้งานได้ ตั้งค่า `isolated = true` เพื่อให้เครื่องมือยืนยัน/ยกเลิกมีเซสชันประวัติของตนเอง

ใช้ `GizmoTool` เมื่อ Gizmos ต้องแชร์อินสแตนซ์ dependencies ในการสร้าง หรือกราฟเครื่องมือแบบไดนามิก ควรใช้กราฟการลงทะเบียนสำหรับส่วนขยายทั่วไปเพราะประกอบ ตรวจสอบ และยกเลิกการโหลดได้ง่ายกว่าแบบอะตอมมิก หาก Gizmo ได้จับ pointer ไว้ การทำลายชุดเก่าขณะรันไทม์จะล่าช้าจนกว่าลำดับอินพุตจะเสร็จสิ้น

## เปิดเผย Commands ของส่วนขยายให้ Agent

การลงทะเบียน Artis และการอนุญาตของ agent แยกจากกัน ลงทะเบียนคำสั่งที่ทำงานได้และย้อนกลับได้ จากนั้นจัดเตรียมนโยบายผ่าน `agentCommandMetadata` ของ `createArtisCanvasBridge` factory เพียงอย่างเดียวไม่ให้สิทธิ์ agent และโค้ด SDK ในการผลิตไม่อ่านไฟล์ Skill

| ฟิลด์ข้อมูลเมตา | คำจำกัดความของโฮสต์ |
| --- | --- |
| `agentCallable` | agent อาจเรียกใช้หรือไม่ |
| `risk` / `requiresConfirmation` | นโยบายความเสี่ยงและการยืนยันที่โมเดลไม่สามารถลดทอนได้ |
| `changesDocument` | การทำงานแก้ไขเอกสารหรือไม่ |
| `argsSchema` | การตรวจสอบอาร์กิวเมนต์ภายนอก |
| `resolveTargetIds` | เป้าหมายการอ่าน/เขียนทุกอย่าง รวมถึงการอ้างอิงแบบซ้อนและแบบพ่อแม่/ลูก |

การค้นหาและการทำงานจะตัดกันข้อมูลเมตากับคำสั่งที่ลงทะเบียนและใช้การตรวจสอบเป้าหมาย ล็อก แบบอ่านอย่างเดียว และทรัพยากร ใช้คำนำหน้าทางธุรกิจสำหรับชื่อ แต่อย่าอนุมานสิทธิ์หรือการเขียนจากคำนำหน้าเหล่านั้น ดู [Canvas Bridge](../canvas-agent/) และ [ตัวอย่างโฮสต์](../developer-agent-integration/)
