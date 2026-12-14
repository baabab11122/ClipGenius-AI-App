# ClipGenius AI

Een Nederlandstalige React-app voor privéprojecten met video waarvoor de gebruiker verwerkingsrechten heeft. De eerste versie gebruikt Supabase Auth/Storage/Postgres, Redis + BullMQ voor achtergrondtaken, OpenAI voor transcriptie en momentselectie, en FFmpeg voor verticale MP4-clips met gebrande ondertitels.

## Wat werkt

- E-mail/wachtwoordregistratie via Supabase Auth.
- YouTube-, Twitch-VOD- en Kick-VOD-links valideren en metadata ophalen via de beschikbare officiële API's.
- Een eigen bronbestand uploaden naar private Supabase Storage; projectgegevens en clips blijven aan het account gekoppeld.
- Transcriptie per audiosegment met tijdcodes, AI-momentselectie, maximum 30 niet-overlappende fragmenten, 9:16-rendering, ondertitels, voortgang en foutstatus.
- Resultaten afspelen en individueel of als streamende ZIP downloaden; projecten blijven terug te vinden op het dashboard.

Een virality-score is een AI-inschatting op basis van tekst, geen voorspelling of bereikgarantie. Automatische gezichtsvolging en dynamische reframing zijn niet inbegrepen. De clipviewer is op dit moment read-only. Geavanceerde clipbewerking, publicatie-integraties en facturering zijn nog niet aangesloten. ZIP-downloads worden door de API gestreamd; daarvoor is een werkende Redis-verbinding nodig voor een eenmalige, tijdelijke downloadlink.

## Vereisten

- Node.js 22+ en npm
- Supabase-project
- Redis 7+
- FFmpeg en FFprobe
- OpenAI API-key met toegang tot `whisper-1` en het geconfigureerde chatmodel
- Twitch-appsleutels voor Twitch VOD-metadata. Kick ondersteunt momenteel URL-validatie en upload; de gepubliceerde Kick API biedt geen gedocumenteerde VOD-metadata/download-endpoint.

De app haalt of omzeilt geen afgeschermde platformstreams. Voor iedere analyse is een lokale videoupload nodig. Gebruik alleen content waarvoor je toestemming en gebruiksrechten hebt; controleer ook de platformvoorwaarden.

## Lokaal starten

1. Installeer de afhankelijkheden:

   ```sh
   npm install
   ```

2. Kopieer `.env.example` naar `.env`. Vul `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` en `OPENAI_API_KEY` in. Stel ook `VITE_SUPABASE_URL` en `VITE_SUPABASE_ANON_KEY` in op dezelfde Supabase-projectwaarden. Configureer optioneel `YOUTUBE_API_KEY`, `TWITCH_CLIENT_ID` en `TWITCH_CLIENT_SECRET`.
3. Voer de SQL-migratie `supabase/migrations/202612140001_initial_schema.sql` uit in de Supabase SQL Editor. Stel in Supabase Auth e-mailbevestiging en toegestane app-URL's in.
4. Start Redis en installeer FFmpeg/FFprobe; zet de executable-paden in `.env`.
5. Start API en web-app:

   ```sh
   npm run dev
   ```

6. Start de verwerkingsworker in een tweede terminal:

   ```sh
   npm run worker
   ```

De web-app draait op `http://127.0.0.1:5173`; de API op poort 8787. De instellingenpagina meldt ontbrekende verwerkingsservices. Zonder deze configuratie maakt de app geen gesimuleerde projecten of clips.

## Gratis publieke preview op Render

De `render.yaml` publiceert een statische, gratis preview. In deze modus zijn aanmelden, uploads, AI-verwerking en clipdownloads bewust uitgeschakeld; de pagina bevat geen nepresultaten. Koppel de private GitHub-repository in Render en maak de Static Site aan met deze Blueprint. Render bouwt `dist` en publiceert de site op een publiek `onrender.com`-adres. De statische hosting gebruikt geen betaalde webservice, worker of Redis. De volledige verwerkingsapp vereist aparte betaalde hosting en API-gebruik.

## Architectuur en gegevens

- `src/`: React/Vite-interface, aanmelden, uploads en projectstatus.
- `api/server.ts`: Express API, URL/provider-validatie, Supabase-projecten, enqueue en geautoriseerde ZIP-streams.
- `api/worker.ts`: downloaden uit private storage, FFprobe, Whisper-segmenten, GPT-momentselectie, FFmpeg-rendering en opslaan van clipbestanden.
- `supabase/migrations/`: tabellen, private buckets en row-level-security policies.

Gegenereerde clips hebben ondertitels en een vaste gecentreerde 9:16-uitsnede. De standaard uploadlimiet is 50 MB en past bij de gratis Supabase Storage-limiet. Grotere video's vereisen een passend Supabase-plan en een overeenkomstige verhoging van de Storage- en `MAX_UPLOAD_BYTES`-limieten. Pas voor productie tevens Redis-capaciteit, uploadtimeouts en workerconcurrency aan je hostingplan aan.

## Commando's

```sh
npm run dev
npm run worker
npm run typecheck
npm test
npm run build
```
