# Ansichtsfenster, Verlauf und Tastenkürzel

Ansichtsfenster-Steuerelemente ändern, wie du die Arbeitsfläche siehst; sie ändern nicht direkt die Elemente. Der Bearbeitungsverlauf ermöglicht es dir, vom Produkt aufgezeichnete Änderungen rückgängig zu machen oder wiederherzustellen.

## Verschieben und Zoomen

Verwende die Zoom-Steuerelemente, um die Arbeitsfläche zu vergrößern oder zu verkleinern, und verschiebe die Ansicht, um einen anderen Bereich zu sehen. **Arbeitsfläche einpassen** zeigt die Gesamtkomposition; **Auswahl fokussieren** bringt ausgewählte Elemente in den sichtbaren Bereich. In Agent Studio bietet das obere Zoom-Menü 50 %, 100 %, 150 % und 200 %, und die Plus-/Minus-Schaltflächen passen den Zoom um 5 % an. Integrierte Hosts platzieren diese Steuerelemente gemäß ihrer eigenen Benutzeroberfläche. Der Zoom ändert das Ansichtsfenster, nicht die Abmessungen der Elemente; das Verschieben bewegt den angezeigten Bereich.

Wenn du ein Element nicht finden kannst, verwende zuerst **Arbeitsfläche einpassen**. Um nur die aktuelle Auswahl zu prüfen, wähle **Auswahl fokussieren**. Das Zurücksetzen des Zooms verschiebt oder löscht keine Elemente.

## Rückgängig und Wiederherstellen

Rückgängig und Wiederherstellen machen Befehle rückgängig, die im Bearbeitungsverlauf aufgezeichnet wurden, oder stellen sie wieder her. In Agent Studio werden generierte Aufgaben und das Laden externer Ressourcen nicht als einzelne rückgängig machbare Arbeitsflächenbefehle aufgezeichnet. Integrierte Hosts definieren ihren eigenen Verlaufsbereich. Prüfe die Arbeitsfläche, bevor du wiederholt rückgängig machst, um zu vermeiden, dass du nicht zusammenhängende Änderungen zurücksetzt.

Verwende in Agent Studio die oberen Rückgängig-/Wiederherstellen-Schaltflächen oder deren Tastenkürzel. Das Anwenden eines Agent-Vorschlags ändert die Arbeitsfläche. Wenn das Ergebnis nicht deinen Erwartungen entspricht, prüfe die Arbeitsfläche und mache den betreffenden Vorgang rückgängig, bevor du eine weitere Änderung anforderst.

Bei zusammenarbeitenden Fenstern im selben Projekt verfolgt Rückgängig die im aktuellen Fenster initiierten Änderungen. Bearbeitungen aus einem anderen Fenster gelangen nicht direkt in dessen Rückgängig-Stapel; das Ergebnis von Rückgängig wird mit der gemeinsam genutzten Arbeitsfläche synchronisiert. Auswahl, Verschieben und Zoom bleiben lokal. Siehe [Arbeitsflächen-Zusammenarbeit über Fenster hinweg](../studio-collaboration/).

## Tastenkürzel

Tastenkürzel sind Teil der Artis-Arbeitsflächeninteraktion. Gängige Standardbelegungen sind:

| Aktion | macOS | Windows |
| --- | --- | --- |
| Rückgängig | Cmd+Z | Ctrl+Z |
| Wiederherstellen | Cmd+Shift+Z | Ctrl+Shift+Z |
| Auswahl löschen | Delete | Delete |
| Gruppieren / Gruppierung aufheben | Cmd+G / Cmd+Shift+G | Ctrl+G / Ctrl+Shift+G |
| Alles auswählen | Cmd+A | Ctrl+A |
| Vergrößern / Verkleinern | Cmd+= / Cmd+- | Ctrl+= / Ctrl+- |
| Zoom zurücksetzen | Cmd+0 | Ctrl+0 |
| Ansichtsfenster einpassen | Cmd+Shift+0 | Ctrl+Shift+0 |
| Aktuellen Bearbeitungszustand verlassen | Esc | Esc |

Agent Studio verwendet `Cmd` unter macOS und `Ctrl` unter Windows. Integrierte Hosts können die Standardbelegungen ändern oder deaktivieren; folge den im Produkt angezeigten Tastenkürzeln.

In Agent Studio wählt `V` das Auswahlwerkzeug, `H` wählt das Handwerkzeug und `Esc` verlässt den aktuellen Bearbeitungszustand. Wenn ein Eingabefeld den Fokus hat, haben dessen Textbearbeitungs-Tastenkürzel Vorrang. Integrierte Hosts zeigen neu zugewiesene Tastenkürzel in der Benutzeroberfläche an.

## Bearbeitungsschutz

Prüfe die Auswahl, bevor du löschst oder umfangreiche Änderungen vornimmst. Agent Studio sperrt die Bearbeitungssteuerelemente im aktuellen Fenster, während Arbeitsflächenvorgänge angewendet werden; warte auf den Abschluss und prüfe das Ergebnis, bevor du fortfährst. Integrierte Hosts definieren ihr eigenes Sperrverhalten.
