# Подключение собственного агента

Продукты, уже имеющие чат и сервис модели, могут внедрить только Artis и публичный Agent SDK. Это руководство не требует демона Studio, SQLite или `packages/app-protocol`. Сначала [смонтируйте холст](../developer-artis/), затем ознакомьтесь с [контрактом Bridge](../canvas-agent/).

## Распределение обязанностей клиента и сервера

Браузер отвечает за Artis, снимки, валидацию, подтверждение и выполнение. Ваш сервис отвечает за учётные данные модели, промпты, вызовы инструментов и записи разговоров. Обменивайтесь контекстом, предложениями и квитанциями в формате JSON.

![Снимок, предложение, проверка, решение хоста, выполнение и квитанция](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Снимок, предложение, проверка, решение хоста, выполнение и квитанция

Вашему бэкенду нужны операции для получения предложения из сообщения и снимка, а также для приёма квитанции о выполнении и продолжения задачи модели. Это операции, определяемые хостом, а не HTTP-эндпоинты SDK.

## Создание Bridge и отслеживание контекста

Создайте Bridge после того, как Artis успешно завершил `run()`:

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

Замените `assets.example.com` на ваши HTTPS-домены ресурсов и настройте доступ, перенаправления и жизненный цикл. Не допускайте попадания ключей модели во фронтенд, снимки и аргументы инструментов.

Снимки включают элементы, выделение, область просмотра, ревизию и возможности команд. Ограничивайте контекст, сохраняя идентификаторы и поля протокола. Усечённый снимок не является полным документом. Изменения выделения не увеличивают ревизию документа, а подписки не заменяют свежее чтение перед отправкой.

## Разбор, проверка и выполнение

`HostAgentTransport` ниже реализуется вашим приложением. Пример обрабатывает одно предложение; `confirm()` предоставляет ваш интерфейс проверки. Модель может сначала вернуть обычный ответ, поэтому различайте ответы и предложения в окружающем приложении.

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

Пример автоматически выполняет операции, не требующие подтверждения. Вы можете требовать подтверждение для всех операций, но никогда не должны пропускать `validation.requiresConfirmation`. Показывайте цели, область действия и провалидированные изменения, а не только сводку модели.

Продакшн-хост также должен привязывать входящие ответы к текущему пользователю, проекту, запуску и ожидающему предложению. Разбор не устанавливает бизнес-идентичность. Повторно проверяйте, если политика или цели меняются во время подтверждения: валидация во время выполнения не получает дополнительной авторизации пользователя.

## Структура предложения и инструменты модели

Используйте публичный тип `CanvasCommandProposal` и парсер как контракт инструмента. Этот пример с одной командой нацелен на заголовок в текущем снимке:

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

`title` должен существовать. Определяйте допустимые команды из возможностей снимка; не позволяйте модели изобретать их. Политика SDK/хоста валидирует риск, цели, аргументы и подтверждение. Держите ответы, вызовы инструментов и квитанции раздельно: утверждение об изменении холста не является квитанцией о выполнении.

## Обработка сбоев, конкурентности и повторов

| Результат | Действие хоста |
| --- | --- |
| `stale` | Прочитайте новый снимок и запросите обновлённое предложение; никогда не форсируйте старое предложение, изменяя его ревизию |
| `unsupported` / `rejected` | Объясните результат и скорректируйте команды или цели; сообщите об отклонении пользователем, чтобы модель не оставалась в ожидании |
| `failed` | Проверьте снимок, `persistent` и `recovery` на предмет изменений или неполного отката |
| `applied` с неудачной отправкой отчёта | Сохраните квитанцию и повторите отправку отчёта, а не перегенерируйте операцию |

Дедуплицируйте по `proposalId`; никогда не используйте один ID для разных полезных нагрузок. Кэширование Bridge ограничено и локально для экземпляра. Сохраняйте записи предложений/квитанций, сериализуйте локальные записи и используйте запись задачи или outbox при необходимости. Отмена, отключение, переключение проекта и размонтирование также требуют отмены запросов или отбрасывания поздних ответов.

Несколько команд образуют атомарный план только там, где это позволяют возможности; произвольные асинхронные эффекты не транзакционны. Многопользовательским хостам также нужны общие ревизии и условные коммиты сверх браузерно-локального `canvasRevision`.

## Дальнейшее расширение

Пользовательские команды требуют как регистрации в Artis, так и метаданных SDK/хоста; см. [Расширение Artis](../developer-extensions/). Для карточек консультаций, ревизий UI, медиа и сервисов проектов читайте [Интеграция со Studio](../developer-studio-integration/). Эти модули необязательны для базового подключения агента.
