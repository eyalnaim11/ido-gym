# Background music (all CC0 - public domain, free for any use, no credit needed; credited here anyway)

Converted to stereo Ogg Vorbis (q3), loudness-normalised to -22 LUFS. Played in a shuffled playlist by `src/music.js`
(crossfade between tracks, ducks while the coach talks, volume slider in the Esc menu).
Chosen without ears: each excerpt was described by an audio model (`~/.local/tts-hebrew/music_judge.py`) for "wordless, modern,
motivating, not childish". Mixkit was NOT used: its free licence forbids video games.

| file | title | author | source (opengameart.org) |
|---|---|---|---|
| track-1 | Bouncer | naeilmwomeokjo | /content/bouncer-0 |
| track-2 | Funky House | ali_kilinc | /content/funky-house |
| track-3 | Pulse | TheNess | /content/pulse |
| track-4 | Midnight Cruiser | Ragnar Random | /content/midnight-cruiser |
| track-5 | Hella Bumps (menu music) | Snabisch | /content/hella-bumps-menu-music |
| track-6 | Neon Hyperdrive | (no name on the page) | /content/neon-hyperdrive |
| track-7 | City Loop | StarTux | /content/city-loop-0 |
| track-8 | Energetic Electro Tune | (no name on the page) | /content/energetic-electro-tune |
| track-9 | Party Sector | Kemono | /content/party-sector |

To drop a track he does not like: delete its file and lower COUNT in `src/music.js` (files must stay numbered 1..COUNT).
