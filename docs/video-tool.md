# Lokale videotool

Florian en een bot monteren samen. De bot vult een JSON-project (de tijdlijn). Florian schuift en tunet in de UI. De UI schrijft dezelfde JSON terug. Een render-script maakt er met ffmpeg een mp4 van, op de laptop waar de bronbeelden staan.

De tool hoort bij de lokale muziekstudio: die draait op `wip/local-changes-2910` via `npm run dev` en de route `/music`, en staat niet op de publieke site. Deze videotool zit wel in een branch naar `master`, dus ze mag alleen in development bestaan.

## Starten

```bash
npm install
npm run video
```

Dat is `vite --open /video`. `npm run dev` en daarna [http://localhost:5173/video](http://localhost:5173/video) doet hetzelfde.

De route `/video` wordt alleen geregistreerd als `import.meta.env.DEV` waar is. `npm run build` (wat Vercel draait) laat de pagina en haar chunk weg. Een productie-deploy heeft geen editor, geen voorbeeldproject en geen route die lokale bestanden uitleest.

De dev-server serveert daarnaast alleen tijdens `vite` (niet bij `vite build` of `vite preview`) bestanden via `/__video/media?dir=&file=`. Die route leest een bestand onder de map die je in `proxymap` of `bronmap` zet. Zet de dev-server niet op het netwerk als die mappen persoonlijke beelden bevatten: Vite luistert standaard op localhost.

## Projectformaat

Bestanden heten `iets.project.json` en hebben `schemaVersion: 1`. Een leeg voorbeeld staat in `examples/video/sample.project.json`. Persoonlijke projecten horen in `video-projects/` en worden niet gecommit.

De canonieke vorm gebruikt tracks, zodat het bestand kan meegroeien zonder een tweede schema:

| Veld | Betekenis |
| --- | --- |
| `meta` | titel, `resolution` (1920×1080), `fps` (`{ "num": 30000, "den": 1001 }` of `"30000/1001"`), `sourceDir`, `proxyDir` |
| `styleId` | id van de laatst toegepaste stijl |
| `color` | globale `brightness`, `contrast`, `saturation`, `gamma`, optioneel `lut` |
| `audio.talk` / `audio.bed` | loudnorm-doelen. Standaard talk −16 LUFS / TP −1.5 / LRA 11, bed −32 / −9 / 11 |
| `defaults` | tekststijl, standaardovergang en muziekniveaus voor nieuwe blokken |
| `tracks[]` | `role: "video" \| "overlay" \| "music"`, met `z` en `opacity` waar dat bij de rol hoort |
| `transitions[]` | `cut`, `crossfade` of `dip-to-black` tussen twee clip-ids |
| `effects[]` | globale effecten: `type` + `params`. Bewaard, in v1 niet gerenderd |

De videotrack met de laagste `z` is de basis. Die clips liggen in volgorde achter elkaar; hun lengte is `out - in`. Een crossfade laat de volgende clip eerder beginnen. Andere videotracks zijn lagen: elke clip heeft een `start` op de tijdlijn.

Een clip heeft `file` (relatief t.o.v. `sourceDir`), `in`, `out`, `kind` (`talk`, `bed`, `vtalk`, `vbed`), `note`, optioneel `opacity`, `color`, `audio` (`volume`, `fadeIn`, `fadeOut`, `muted`) en `effects`. `v*` is een verticale clip: wazige achtergrond, voorgrond in het midden.

Tekstlagen (`role: "overlay"`) hebben `text`, `start`, `duration`, `position` (`top`, `center`, `bottom`, of `{x,y}`), `fontSize`, `color`, `fade`. `{x,y}` tussen 0 en 1 is een fractie van het kader; daarboven pixels.

Muziek heeft `file`, `start`, `duration`, `volume`, `fadeIn`, `fadeOut`, `duckUnderTalk` en `duckTo` (vermenigvuldiger tijdens talk/vtalk).

Ontbreekt `tracks`, dan worden top-level `clips`, `overlays` en `music` omgezet naar drie tracks. Onbekende velden blijven staan bij openen en opslaan, zodat een bot al velden kan toevoegen die de UI nog niet toont.

## Stijl

`examples/video/styles/neutral.style.json` is een herbruikbare preset: kleurlook, font/tekst, standaardovergang, muziekniveaus, loudnorm. Een project verwijst ernaar met `styleId`. "Stijl neutraal" in de UI kopieert die waarden ín het project. De render leest alleen het project, niet het stijlbestand. Nieuwe presets zijn gewone `*.style.json`-bestanden; "Stijl laden" past ze toe. "Overgangen" zet de standaardovergang uit `defaults` tussen de clips op de basis-track.

Bot en Florian verfijnen presets door het JSON-bestand aan te passen en opnieuw toe te passen. Het project blijft daarna zelfstandig.

## Samen met een bot

1. De bot leest deze pagina en `examples/video/sample.project.json`.
2. De bot schrijft een nieuw `*.project.json` met neutrale of echte paden. Echte paden en het bestand zelf blijven in `video-projects/` op de laptop.
3. Florian opent het bestand in de UI, sleept de volgorde, trimt in/out, tunet kleur, tekst en muziek, en slaat dezelfde JSON op.
4. De bot leest die JSON terug en stelt de volgende versie voor.

De UI praat met geen enkele API. Er horen geen sleutels, geen `VITE_`-variabelen en geen uploads in deze flow.

## Knipplan importeren

Bestaande CSV (`id,clip,in,out,kind,ov,ovat,note`) plus een mapping clipnummer → bestandsnaam:

```bash
node scripts/video/import-cutlist.mjs \
  --csv examples/video/sample-cutlist.csv \
  --map examples/video/sample-clips.json \
  --overlays examples/video/sample-overlays.json \
  --style examples/video/styles/neutral.style.json \
  --source-dir "C:\Video\bron" \
  --proxy-dir "C:\Video\proxies" \
  --title "Van het knipplan" \
  --out video-projects/knipplan.project.json
```

`ov` is de index in de tekstlijst, `ovat` de start binnen de clip. De tekst duurt 2 seconden. Een Nederlandse Excel-CSV met `;` en een decimale komma mag ook. Zonder `--style` zijn de naden gewone cuts.

## Renderen

Op de laptop, naast de bronbestanden, met ffmpeg op `PATH` (of `FFMPEG` gezet):

```bash
node scripts/video/render.mjs video-projects/knipplan.project.json \
  --out video-projects/knipplan.mp4 \
  --ps1 video-projects/knipplan.ps1
```

De knop **Renderplan** in de UI toont dit commando. Ze start ffmpeg niet in de browser. `--dry-run` toont de echte filtercommando's en start ffmpeg niet. Het script roept ffmpeg aan met een argumentenlijst, zonder shell. Per clip:

- `-ss` / `-t` op de bron, dan `-filter_complex`
- verticaal (`vtalk`, `vbed`): split, achtergrond `scale` + `crop` + `boxblur=40:6`, voorgrond `scale=-2:1080` en `overlay=(W-w)/2:0`
- liggend: `scale=1920:1080:flags=lanczos` (of de resolutie uit het project)
- daarna `eq` (brightness, contrast, saturation, gamma), `format=yuv420p,setsar=1,fps=30000/1001`
- audio: `highpass=f=80` alleen bij talk/vtalk, dan `loudnorm` op het doel van dat kind, fades en volume
- `libx264` crf 18, aac 192k

Clips op de basis-track worden daarna aan elkaar gezet. Een cut gebruikt de concat-demuxer. `crossfade` en `dip-to-black` gebruiken `xfade` (`fade` of `fadeblack`) en `acrossfade`. Lagen komen er met `overlay` bovenop, tekst met `drawtext` en een alpha-fade, muziek met fades, `adelay` en een volume-dip onder talk. Het `.ps1`-bestand is dezelfde reeks voor PowerShell.

Een ontbrekend audiokanaal wordt stil aangevuld (`anullsrc`) als `ffprobe` dat ziet. Zonder fontbestand faalt een project mét tekst; op Windows wordt `C:\Windows\Fonts\arial.ttf` gezocht, anders DejaVu of Liberation. `VIDEO_FONT` overschrijft dat.

## Privacy

De repo is publiek.

- Commit geen bronbeelden, proxies, renders, wavs of persoonlijke projecten.
- `video-projects/`, `*.mp4`, `*.MP4`, `*.mov`, `*.MOV`, `*.aac` en `proxies` staan in `.gitignore`.
- Het enige voorbeeld in git is fictief: plein, gevel, een tekst, een stil muziekbestand dat niet meegeleverd wordt.
- Paden in dat voorbeeld zijn `C:\Video\bron` en `C:\Video\proxies`, niet een thuismap.
- De UI uploadt niets. Preview is een lokaal `File` of de dev-server-route hierboven.

## Wat v1 doet

- Project openen en opslaan (File System Access API, anders een download).
- Tijdlijn met videolagen, tekst en muziek. Volgorde slepen op de basis-track, in/out trimmen, lagen en muziek verslepen, inspector voor clip, tekst, kleur en loudnorm.
- Preview van de geselecteerde clip via een gekozen proxybestand of de proxymap. "Speel tijdlijn" speelt de basis-track na elkaar af, zonder de crossfade te tonen.
- Render van knippen, verticale blur-layout, lagen, tekst met fade, basiskleur (`eq`), crossfade en dip-to-black, muziekmix met fades en ducking.

## Roadmap

Bewust nog niet in v1, wel voorbereid in het bestand:

- Grading met LUT's (`color.lut` wordt bewaard) en curves.
- Keyframes op volume, positie, opacity en kleur.
- Meer overgangen en de effectenlijst (`effects[]`: type + params) echt toepassen.
- Audio-editing: EQ, ruisonderdrukking, waveform, een in-point op muziek.
- Volledige tijdlijnpreview met overgangen, niet alleen de geselecteerde clip na elkaar.
- Remotion voor typografie. Niet in v1.
- Een eigen stijl naast `neutral`, samen met de bot, in de richting van geknipte vlogs met lagen, muziek, tekst en kleur.
