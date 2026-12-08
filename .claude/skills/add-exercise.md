# Übung hinzufügen — Bioforce App

Recherchiert eine Fitnessübung mit mehreren parallelen Agenten und erstellt ein interaktives HTML-Artifact zum Einzel-Klick-Upload nach GitHub.

## Aufruf
`/add-exercise Klimmzüge` — oder ohne Argument, dann wird gefragt.

---

## Schritt 1 — Übungsname klären

Wenn kein Argument übergeben wurde, frage:
> **"Welche Übung soll hinzugefügt werden? (z.B. Klimmzüge, Bizeps Curl, Kniebeugen)"**

---

## Schritt 2 — Workflow starten

Lade das `workflow-authoring` Skill und starte dann diesen Workflow. Übergib den Übungsnamen als `args`:

```javascript
export const meta = {
  name: 'add-exercise',
  description: 'Research exercise and find image in parallel',
  phases: [{ title: 'Recherche' }]
};

const name = args;

const RESEARCH_SCHEMA = {
  type: 'object',
  required: ['name','cat','muscle','equipment','bi','description','steps'],
  properties: {
    name:        { type: 'string' },
    cat:         { type: 'string', enum: ['push','pull','legs'] },
    muscle:      { type: 'string' },
    equipment:   { type: 'string', enum: ['kurzhantel','bioforce','körpergewicht','langhantel','maschine'] },
    bi:          { type: 'boolean' },
    description: { type: 'string' },
    steps:       { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 3 }
  }
};

const IMAGE_SCHEMA = {
  type: 'object',
  required: ['image_url'],
  properties: {
    image_url: { type: 'string' },
    source:    { type: 'string' }
  }
};

const [research, imageResult] = await parallel([

  () => agent(
    `Du bist Fitness-Experte. Recherchiere "${name}" und liefere strukturierte Daten auf Deutsch.
    - name: korrekter deutscher Name
    - cat: "push" (Drücken/Strecken), "pull" (Ziehen) oder "legs" (Beine/Gesäß)
    - muscle: Haupt- und Nebenmuskeln, kommagetrennt (z.B. "Brust, Schultern, Trizeps")
    - equipment: Gerät das primär genutzt wird
    - bi: true = beide Seiten gleichzeitig; false = eine Seite nach der anderen
    - description: 1–2 präzise Ausführungshinweise auf Deutsch (Sicherheit, Häufige Fehler)
    - steps: 2–3 kurze Ausführungsschritte auf Deutsch (Startposition → Bewegung → Endposition)`,
    { label: 'research', phase: 'Recherche', schema: RESEARCH_SCHEMA }
  ),

  () => agent(
    `Suche im Internet ein Anleitungsbild für die Fitnessübung "${name}".
    Nutze WebSearch. Kriterien: korrekte Ausführung erkennbar, kein Wasserzeichen, gute Bildqualität.
    Bevorzuge Bilder von Fitness-Websites (musclewiki.com, bodybuilding.com, etc.).
    Liefere die direkte Bild-URL und die Quelle.`,
    { label: 'image-search', phase: 'Recherche', schema: IMAGE_SCHEMA }
  )

]);

return { exercise: research, image: imageResult };
```

---

## Schritt 3 — Nächste Bildnummer bestimmen

Hole die aktuelle `exercises.json` und ermittle `imageNumber`:

```javascript
const res = await fetch('https://raw.githubusercontent.com/jesper-reuss-lang/Bioforce-app/main/exercises.json?t=' + Date.now());
const data = await res.json();
const maxNum = data.exercises.reduce((m, e) => Math.max(m, e.imageNumber || 0), 0);
const nextImageNumber = maxNum + 1;
```

---

## Schritt 4 — Upload-Artifact erstellen

Lade das `artifact-design` Skill und erstelle eine HTML-Seite mit diesen Eigenschaften:

### Aussehen
- Dunkles Theme passend zur Bioforce App (`#1a1a2e` Hintergrund, `#e94560` Akzent)
- Responsiv, funktioniert auf Mobilgeräten
- Zweispaltig auf Desktop, einspaltig auf Handy

### Inhalt des Artifacts

**Bereich 1 — Übungsdaten (vorausgefüllt, editierbar):**
- Übungsname (Text-Input)
- Kategorie (Select: push / pull / legs)
- Muskelgruppen (Text-Input)
- Equipment (Select: kurzhantel / bioforce / körpergewicht / langhantel / maschine)
- Beidseitig (Checkbox: "Ja — beide Seiten gleichzeitig")
- Beschreibung (Textarea, 3 Zeilen)
- Schritt 1, Schritt 2, Schritt 3 (je ein Text-Input)

**Bereich 2 — Bild:**
- Zeige die gefundene `image_url` als anklickbaren Referenz-Link + Vorschau (falls CORS erlaubt)
- Datei-Upload-Button (`<input type="file" accept="image/*">`) — das ist das eigentliche Upload-Bild
- Bildvorschau nach Auswahl

**Bereich 3 — GitHub Upload:**
- Label: "GitHub Token" mit Info-Text: *"Personal Access Token mit `contents:write` — aus App-Einstellungen kopieren"*
- Password-Input für das Token (localStorage speichern als `gh_upload_token`)
- Großer "📤 Zu GitHub hochladen" Button
- Status-Anzeige (Ladeanimation + Schritt-für-Schritt-Fortschritt)

### Upload-Logik (JavaScript im Artifact)

```javascript
async function uploadToGitHub() {
  const token = document.getElementById('token').value;
  const owner = 'jesper-reuss-lang';
  const repo  = 'Bioforce-app';
  const branch = 'main';

  // 1. exercises.json laden
  setStatus('📋 exercises.json laden...');
  const getRes = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/contents/exercises.json`,
    { headers: { Authorization: `token ${token}`, Accept: 'application/vnd.github.v3+json' } }
  );
  const fileData = await getRes.json();
  if (!getRes.ok) throw new Error(fileData.message);

  // UTF-8 korrekt dekodieren (TextDecoder)
  const binary = atob(fileData.content.replace(/\n/g,''));
  const bytes  = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const exercises = JSON.parse(new TextDecoder('utf-8').decode(bytes));

  // 2. Nächste Bildnummer
  const imgNum = exercises.exercises.reduce((m, e) => Math.max(m, e.imageNumber || 0), 0) + 1;

  // 3. Bild hochladen
  setStatus(`📸 Bild hochladen (${imgNum}.jpg)...`);
  const imageFile = document.getElementById('imageInput').files[0];
  const imageBase64 = await fileToBase64(imageFile);
  const imgPath = `Bilder/Kr%C3%A4ftigung/${imgNum}.jpg`;
  const imgRes = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/contents/${imgPath}`,
    {
      method: 'PUT',
      headers: { Authorization: `token ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: `Add image: ${name} (${imgNum}.jpg)`, content: imageBase64, branch })
    }
  );
  if (!imgRes.ok) throw new Error((await imgRes.json()).message);

  // 4. exercises.json aktualisieren
  setStatus('📝 exercises.json aktualisieren...');
  const steps = [step1, step2, step3].filter(Boolean);
  exercises.exercises.push({ name, cat, muscle, equipment, bi, imageNumber: imgNum, description, steps });
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(exercises, null, 2))));
  const jsonRes = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/contents/exercises.json`,
    {
      method: 'PUT',
      headers: { Authorization: `token ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: `Add exercise: ${name}`, content, sha: fileData.sha, branch })
    }
  );
  if (!jsonRes.ok) throw new Error((await jsonRes.json()).message);

  setStatus(`✅ "${name}" erfolgreich hochgeladen!`);
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
```

### Wichtige Details
- Validierung vor Upload: Name, Schritt 1, Bild und Token müssen ausgefüllt sein
- Token wird in `localStorage.setItem('gh_upload_token', token)` gespeichert und beim Start vorgeladen
- Die `imageNumber` im Artifact wird dynamisch beim Upload berechnet (nicht aus dem Workflow-Ergebnis), damit sie aktuell ist
- Fehlermeldungen klar auf Deutsch anzeigen
- Nach erfolgreichem Upload: Link zur App anzeigen und Felder leeren

---

## Abschluss

Nach dem Erstellen des Artifacts schreibe eine kurze Zusammenfassung:
- Was die Agenten gefunden haben
- Welche Bildquelle vorgeschlagen wird
- Reminder: GitHub Token aus App-Einstellungen kopieren
