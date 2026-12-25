# Підключення власного агента

Продукти, які вже мають чат і модельний сервіс, можуть інтегрувати лише Artis і публічний Agent SDK. Цей посібник не потребує демона Studio, SQLite або `packages/app-protocol`. Спочатку [змонтуйте полотно](../developer-artis/), потім ознайомтеся з [контрактом Bridge](../canvas-agent/).

## Розподіл обов'язків клієнта та сервера

Браузер відповідає за Artis, знімки стану, валідацію, підтвердження та виконання. Ваш сервіс відповідає за облікові дані моделі, промпти, виклики інструментів і записи розмов. Обмінюйтеся контекстом, пропозиціями та квитанціями у форматі JSON.

![Знімок, пропозиція, перевірка, рішення хоста, виконання та квитанція](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Знімок, пропозиція, перевірка, рішення хоста, виконання та квитанція

Ваш бекенд потребує операцій для отримання пропозиції з повідомлення та знімка стану, а також для прийняття квитанції про виконання та продовження роботи моделі. Це операції, визначені хостом, а не HTTP-ендпоінти SDK.

## Створення Bridge і відстеження контексту

Створіть Bridge після того, як Artis успішно завершив `run()`:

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

Замініть `assets.example.com` на ваші HTTPS-домени ресурсів і налаштуйте доступ, перенаправлення та життєвий цикл. Тримайте ключі моделі поза фронтендом, знімками стану та аргументами інструментів.

Знімки стану містять елементи, виділення, область перегляду, ревізію та можливості команд. Обмежуйте контекст, зберігаючи ідентифікатори та поля протоколу. Урізаний знімок стану не є повним документом. Зміни виділення не збільшують ревізію документа, а підписки не замінюють свіже читання перед надсиланням.

## Розбір, перевірка та виконання

`HostAgentTransport` нижче реалізується вашим застосунком. Приклад обробляє одну пропозицію; `confirm()` надає ваш інтерфейс перевірки. Модель може спочатку повернути звичайну відповідь, тому розрізняйте відповіді та пропозиції в навколишньому застосунку.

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

Приклад автоматично виконує операції, які не потребують підтвердження. Ви можете вимагати підтвердження для всіх операцій, але ніколи не повинні пропускати `validation.requiresConfirmation`. Показуйте цілі, область дії та валідовані зміни, а не лише підсумок моделі.

Продакшн-хост також повинен прив'язувати вхідні відповіді до поточного користувача, проєкту, запуску та очікуваної пропозиції. Розбір не встановлює бізнес-ідентичність. Повторно перевіряйте, якщо політика або цілі змінюються під час підтвердження: валідація під час виконання не отримує додаткової авторизації користувача.

## Структура пропозиції та інструменти моделі

Використовуйте публічний тип і парсер `CanvasCommandProposal` як контракт інструменту. Цей приклад з однією командою націлений на заголовок у поточному знімку стану:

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

`title` має існувати. Виявляйте дозволені команди з можливостей знімка стану; не дозволяйте моделі вигадувати їх. Політика SDK/хоста валідує ризик, цілі, аргументи та підтвердження. Тримайте відповіді, виклики інструментів і квитанції окремо: твердження про зміну полотна не є квитанцією про виконання.

## Обробка збоїв, конкурентності та повторних спроб

| Результат | Дія хоста |
| --- | --- |
| `stale` | Прочитайте новий знімок стану та запитайте оновлену пропозицію; ніколи не примушуйте стару пропозицію, змінюючи її ревізію |
| `unsupported` / `rejected` | Поясніть результат і скоригуйте команди або цілі; повідомте про відхилення користувачем, щоб модель не залишалася в очікуванні |
| `failed` | Перевірте знімок стану, `persistent` і `recovery` на наявність змін або незавершеного відкату |
| `applied` із невдалим звітуванням | Збережіть квитанцію та повторіть звітування, а не перегенеровуйте операцію |

Дедуплікуйте за `proposalId`; ніколи не використовуйте повторно ідентифікатор для різних корисних навантажень. Кешування Bridge обмежене та локальне для екземпляра. Зберігайте записи пропозицій/квитанцій, серіалізуйте локальні записи та використовуйте запис завдання або вихідну чергу, де це необхідно. Скасування, від'єднання, перемикання проєкту та демонтування також вимагають скасування запитів або відкидання пізніх відповідей.

Кілька команд утворюють атомарний план лише там, де це дозволяють можливості; довільні асинхронні ефекти не є транзакційними. Багатокористувацькі хости також потребують спільних ревізій і умовних фіксацій поза межами браузерно-локального `canvasRevision`.

## Подальше розширення

Власні команди потребують як реєстрації в Artis, так і метаданих SDK/хоста; дивіться [Розширення Artis](../developer-extensions/). Для карток консультацій, ревізій інтерфейсу, медіа та проєктних сервісів читайте [Інтеграція зі Studio](../developer-studio-integration/). Ці модулі є необов'язковими для базового підключення агента.
