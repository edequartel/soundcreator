# Sound Creator-instructies

Sound Creator combineert door ElevenLabs gegenereerde spraak met bestaande
online MP3-bestanden tot één downloadbaar MP3-bestand.

## Audio maken

1. Kies bovenaan de stem waarmee je de tekst wilt laten uitspreken.
2. Stel zo nodig de pauze tussen de fragmenten in.
3. Typ of plak de tekst in het tekstvak. Gebruik korte alinea’s voor een natuurlijker resultaat. Je kunt audiolabels toevoegen voor bestaande geluidsbestanden. Voor audiotags tussen vierkante haken gebruikt Sound Creator standaard Eleven v4.
4. Klik op **Maken**. De knop toont tijdens het maken **Bezig…**. Zodra de audio klaar is, toont de knop **Klaar** en klinkt er een kort signaal.
5. Gebruik **Afspelen** om het resultaat te controleren.
6. Klik op **Downloaden** om het samengevoegde MP3-bestand op te slaan.

Werkt er iets niet? Controleer of je een stem hebt gekozen en tekst hebt ingevuld.

## Sneltoetsen

- `Alt+M` voor **Maken**.
- `Alt+A` voor **Afspelen** of **Pauzeren**.
- `Alt+W` voor **Tekst wissen**.

Gebruik op een Mac de Option-toets (⌥) als Alt.

## Audiolabels gebruiken

Tekst zonder labels wordt door ElevenLabs omgezet in spraak:

```text
Dit is gewone gesproken tekst.
```

Gebruik punthaken voor een bestaand Nederlands spraakbestand:

```text
<bal>
```

Het bovenstaande voorbeeld laadt:

```text
/sounds/nl/speech/bal.mp3
```

Scheid meerdere namen van spraakbestanden met komma's:

```text
<b,a,l>
```

Gebruik accolades voor een bestaand algemeen geluidsbestand:

```text
{stuiter}
```

Het bovenstaande voorbeeld laadt:

```text
/sounds/general/stuiter.mp3
```

## Volledig voorbeeld

```text
Dit is het woord bal. <bal> {snor}
Het woord bal bestaat uit de letters <b,a,l>
Een bal maakt ook een geluid. Het stuitert {stuiter}
```

Als op **Maken** wordt geklikt, maakt en combineert dit voorbeeld:

1. ElevenLabs-spraak: `Dit is het woord bal.`
2. Spraakbestand: `/sounds/nl/speech/bal.mp3`
3. Algemeen geluidsbestand: `/sounds/general/snor.mp3`
4. ElevenLabs-spraak: `Het woord bal bestaat uit de letters`
5. Spraakbestand: `/sounds/nl/speech/b.mp3`
6. Spraakbestand: `/sounds/nl/speech/a.mp3`
7. Spraakbestand: `/sounds/nl/speech/l.mp3`
8. ElevenLabs-spraak: `Een bal maakt ook een geluid. Het stuitert`
9. Algemeen geluidsbestand: `/sounds/general/stuiter.mp3`

## Meerdere downloads

Gebruik `#` om de tekst over afzonderlijke MP3-downloads te verdelen:

```text
Eerste bestand <bal> # Tweede bestand {stuiter}
```

Gebruik daarna **MP3-bestanden maken en downloaden** of
**ZIP-bestand maken en downloaden**.

## Opmerkingen

- Labels moeten overeenkomen met de naam van een bestaand online MP3-bestand.
- Plaats `.mp3` niet in een label.
- Spaties rond labels zijn optioneel.
- De ingestelde pauze wordt tussen elk gegenereerd of bestaand audiofragment geplaatst.
- De ElevenLabs-API-sleutel blijft op de server en wordt nooit in de browser getoond.
