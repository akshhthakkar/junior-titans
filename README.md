# Junior Titans

Run `npm start`, then open http://localhost:4310. In demo mode no SMS is sent and the code shows on the page.

## Add your assets
1. Put the 9:16 background and the jersey image in `public/assets/`.
2. Set their paths and positions in `public/scene.json`, under `phone`. Positions are percentages of the 9:16 screen; computers show the same layout, centred. The jersey must be blank: the site prints only the name (and a number, if `number` is set). The current background, `frame-jersey.webp`, already includes the framed jersey and "JUNIOR TITAN"; `previousPhone` keeps the dressing-room layout. `shubman.photo` shows until the video is added. See `SHOOT-BRIEF.md` for filming.
3. For Shubman's video, starting at "Mara Junior Titan!":
   - transparent .mov or .webm: `npm run use-recording -- path/to/file.mov`
   - green screen: `npm run use-recording -- path/to/file.mp4 --green`

   This needs ffmpeg. Afterwards, adjust the caption times in `public/media/body.json`.

## Voice
The greeting plays `public/assets/shubman-greeting.mp4` (Shubman video, background removed) with its own voice in `public/media/body-greeting.m4a`. The child's name is printed on the jersey.

With `SARVAM_API_KEY` set in `.env`, the site also says "Hey <name>!" in the Sarvam voice called `SARVAM_VOICE_NAME`, then joins the video at "Mara, Junior Titan!" (`afterHey` in `body.json`). Names are written in Hindi letters, spoken, checked twice with speech recognition, and retried up to six more times if they came out wrong; the closest take is used, or none if it sounds like a different name. Only confirmed takes are saved. To fix a name by hand, add its Hindi or Gujarati spelling to `data/name-spellings.json` and restart. Each name is made once and kept in `cache/voice/`. Spellings that sound the same (Aarav and Arav) share one clip. To lock a clip you have listened to, copy it from `voices/check/` to `voices/approved/`; approved clips always play. Only the first name is sent to Sarvam. It is made while the parent enters the code, and a loading screen shows until it is ready. If Sarvam fails completely, or after 25 seconds, the video plays from its own "Hey!". Listen to names with `npm run check-voice -- Aarav Dhruv Hetvi`.

## Downloadable video
While the greeting plays, `public/keepsake.js` makes it into an MP4 (720x1280) on the visitor's own device, slowing down if playback stutters. When the message ends, "Download video" saves it, and "Share on WhatsApp, Instagram and more" opens the device's share menu with the video file. Websites can't post a video straight into those apps, so the menu is the only route; browsers that can't share files show only the download button. iPhones open the share sheet, where "Save Video" puts it in Photos. Nothing is uploaded and the server does no work. It redraws the scene from `scene.json`, so if you change the movements in `style.css` or `greeting.js`, change them there too. Browsers without WebCodecs (Safari before 16.4, Firefox on Android) are told to use Chrome or Safari.

## Go live
- Copy `.env.example` to `.env` and fill in the MSG91 and Sarvam settings. MSG91 has not been tested with a real account; check the MSG91 call in `lib/otp.js` against its current documentation.
- Set `NODE_ENV=production`. The app then refuses to start with demo OTP.
- Serve it over https and set `TRUST_PROXY` to match your hosting.
- Codes and sessions are held in memory, so run one instance or move them to a shared store such as Redis.
- Sign-ups (name, phone, time, consent) are appended to `data/signups.jsonl`. Move them to a secured database and set a deletion date.
- Extend `data/blocked-names.txt`, and have the consent wording and privacy notice approved.
- Make the QR code with `npm run qr -- https://your-address`.

## Branding
`public/assets/brand/` (logo, pattern) and the Public Sans font files came from gujarattitansipl.com on 26 December 2026. Confirm permission to use them, or replace them with files supplied by the team, before launch.
