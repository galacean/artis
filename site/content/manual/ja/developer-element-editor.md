# 要素エディタUIの統合

`@galacean/design-system-ui`はReactフォームとHTMLプレビューを提供します。`@galacean/design-system/element-editor`はフレームワーク非依存のスキーマ、フィールドバインディング、編集トランザクションを提供します。選択スコープ、グローバル履歴、権限、ドキュメントの永続化はホストが管理します。

## ビジネス要素の選択

`ElementEditorSchema`で編集可能なフィールドと選択スコープを定義します。パッケージ組み込みのパネルを変更する必要はありません。SVG要素の例:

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

選択ルールは、iframeのクリック/ホバー、ホストのヒットテスト、プログラムによる`select()`、返却メッセージの検証に一貫して適用されます。カードのルールを更新すると、その選択セッションが再作成されます。HTMLとSVGのビジネスフローには明示的な名前空間を指定し、include/excludeセレクタを含めてください。

## フィールドとバインディング

フィールドは`key`、`label`、`control`、`binding`に加え、`options`、`min/max/step`、`defaultValue`、`validate`、`visibleWhen`を宣言できます。

| バインディング | 動作 |
| --- | --- |
| `{ kind: 'style', property }` | 作成済みまたは計算済みのCSSを読み書きします。Tailwindで値を表現できない場合はインラインCSSにフォールバックできます |
| `{ kind: 'attribute', name }` | 正確な属性を読み書きし、大文字小文字を保持します。`null`または空文字列で削除されます |
| `{ kind: 'text' }` | リーフテキストを編集します。構造を保持するため、子要素が存在する場合は書き込みを拒否します |
| `{ kind: 'handler', name }` | ホストが登録した`ElementEditorFieldHandler`に委譲します |

単位なしの値には`number`を、CSS長さには`length`を使用します。`length`フィールドでは、単位、プリセット、カスタムデフォルトを定義できます。`auto`などのキーワードは単位ではなくプリセットです。`calc()`、`var()`、および安全に解析できない値は、暗黙的に上書きせず保持してください。

Tokenの候補は完全一致の場合にのみ表示します。Token、固定値、またはデタッチ値は、ユーザーが明示的に選択した後にのみ書き込みます。`tailwindClassToken`や`detachToken`などの編集意図をトランザクション経由で渡し、最終的なCSS値のみを送信しないでください。

## 履歴と永続化

`SchemaElementEditor`はデフォルトでローカルの元に戻す、やり直す、リセットを提供します。ホスト全体の履歴には`onMutation(mutation)`を渡し、ホストが`undo/redo`を呼び出すようにします。ローカルコントロールを非表示にするには`showActions={false}`を設定します。`changed`がfalseの場合、新しい履歴エントリを記録しないでください。

シンプルなフローでは、`schema`と`element`を渡します。選択変更やパネルのアンマウントをまたいでセッションを保持するには、ホストが`createElementEditorSession()`を作成してキャッシュします。レンダリングごとに新しいセッションを作成しないでください。セッション中はスキーマを安定させ、フィールドや選択ルールが変更された場合は`schema.id` / `sessionKey`を明示的に変更します。

永続化はホストの責務です。HTMLドキュメントの場合、フォーム値のみを保存するとSVG/DOMツリーが失われるため、完全な正規ドキュメントをシリアライズしてください。非同期フォント読み込みから返された元に戻す/やり直す操作を、ホストのトランザクションに含めてください。

## カスタムコントロールとフォント

複雑なフィールドには`ElementEditorFieldHandler`を登録します。カスタムコントロールは`renderField()`を使用し、連続したドラッグ/入力の後に`onInteractionEnd()`を呼び出して履歴グループを閉じます。

`HtmlElementQuickEditPanel` の `renderField` は通常のスタイル行のコントロールを置き換え、`getFieldOptions` はプレースホルダー、行内不透明度の読み取り専用状態、キャンセルコールバックを設定します。`ElementEditorFieldControl` の `dropdown` は選択フィールドのドロップダウンを有効にし、`opacityInputReadOnly` は色フィールドの行内不透明度入力を読み取り専用にします。

フォントの選択肢はホストのフォントライブラリとシステムフォントから取得します。Webフォントを読み込むには、`prepareElementFont()`をホストの`resolveStylesheets`とともに使用します。スタイルは読み込み成功後にのみ適用し、失敗時は新たに追加したスタイルシートを削除して元の値を保持します。フォントURL、プロキシ、永続化はホストが設定します。SDKはビジネスドメインを埋め込みません。

## 統合チェックリスト

- HTML/SVGの選択スコープが分離されており、ポインタ選択がプログラムによる`select()`と一致する。
- フォームを開く、デフォルトを読み取る、要素を切り替える操作がDOMに書き込まない。
- 編集、バッチトランザクション、元に戻す/やり直す、リセットが値とTokenバインディングを復元する。
- 無関係な属性が保持され、テキスト書き込みが子要素を持つ要素を置き換えられない。
- 完全なドキュメントを保存して再度開いた後も、ノードツリー、属性、スタイルが維持される。
