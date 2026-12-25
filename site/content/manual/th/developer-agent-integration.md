# เชื่อมต่อ Agent ของคุณเอง

ผลิตภัณฑ์ที่มีบริการแชทและโมเดลอยู่แล้วสามารถนำเฉพาะ Artis และ Agent SDK สาธารณะไปใช้ได้ บทแนะนำนี้ไม่จำเป็นต้องใช้ Studio daemon, SQLite หรือ `packages/app-protocol` ขั้นแรก [mount canvas](../developer-artis/) จากนั้นตรวจสอบ [Bridge contract](../canvas-agent/)

## กำหนดความรับผิดชอบของ Client และ Server

เบราว์เซอร์เป็นเจ้าของ Artis, snapshots, validation, confirmation และ execution บริการของคุณเป็นเจ้าของข้อมูลรับรองโมเดล, prompts, tool calls และบันทึกการสนทนา แลกเปลี่ยน context, proposals และ receipts ในรูปแบบ JSON

![สแนปช็อต ข้อเสนอ การตรวจสอบ การตัดสินใจโฮสต์ การดำเนินการ และใบรับผล](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> สแนปช็อต ข้อเสนอ การตรวจสอบ การตัดสินใจโฮสต์ การดำเนินการ และใบรับผล

Backend ของคุณต้องมี operations สำหรับรับ proposal จาก message และ snapshot และสำหรับรับ execution receipt และดำเนินงานโมเดลต่อ Operations เหล่านี้กำหนดโดย host ไม่ใช่ SDK HTTP endpoints

## สร้าง Bridge และติดตาม Context

สร้าง Bridge หลังจาก Artis ดำเนินการ `run()` สำเร็จแล้ว:

```ts
import { createArtisCanvasBridge } from '@galacean/artis-agent-sdk'

const bridge = createArtisCanvasBridge(artis, {
  allowedResourceDomains: ['assets.example.com'],
})

const snapshot = await bridge.getSnapshot()
const unsubscribe = bridge.subscribe(delta => {
  // Notify the host context store; send a fresh snapshot before each task.
})

// On unmount: unsubscribe(), bridge.dispose(), then artis.dispose().
```

แทนที่ `assets.example.com` ด้วยโดเมน asset HTTPS ของคุณ และจัดการ access, redirects และ lifecycle เก็บ model keys ไว้นอก frontend, snapshots และ tool arguments

Snapshots ประกอบด้วย elements, selection, viewport, revision และ command capabilities จำกัด context โดยรักษา IDs และ protocol fields ไว้ snapshot ที่ถูกตัดทอนไม่ใช่เอกสารที่สมบูรณ์ การเปลี่ยนแปลง selection ไม่เพิ่ม document revision และ subscriptions ไม่ได้แทนที่การอ่านใหม่ก่อนส่ง

## แยกวิเคราะห์ ตรวจสอบ และดำเนินการ

`HostAgentTransport` ด้านล่างถูก implement โดยแอปพลิเคชันของคุณ ตัวอย่างจัดการหนึ่ง proposal; `confirm()` จัดเตรียม review UI ของคุณ โมเดลอาจส่งคำตอบธรรมดาก่อน ดังนั้นแยกแยะคำตอบจาก proposals ในแอปพลิเคชันโดยรอบ

```ts
import type { createArtisCanvasBridge, CanvasCommandValidation } from '@galacean/artis-agent-sdk'
import { parseCanvasCommandProposal } from '@galacean/artis-agent-sdk/protocol'
import type { CanvasCommandProposal, CanvasCommandResult, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol'

type HostAgentTransport = {
  requestProposal(input: { message: string; snapshot: CanvasSnapshot }): Promise<unknown>
  confirm(proposal: CanvasCommandProposal, validation: CanvasCommandValidation): Promise<boolean>
  recordResult(result: CanvasCommandResult): Promise<void>
}

export async function runCanvasTask (
  bridge: ReturnType<typeof createArtisCanvasBridge>,
  host: HostAgentTransport,
  message: string,
): Promise<CanvasCommandResult> {
  const snapshot = await bridge.getSnapshot()
  const raw = await host.requestProposal({ message, snapshot })
  const proposal = parseCanvasCommandProposal(raw)
  const validation = await bridge.validate(proposal)

  async function reportWithoutExecution (
    status: 'rejected' | 'stale' | 'unsupported',
    errorCode: string,
  ): Promise<CanvasCommandResult> {
    const current = await bridge.getSnapshot()
    const result: CanvasCommandResult = {
      proposalId: proposal.proposalId,
      status,
      previousCanvasRevision: current.canvasRevision,
      canvasRevision: current.canvasRevision,
      commands: proposal.commands.map(command => ({
        commandInstanceId: command.commandInstanceId, status, errorCode,
      })),
      affectedElementIds: [],
      snapshot: current,
      errorCode,
    }
    await host.recordResult(result)
    return result
  }

  if (validation.status !== 'valid') {
    return reportWithoutExecution(validation.status, 'HOST_VALIDATION_FAILED')
  }
  if (validation.requiresConfirmation && !await host.confirm(proposal, validation)) {
    return reportWithoutExecution('rejected', 'USER_REJECTED')
  }

  // execute() checks the current canvas again; confirmation is owned by the host.
  const result = await bridge.execute(proposal)
  await host.recordResult(result)
  return result
}
```

ตัวอย่างดำเนินการ operations ที่ไม่ต้องยืนยันโดยอัตโนมัติ คุณอาจกำหนดให้ต้องยืนยันสำหรับทุก operations แต่ต้องไม่ข้าม `validation.requiresConfirmation` เด็ดขาด แสดง targets, scope และการเปลี่ยนแปลงที่ผ่านการตรวจสอบ ไม่ใช่เพียงสรุปของโมเดล

Production host ต้องผูก responses ที่เข้ามากับผู้ใช้, โปรเจกต์, run และ pending proposal ปัจจุบันด้วย การแยกวิเคราะห์ไม่ได้ยืนยันตัวตนทางธุรกิจ ตรวจสอบซ้ำหาก policy หรือ targets เปลี่ยนระหว่างการยืนยัน: การตรวจสอบ ณ เวลาดำเนินการไม่ได้ขออนุญาตผู้ใช้เพิ่มเติม

## รูปร่างของ Proposal และ Model Tools

ใช้ประเภท `CanvasCommandProposal` สาธารณะและ parser เป็น tool contract ตัวอย่างคำสั่งเดียวนี้กำหนดเป้าหมายที่ headline ใน snapshot ปัจจุบัน:

```ts
const proposal: CanvasCommandProposal = {
  proposalId: crypto.randomUUID(),
  runId: 'host-run-1',
  baseCanvasRevision: snapshot.canvasRevision,
  intent: 'Move the existing headline',
  risk: 'low',
  requiresConfirmation: false,
  commands: [{
    commandInstanceId: crypto.randomUUID(),
    commandId: 'transform.move',
    args: { itemIds: ['title'], deltaPosition: [24, 0] },
  }],
}
```

`title` ต้องมีอยู่ ค้นพบคำสั่งที่อนุญาตจาก snapshot capabilities; อย่าให้โมเดลสร้างคำสั่งขึ้นมาเอง SDK/host policy ตรวจสอบ risk, targets, arguments และ confirmation แยกคำตอบ, tool calls และ receipts ออกจากกัน: การอ้างว่า canvas เปลี่ยนแล้วไม่ใช่ execution receipt

## จัดการความล้มเหลว, Concurrency และการลองใหม่

| ผลลัพธ์ | การดำเนินการของ Host |
| --- | --- |
| `stale` | อ่าน snapshot ใหม่และขอ proposal ที่อัปเดต; อย่าบังคับ proposal เก่าโดยการเปลี่ยน revision |
| `unsupported` / `rejected` | อธิบายผลลัพธ์และปรับคำสั่งหรือ targets; รายงานการปฏิเสธของผู้ใช้เพื่อให้โมเดลไม่ค้างรอ |
| `failed` | ตรวจสอบ snapshot, `persistent` และ `recovery` สำหรับการเปลี่ยนแปลงหรือ rollback ที่ไม่สมบูรณ์ |
| `applied` พร้อมการรายงานที่ล้มเหลว | เก็บ receipt ไว้และลองรายงานใหม่ แทนการสร้าง operation ใหม่ |

Deduplicate ด้วย `proposalId`; อย่าใช้ ID ซ้ำสำหรับ payloads ที่ต่างกัน Bridge caching มีขอบเขตและเป็น local ต่อ instance บันทึก proposal/receipt records อย่างถาวร, ทำให้ local writes เป็นลำดับ และใช้ task record หรือ outbox เมื่อจำเป็น การยกเลิก, การตัดการเชื่อมต่อ, การสลับโปรเจกต์ และการ unmount ก็ต้องยกเลิก requests หรือทิ้ง responses ที่มาช้าด้วย

คำสั่งหลายคำสั่งรวมกันเป็น atomic plan ได้เฉพาะเมื่อ capabilities อนุญาต; ผลกระทบแบบ asynchronous โดยพลการไม่ใช่ transactional Multiuser hosts ยังต้องมี shared revisions และ conditional commits นอกเหนือจาก `canvasRevision` ที่เป็น local ของเบราว์เซอร์

## ขยายเพิ่มเติม

คำสั่งที่กำหนดเองต้องมีทั้ง Artis registration และ SDK/host metadata; ดู [Extend Artis](../developer-extensions/) สำหรับ consultation cards, UI revisions, media และ project services อ่าน [Studio Integration](../developer-studio-integration/) โมดูลเหล่านี้เป็นทางเลือกสำหรับการเชื่อมต่อ agent ขั้นพื้นฐาน
