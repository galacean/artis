# Integration der Element-Editor-Benutzeroberfläche

`@galacean/design-system-ui` stellt React-Formulare und HTML-Vorschauen bereit. `@galacean/design-system/element-editor` stellt framework-unabhängige Schemas, Feldbindungen und Bearbeitungstransaktionen bereit. Der Host verwaltet den Auswahlbereich, den globalen Verlauf, Berechtigungen und die Dokumentpersistenz.

## Geschäftselemente auswählen

Definieren Sie bearbeitbare Felder und den Auswahlbereich mit `ElementEditorSchema`; das integrierte Panel des Pakets muss nicht geändert werden. Beispiel für SVG-Elemente:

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

Auswahlregeln gelten konsistent für iframe-Klicks/Hover, Host-Hit-Testing, programmatisches `select()` und die Validierung zurückgegebener Nachrichten. Das Aktualisieren der Regeln einer Karte erstellt ihre Auswahlsitzung neu. Geben Sie HTML- und SVG-Geschäftsabläufen explizite Namespaces sowie Include-/Exclude-Selektoren.

## Felder und Bindungen

Felder können `key`, `label`, `control` und `binding` sowie `options`, `min/max/step`, `defaultValue`, `validate` und `visibleWhen` deklarieren.

| Bindung | Verhalten |
| --- | --- |
| `{ kind: 'style', property }` | Liest/schreibt verfasstes oder berechnetes CSS; kann auf Inline-CSS zurückfallen, wenn Tailwind einen Wert nicht ausdrücken kann |
| `{ kind: 'attribute', name }` | Liest/schreibt das exakte Attribut und bewahrt die Groß-/Kleinschreibung; `null` oder eine leere Zeichenkette entfernt es |
| `{ kind: 'text' }` | Bearbeitet Blatttext; lehnt Schreibvorgänge ab, wenn untergeordnete Elemente vorhanden sind, um die Struktur zu bewahren |
| `{ kind: 'handler', name }` | Delegiert an einen vom Host registrierten `ElementEditorFieldHandler` |

Verwenden Sie `number` für einheitenlose Werte und `length` für CSS-Längen. Ein `length`-Feld kann Einheiten, Voreinstellungen und einen benutzerdefinierten Standardwert definieren; Schlüsselwörter wie `auto` sind Voreinstellungen, keine Einheiten. Bewahren Sie `calc()`, `var()` und Werte, die nicht sicher geparst werden können, anstatt sie stillschweigend zu überschreiben.

Zeigen Sie einen Token-Vorschlag nur bei einer exakten Übereinstimmung an. Schreiben Sie ein Token, einen festen Wert oder einen losgelösten Wert erst nach einer expliziten Benutzerentscheidung. Übergeben Sie die Bearbeitungsabsicht wie `tailwindClassToken` und `detachToken` durch die Transaktion; senden Sie nicht nur den endgültigen CSS-Wert.

## Verlauf und Persistenz

`SchemaElementEditor` bietet standardmäßig lokales Rückgängigmachen, Wiederholen und Zurücksetzen. Für einen hostweiten Verlauf übergeben Sie `onMutation(mutation)` und lassen den Host `undo/redo` aufrufen; setzen Sie `showActions={false}`, um lokale Steuerelemente auszublenden. Zeichnen Sie keinen neuen Verlaufseintrag auf, wenn `changed` false ist.

Für einfache Abläufe übergeben Sie eine `schema` und `element`. Um eine Sitzung über Auswahländerungen oder das Unmounten des Panels hinweg zu erhalten, lassen Sie den Host `createElementEditorSession()` erstellen und zwischenspeichern; erstellen Sie nicht bei jedem Rendern eine neue Sitzung. Halten Sie das Schema während einer Sitzung stabil und ändern Sie `schema.id` / `sessionKey` explizit, wenn sich Felder oder Auswahlregeln ändern.

Die Persistenz obliegt dem Host. Serialisieren Sie für HTML-Dokumente das vollständige kanonische Dokument, anstatt nur Formularwerte zu speichern, da sonst der SVG/DOM-Baum verloren ginge. Beziehen Sie Rückgängig-/Wiederholen-Operationen, die aus dem asynchronen Laden von Schriftarten zurückgegeben werden, in die Host-Transaktion ein.

## Benutzerdefinierte Steuerelemente und Schriftarten

Registrieren Sie `ElementEditorFieldHandler` für komplexe Felder. Benutzerdefinierte Steuerelemente verwenden `renderField()` und rufen `onInteractionEnd()` nach kontinuierlichem Ziehen/Eingeben auf, um die Verlaufsgruppe zu schließen.

Bei `HtmlElementQuickEditPanel` ersetzt `renderField` das Steuerelement einer normalen Stilzeile; `getFieldOptions` legt Platzhalter, Schreibschutz der Inline-Deckkraft und Abbruch-Callback fest. Bei `ElementEditorFieldControl` aktiviert `dropdown` eine Auswahlliste für Auswahlfelder; `opacityInputReadOnly` macht die Inline-Deckkrafteingabe eines Farbfelds schreibgeschützt.

Schriftartauswahlen stammen aus Host-Schriftartbibliotheken und Systemschriftarten. Verwenden Sie `prepareElementFont()` mit dem `resolveStylesheets` des Hosts, um Web-Schriftarten zu laden. Wenden Sie Stile erst nach erfolgreichem Laden an; entfernen Sie bei einem Fehler neu hinzugefügte Stylesheets und bewahren Sie den ursprünglichen Wert. Der Host konfiguriert Schriftart-URLs, Proxys und Persistenz; das SDK bettet keine Geschäftsdomänen ein.

## Integrations-Checkliste

- HTML/SVG-Auswahlbereiche sind isoliert und die Zeigerauswahl stimmt mit dem programmatischen `select()` überein.
- Das Öffnen des Formulars, das Lesen von Standardwerten und das Wechseln von Elementen schreiben nicht in das DOM.
- Bearbeitungen, Batch-Transaktionen, Rückgängig/Wiederholen und Zurücksetzen stellen Werte und Token-Bindungen wieder her.
- Unabhängige Attribute bleiben erhalten und Textschreibvorgänge können keine Elemente mit untergeordneten Elementen ersetzen.
- Nach dem Speichern und erneuten Öffnen des vollständigen Dokuments bleiben der Knotenbaum, die Attribute und die Stile intakt.
