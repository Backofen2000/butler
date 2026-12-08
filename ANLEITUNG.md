# Butler Version 10 – so spielst du sie ein

Reihenfolge ist wichtig: **1. Datenbank, 2. Push-Funktion, 3. App.**
Home Assistant wird dabei nicht verändert.

## 1. Datenbank (Supabase), ca. 2 Minuten
1. Öffne https://supabase.com/dashboard und dein Projekt **Butler**.
2. Links auf **SQL Editor** klicken, dann **New query**.
3. Die Datei **update-10.sql** öffnen, alles markieren, kopieren und in das leere Feld einfügen.
4. Unten rechts auf **Run** klicken.
5. Unten erscheint: **Butler Version 10: Datenbank ist bereit**. Fertig.
   (Fragt Supabase wegen „destructive operation“ nach: auf **Run this query** klicken. Es wird nichts gelöscht.)
   Die Datei enthält auch das Update von Version 9. Es macht nichts, falls du update-9.sql schon ausgeführt hast.

## 2. Push-Funktion (repariert den Notfall vom Echo Show), ca. 3 Minuten
1. In Supabase links auf **Edge Functions** klicken, dann auf **push**.
2. Oben auf den Reiter **Code** klicken.
3. Im Code-Feld alles markieren (Strg+A bzw. Cmd+A) und löschen.
4. Die Datei **push/index.ts** öffnen, alles kopieren und in das leere Feld einfügen.
5. Unten rechts auf **Deploy** klicken und warten, bis „Deployed“ erscheint.
   Die Geheimnisse (VAPID usw.) bleiben, wie sie sind.

## 3. App (GitHub), ca. 2 Minuten
1. Öffne https://github.com/Backofen2000/butler/upload/main
2. Diese **5 Dateien** in das Feld ziehen: **app.js**, **app.css**, **sw.js**, **version.json**, **index.html**
3. Unten auf **Commit changes** klicken.
4. Ca. 5 Minuten warten, dann die Butler-App auf jedem Gerät einmal ganz schließen und neu öffnen.

Nicht hochladen: update-10.sql, einrichtung.sql, push/index.ts, ANLEITUNG.md.

## 4. Kurz testen
- **Echo Show:** Als Agnes eine ganz normale Anfrage schicken (z. B. „Test, bitte ignorieren“). Auf deinem iPhone muss ein Push ankommen. Danach die Anfrage zurückziehen.
- **Sprech-Modus** (falls eingeschaltet): Auf dem Gerät von Oma/Opa die App öffnen, etwas sagen, auf den Bildschirm tippen.
- **Versionen:** Verwalten → Erweiterte Funktionen → Geräte und Versionen. Alle Ampeln sollten grün sein.

## Neue Schalter (alles Neue ist ab Werk aus)
- **Verwalten → Benutzer → Oma/Opa antippen:** **Sprech-Modus**. Bitte danach auf dem Gerät testen; das iPhone fragt eventuell noch einmal nach dem Mikrofon.
- **Verwalten → Benutzer → Person antippen:** **Darf Fotos freigeben**. Wichtig: Bisher durften Oma und Opa automatisch freigeben. Ab jetzt nur noch, wer diesen Haken hat (der Admin darf immer).
- **„Ich kann das auch“** und **„Wann kommt der Helfer?“** funktionieren ohne Schalter.
