# Butler – Einrichtung Schritt für Schritt

Diese Anleitung braucht keine Vorkenntnisse. Rechne mit etwa einer Stunde, verteilt auf mehrere Abende ist auch in Ordnung.
**Goldene Regel:** Passwörter und geheime Schlüssel nie in einen Chat oder eine E-Mail kopieren.

---

## Schritt 1: GitHub-Konto (hier liegt später die App)

1. **github.com/signup** öffnen
2. E-Mail, Passwort und Benutzername eingeben (z. B. `mein-butler`)
3. Rätsel lösen, Code aus der E-Mail eintippen
4. Den kostenlosen Tarif (**Free**) wählen

## Schritt 2: Supabase-Projekt (hier liegen später die Daten)

1. **supabase.com** öffnen → **Start your project** → **Continue with GitHub**
2. Organisation: Name `Butler`, Typ *Personal*, Plan **Free**
3. **New project**: Name `butler`, Database Password mit **Generate a password** erzeugen und sicher notieren, Region **Central EU (Frankfurt)** → **Create new project**
4. Zwei Minuten warten, bis das Projekt bereit ist

## Schritt 3: Datenbank einrichten

1. Links im Menü auf **SQL Editor** klicken
2. Die Datei `supabase/einrichtung.sql` öffnen, alles markieren und kopieren
3. In Supabase in das große Textfeld einfügen und unten rechts auf **Run** klicken
4. Unten muss **Success. No rows returned** stehen. Fertig.

## Schritt 4: Admin-Konto anlegen und Anmeldung absichern

1. Links auf **Authentication** → **Users** → **Add user** → **Create new user**
2. E-Mail: `admin@butler.app` (genau so, das ist keine echte Adresse), Passwort selbst ausdenken, Haken bei **Auto Confirm User** → **Create user**
   Der allererste Benutzer wird automatisch Admin. Angemeldet wird sich später nur mit `admin` und dem Passwort.
3. **Authentication** → **Sign In / Providers**: **Allow new users to sign up** ausschalten → **Save**
   (So kann sich niemand Fremdes selbst ein Konto anlegen. Neue Benutzer legst du in der App an.)

## Schritt 5: App mit Supabase verbinden

1. In Supabase: **Project Settings** (Zahnrad) → **Data API**: die **Project URL** kopieren
2. **Project Settings** → **API Keys**: den Schlüssel **anon public** kopieren
   Dieser Schlüssel ist nicht geheim. Den Schlüssel **service_role** niemals verwenden!
3. Beide Werte in die Datei `config.js` eintragen, zwischen die Anführungszeichen

## Schritt 6: App ins Internet stellen (GitHub Pages)

1. Auf github.com oben rechts auf **+** → **New repository**
2. Name `butler`, **Public** auswählen → **Create repository**
   (Im Code stehen keine Geheimnisse. Die Daten liegen geschützt bei Supabase.)
3. Auf **uploading an existing file** klicken, alle Dateien des Butler-Ordners hineinziehen → **Commit changes**
4. **Settings** → **Pages** → bei *Branch* `main` und `/ (root)` wählen → **Save**
5. Nach ein bis zwei Minuten ist die App erreichbar unter
   `https://DEIN-BENUTZERNAME.github.io/butler/`

## Schritt 7: Benachrichtigungen einrichten

1. Die App öffnen, als `admin` anmelden → **Verwalten** → **Benachrichtigungen** → **Schlüsselpaar erzeugen**
   Die zwei angezeigten Werte gleich brauchen, Seite offen lassen.
2. In Supabase: **Edge Functions** → **Deploy a new function** → **Via Editor**
   Name: `push`. Inhalt von `supabase/functions/push/index.ts` einfügen → **Deploy function**
3. **Edge Functions** → **Secrets** → drei Einträge anlegen:
   - `VAPID_PUBLIC_KEY` = erster Wert aus der App
   - `VAPID_PRIVATE_KEY` = zweiter (geheimer) Wert aus der App
   - `VAPID_SUBJECT` = `mailto:` und deine E-Mail-Adresse, z. B. `mailto:name@beispiel.de`
4. **Database** → **Webhooks** (oder **Integrations** → **Database Webhooks**) → **Create a new hook**
   - Name: `push`, Table: `notifications`, Events: nur **Insert**
   - Type: **Supabase Edge Functions**, Function: `push`, Method `POST`
   - Bei HTTP Headers auf **Add auth header with service key** klicken → **Create webhook**

## Schritt 8: Familie einrichten

1. Als `admin` anmelden → **Verwalten** → **Benutzer und Familien** → **Neuer Benutzer**
   Für Oma und Opa Rolle **Oma/Opa** wählen. Bei Helfern Führerschein und Familie ankreuzen.
2. **iPad von Oma und Opa:** in Safari die App-Adresse öffnen → **Teilen** → **Zum Home-Bildschirm**
   Dann den Butler vom Home-Bildschirm öffnen, mit `oma` anmelden.
   Danach **Einstellungen** (Zahnrad) → **Weitere Person anmelden** → `opa`.
   Dort auch **Benachrichtigungen einschalten**.
3. **Handys der Helfer:** genauso, jeder mit seinem eigenen Benutzernamen.
   Auf dem iPhone kommen Benachrichtigungen nur, wenn der Butler über den Home-Bildschirm geöffnet wird.

---

### Was die erste Version kann
- Anmeldung mit Benutzername und Passwort, Rollen Oma/Opa, Helfer, Admin
- Familien und Gruppen, Rangliste nur innerhalb der eigenen Familie
- Einkaufen mit Produktbildern (gut 90 Produkte), eigener Zettel für Oma und Opa gemeinsam
- Fahrdienst (nur mit Führerschein), Arzt und Apotheke, Technik, Kaputt, Besprechen, Sonstiges
- Aufgaben übernehmen, abgeben, erledigen, zurückziehen, mit Nachrichten
- Punkte mit Einspring-Bonus, Ränge, Konfetti
- Push-Benachrichtigungen aufs Handy
- Admin: Benutzer, Passwörter, Familien, Produktfotos aus Open Food Facts

### Neu in Version 2
- Notfallknopf für Oma und Opa: alarmiert sofort alle Helfer, erinnert alle 5 Minuten neu, bis jemand übernimmt
- Termine mit Abfahrtszeit; auf Wunsch wird automatisch ein Fahrdienst angelegt
- Medikamente mit Uhrzeiten und „Genommen“-Knopf; nach einer Stunde ohne Haken bekommt der Admin Bescheid
- Erinnerungen: Termin am Vorabend und eine Stunde vor Abfahrt, offene Aufgaben nach einer Stunde (nachts nicht)
- Update von Version 1: `supabase/update-2.sql` einmal im SQL Editor ausführen

### Neu in Version 3
- „An wen?“: Anfragen gezielt an eine Familie, Gruppe oder Person schicken
- Update: `supabase/update-3.sql` einmal im SQL Editor ausführen

### Neu in Version 4
- **Kacheln und Felder** (Verwalten → Kacheln): jede Kachel an- und abschalten, für Oma oder Opa einzeln, Reihenfolge, Titel, Symbol, Punkte, „Führerschein nötig“, welche Felder das Formular hat. Eigene Kacheln anlegen (z. B. „Garten“).
- **Aufträge am Telefon**: Helfer tippen „Für Oma / Opa eintragen“ und legen Anfragen, Einkäufe und Termine in deren Namen an.
- **Abhaken**: Der Helfer meldet „Ich bin fertig“. Abhaken (und damit Punkte vergeben) können nur der Auftraggeber, wer den Auftrag eingetragen hat, Oma, Opa und der Admin.
- **Belohnungen** wie „Pfannkuchen-Abend bei Oma“: Oma und Opa stellen sie selbst ein (Einstellungen → Belohnungen), der Admin kann sie ändern und ganz abschalten.
- **Rangliste pro Familie, jeden Monat neu**. Ob frühere Monate sichtbar sind, stellt der Admin ein. **Statistik** für den Admin.
- **Sammelkarten und Abzeichen** für die Helfer.
- **Wetter** für Borghorst auf Omas und Opas Startseite (Open-Meteo, kostenlos).
- **Abfallkalender** mit Erinnerung am Vortag; Termine per Rhythmus erzeugen oder aus einer .ics-Datei des Entsorgers übernehmen.
- **Wiederkehrende Aufgaben** (z. B. Rasen mähen alle 2 Wochen, nur April bis Oktober).
- **Täglicher Check-in** „Mir geht es gut“ (erst nach Einschalten unter Kacheln); fehlt er, bekommt der Admin Bescheid.
- **Sprachnachricht**: Sprechen statt tippen, mit Abschrift.
- **Wichtige Nummern**, **Dokumente** und **Fotowand mit Diashow**.
- **Töne** in der geöffneten App (Profil → Ton). Benachrichtigungen bei geschlossener App benutzen immer den Ton des Handys.
- **Home Assistant**: Verwalten → Home Assistant zeigt den fertigen Text für die configuration.yaml.
- Update: `supabase/update-4.sql` einmal im SQL Editor ausführen.

#### Cookidoo-Beispiel für Home Assistant
Mit der Cookidoo-Integration gibt es eine Einkaufsliste als To-do-Liste (z. B. `todo.cookidoo_zusatzliche_einkaufe`). Diese Automation übernimmt neue Butler-Artikel:

```yaml
automation:
  - alias: Butler-Einkauf nach Cookidoo
    trigger:
      - platform: state
        entity_id: sensor.butler_einkaufsliste
    action:
      - repeat:
          for_each: "{{ state_attr('sensor.butler_einkaufsliste', 'einkaufsliste') }}"
          sequence:
            - service: todo.add_item
              target:
                entity_id: todo.cookidoo_zusatzliche_einkaufe
              data:
                item: "{{ repeat.item }}"
```

### Später geplant
Echo Show (über Home Assistant oder einen eigenen Alexa-Skill).
