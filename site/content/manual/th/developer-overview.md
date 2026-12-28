# ภาพรวมเอกสารสำหรับนักพัฒนา

Artis มอบแคนวาสที่แก้ไขได้สำหรับผลิตภัณฑ์สร้างสรรค์ที่ขับเคลื่อนด้วย AI Agent SDK เชื่อมต่อบริบทของแคนวาสและการทำงานที่ควบคุมได้เข้ากับเอเจนต์ คุณสามารถใช้แคนวาสเพียงอย่างเดียว เชื่อมต่อเอเจนต์ที่มีอยู่แล้ว หรือใช้ `apps` เป็นข้อมูลอ้างอิงสำหรับเวิร์กสเปซแบบครบวงจร สำหรับการดำเนินงานของผลิตภัณฑ์ โปรดดูที่ [บทแนะนำ](../studio-quickstart/)

## เลือกเส้นทางการผสานรวม

| เส้นทาง | คอมโพเนนต์ | ความรับผิดชอบของโฮสต์ | เริ่มต้นที่นี่ |
| --- | --- | --- | --- |
| แคนวาสเท่านั้น | `@galacean/artis`, โมดูล UI/ส่งออกเสริม | คอนเทนเนอร์, องค์ประกอบ, เครื่องมือ, แอสเซ็ต, การบันทึก, วงจรชีวิต | [การผสานรวม Artis](../developer-artis/) |
| แคนวาส + เอเจนต์ที่มีอยู่ | Artis + `@galacean/artis-agent-sdk` | การขนส่งโมเดล, UI ยืนยัน, ใบรับ, เซสชัน, การขจัดข้อมูลซ้ำ | [เอเจนต์ของคุณเอง](../developer-agent-integration/) |
| แอปพลิเคชันสร้างสรรค์แบบครบวงจร | อ้างอิง `apps/web`, `apps/daemon`, `packages/app-protocol` | ผลิตภัณฑ์, รันไทม์, เวิร์กโฟลว์, ที่จัดเก็บ, การปรับใช้ | [การผสานรวม Studio](../developer-studio-integration/) |

แคนวาสไม่จำเป็นต้องใช้โมเดล, แดมอน หรือโปรโตคอลโปรเจกต์ Studio การเชื่อมต่อเอเจนต์ไม่จำเป็นต้องใช้เวิร์กโฟลว์ UI/สื่อ โมดูลแอปพลิเคชันแบบสมบูรณ์เป็นข้อมูลอ้างอิงซอร์สโค้ด ไม่ใช่บริการที่ SDK สาธารณะจัดหาให้โดยอัตโนมัติ

## เลือกแพ็กเกจตามการใช้งาน

เริ่มจาก `@galacean/artis` หากต้องการฝังเฉพาะแคนวาส เพิ่ม Agent SDK เพื่อให้เอเจนต์ของคุณแก้ไขแคนวาส และเชื่อม App Service เมื่อต้องการบันทึกโปรเจกต์ แชร์แคนวาส หรือส่งมอบไฟล์

| กลุ่ม | แพ็กเกจหรือ CLI | การใช้งาน |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | แก้ไขแคนวาสและฉากแอนิเมชันในเบราว์เซอร์ |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | ให้เอเจนต์อ่านแคนวาส ตรวจสอบข้อเสนอ และดำเนินคำสั่ง |
|  | [`@galacean/export-media`](../../api/export-media/) | ส่งออกฉากเป็นวิดีโอ แอนิเมชัน หรือภาพ |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | อ่าน `DESIGN.md` และสร้างธีมการออกแบบ |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | ดูตัวอย่างและแก้ไขธีมใน React |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | แก้ไขสไลด์และองค์ประกอบ SVG ใน React |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | ตัวอ่าน PDF เว็บเพจ ตาราง และโมเดล 3D สำหรับการ์ดเอกสาร |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | ใช้รูปแบบคำขอ เหตุการณ์ และไฟล์ร่วมกันระหว่างไคลเอนต์กับเซิร์ฟเวอร์ |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | เชื่อมบริการโปรเจกต์ สมัครรับเหตุการณ์ และแสดงเอกสารด้วย `/renderer` |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | บริการโปรเจกต์ การทำงานร่วมกัน และงาน พร้อมเชื่อมเอเจนต์ของคุณ |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | ประกาศและตรวจสอบไฟล์พื้นที่ทำงานเพื่อส่งมอบผลงาน มีคำสั่ง `artis-workspace` |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | เปิดออกแบบ UI สร้างสื่อ และสไลด์ SVG ตามต้องการ พร้อมลงทะเบียนเครื่องมือ โหมด และตัวอ่าน |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | เริ่มบริการในเครื่องและจับคู่เว็บเพจกับเอเจนต์ของคุณ |

## ความสัมพันธ์ของระบบ

Galacean Effects ให้บริการการเรนเดอร์และการทำงานของฉาก Artis เป็นเจ้าขององค์ประกอบ, การโต้ตอบ, คำสั่ง และประวัติ Canvas Bridge อ่านสแนปช็อตและตรวจสอบและดำเนินการคำสั่งที่ได้รับอนุญาต โฮสต์เป็นเจ้าของโมเดล, การตัดสินใจของผู้ใช้, โปรเจกต์ และการคงอยู่ โปรดดู [โครงสร้างพื้นฐานสร้างสรรค์ที่ขับเคลื่อนด้วย AI](../developer-ai-native-architecture/)

## ลำดับที่แนะนำ

1. เลือกโหมดข้อมูล: Artis สำหรับองค์ประกอบทางธุรกิจ; SceneArtis สำหรับข้อมูล JSONScene ของ Effects ที่มีอยู่หรือแอนิเมชันฉาก
2. เริ่มต้นในคอนเทนเนอร์ที่ไม่ใช่ศูนย์และเชื่อมต่อการแก้ไข, การบันทึก และการกำจัด
3. เพิ่มบริบทของ Bridge, การตรวจสอบ, การยืนยัน, การดำเนินการ และข้อเสนอแนะใบรับเมื่อจำเป็น
4. เพิ่มการสร้าง, การให้คำปรึกษา, อาร์ติแฟกต์, การทำงานร่วมกัน และการกู้คืนสำหรับธุรกิจของคุณ เวอร์ชันที่ใช้ร่วมกันและการอนุญาตของโฮสต์จำเป็นต้องมีการออกแบบอย่างชัดเจน

## ข้อมูลอ้างอิงแคนวาสและส่วนขยาย

- [แคนวาส Artis](../developer-artis/) และ [ฉาก SceneArtis](../developer-scene/)
- [เหตุการณ์และการผสานรวมโฮสต์](../developer-events/) และ [สัญญาข้อมูล](../developer-data/)
- [ส่วนขยาย](../developer-extensions/), [แป้นพิมพ์ลัด](../developer-keybindings/) และ [การกำหนดค่า Gizmo](../developer-gizmo-config/)
- [UI ตัวแก้ไของค์ประกอบ](../developer-element-editor/) และ [การแก้ไขปัญหา](../developer-troubleshooting/)
- [Canvas Bridge](../canvas-agent/), [เอเจนต์ของคุณเอง](../developer-agent-integration/) และ [Studio](../developer-studio-integration/)

โปรดดู [Artis API](../../api/artis/) และ [Agent SDK API](../../api/agent-sdk/) สำหรับการส่งออก คำสั่งอยู่ใน[คู่มือการพัฒนา](https://github.com/galacean/artis/blob/HEAD/docs/developing.md) ตรวจสอบเวอร์ชันและ peer dependencies กับแพ็กเกจที่คุณใช้งานจริง
