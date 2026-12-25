# Praxis: Von der Idee zum auslieferbaren Werk

Erstellen Sie ein bearbeitbares Plakat und einen Anmeldeprototyp für den Luma-Kreativworkshop. Zur Auslieferung von weiter bearbeitbarem Webseitenquellcode siehe [Praxisbeispiel dateibasierte Werke](../studio-file-works/).

## 1. Arbeitsbereich vorbereiten

Im [Arbeitsbereich](../studio-workspace/) werden Dialogmodell und Bilddienst getrennt konfiguriert. Ohne Bilddienst können Sie die Übung mit einem lokalen Bild durchführen. Den API key tragen Sie nur in den Einstellungen ein.

## 2. Projekt erstellen und Richtung besprechen

Lassen Sie den Agenten zunächst die Designrichtung bestätigen.

```text
为 Luma 创作工作坊设计一张竖版活动海报。
主题是“把灵感变成作品”，面向初次尝试 AI 创作的人。
先讨论视觉方向，用问题卡确认缺少的关键需求，再生成素材。
标题和说明文字需要在画布上单独编辑。
```

Hauptmotiv, Titel und Beschreibung sollten drei unabhängige Elemente sein. Ist Text erst einmal in eine Bitmap gezeichnet, lässt er sich nicht separat als Textebene bearbeiten.

## 3. Kreativanforderungen ergänzen und bestätigen

Fordern Sie beispielsweise ein helles Hauptbild im Hochformat mit Platz für den Titel oben und ohne Text im Bild an. Prüfen Sie vor der Generierung Anzahl und unverändert zu übernehmende Texte. Bei klaren Anforderungen kann der Agent direkt ausführen; wenn Sie den [Plan zuerst prüfen](../studio-creative/) möchten, geben Sie dies in der Anfrage an.

![Fragekarte mit Bildauswahl, eigenen Antworten und Bestätigung](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Fragekarte mit Bildauswahl, eigenen Antworten und Bestätigung

## 4. Das Ergebnis in ein bearbeitbares Layout verwandeln

Prüfen Sie nach der Generierung zunächst Medienkarte und Leinwand. Ist das Hauptmotiv bereits auf der Leinwand, müssen Sie es nicht erneut hinzufügen; andernfalls ziehen Sie das Bild auf die Leinwand. Erfolgreiche Generierung, Hinzufügen zur Leinwand und erfolgreiches Speichern sind drei verschiedene Zustände.

Platzieren Sie Titel und Beschreibung über dem Hauptbild. Wird der Text vom Bild verdeckt, prüfen Sie zuerst die [Ebenenreihenfolge](../canvas-editing/).

![Ergebniskarte des generierten Bildes und Folgeaktionen](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/sXeGS528tVMAAAAAQZAAAAgADuimAQFr/original)

> Ergebniskarte des generierten Bildes und Folgeaktionen

![Generiertes Poster auf der englischen Canvas](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/cWnDTaEKoTAAAAAAQWAAAAgADuimAQFr/original)

> Generiertes Poster auf der englischen Canvas

Ein separater Auswahlrahmen und eine Textwerkzeugleiste kennzeichnen einzeln editierbaren Text; das Hauptbild bleibt eine Bitmap. Prüfen Sie Stapelung und Lesbarkeit vor dem Export.

Senden Sie den Titel als Referenz an den Agenten und begrenzen Sie den Änderungsumfang.

```text
把引用的标题向上移动一点，并提高字号。
保持主图、背景和说明文字不变。
```

Änderungen ohne Bestätigungsbedarf werden automatisch wirksam. Ist eine [Prüfung](../agent-proposals/) erforderlich, kontrollieren Sie, ob der Vorschlag nur den Titel betrifft.

Bilder können nach der Auswahl über die Werkzeugleiste zugeschnitten werden. Eine Erweiterung benötigt einen Bilddienst mit dieser Funktion; prüfen Sie vorher Einstellungen und Erweiterungsbereich. Das Rückgängigmachen von Leinwandaktionen widerruft keine bereits gesendeten Mediengenerierungsanfragen. Siehe [Mediengenerierung und Wiederverwendung](../studio-media/).

## 5. Synchronisierung prüfen und Plakat exportieren

Mehrere Fenster teilen den Leinwandinhalt; Auswahl, Zoom und Rückgängig-Verlauf sind unabhängig.

Prüfen Sie vor dem Schließen oder Neuladen den Speicherstatus in der Titelleiste. Wird eine erneute Verbindung oder ein Speicherfehler angezeigt, lassen Sie die Seite offen und folgen Sie den Hinweisen. Ungespeicherte Änderungen bleiben durch Neuladen nicht erhalten.

Wählen Sie die auszuliefernden Inhalte und öffnen Sie „Auswahl exportieren“. Wählen Sie Bildformat und Größe und exportieren Sie mehrere Bilder bei Bedarf einzeln oder zusammen. Öffnen Sie die heruntergeladenen Dateien und prüfen Sie Schärfe und Bildaufbau. Die Projektspeicherung erhält den bearbeitbaren Zustand, der Bildexport erzeugt die Auslieferungsdatei. Siehe [Speichern, Wiederherstellen und Exportieren](../studio-delivery/).

## 6. Anmeldeprototyp für dieselbe Veranstaltung erstellen

Erstellen Sie im selben Projekt einen neuen Dialog und besprechen Sie die Anforderungen zunächst mit einem allgemeinen Agenten:

```text
为 Luma 创作工作坊制作桌面端报名页面，包含活动介绍、课程安排和报名表单。
先确认设计方向与图片策略，再生成交互原型。
表单仅用于演示，不连接真实报名服务。
```

In den UI-Designvorlieben lassen sich Zielgerät und Designrichtlinien festlegen. Das Standardansichtsfenster beträgt auf dem Desktop 1440×900 und auf dem Mobiltelefon 390×844.

Prüfen Sie Layout und Interaktionen sowie die bereits erfolgte Canvas-Einfügung. Für einen weiteren Entwurf referenzieren Sie den Prototyp, beschreiben Änderungen und wählen Aktualisierung oder eigene Alternative. Prüfen Sie Namen und Versionsmenüs. Eine historische Vorschau wechselt nicht die auf der Canvas verwendete Version.

![UI-Design-Einstellungen für Prototyp, Desktop und Designsystem](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pDSETYLJ5NsAAAAAQEAAAAgADuimAQFr/original)

> UI-Design-Einstellungen für Prototyp, Desktop und Designsystem

![Integrierte Designsysteme und Artis-Standard-Vorschau](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/IRFTT6K0SykAAAAAQJAAAAgADuimAQFr/original)

> Integrierte Designsysteme und Artis-Standard-Vorschau

![Anmeldeprototyp auf der Canvas](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/PhOBSpMHDV4AAAAAQXAAAAgADuimAQFr/original)

> Anmeldeprototyp auf der Canvas

![Artefaktkarte mit v1 und Zur Canvas hinzugefügt](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/idcUQKXBJtUAAAAAQHAAAAgADuimAQFr/original)

> Artefaktkarte mit v1 und Zur Canvas hinzugefügt

Prüfen Sie nach dem Export als HTML oder ZIP die entpackten Seiten und Ressourcen. Beispielinteraktionen des Prototyps bedeuten nicht, dass bereits ein Geschäftsbackend angebunden ist. Die unterschiedlichen Zwecke visueller Entwürfe und Designrichtlinien stehen unter [UI-Prototypen, visuelle Entwürfe und Designrichtlinien](../studio-ui-design/).

![HTML-Prototypoptionen beim Auswahl-Export](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pH1tQKk_Kq8AAAAAQNAAAAgADuimAQFr/original)

> HTML-Prototypoptionen beim Auswahl-Export

Fahren Sie mit [Kreativer Beratung](../studio-creative/) oder [Zusammenarbeit in mehreren Fenstern](../studio-collaboration/) fort; bei Problemen siehe [Häufige Fragen](../faq/).
