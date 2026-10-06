# Voice & UX (A)

## App flow (`flow.ts`: pure transition function; `useVoiceFlow.ts` runs its effects)
IDLE → (ACCESS) → ASK_OCCASION → ASK_PLACE → CAPTURE → (FLIP) → ANALYZING → ASK_MORE →
(CAPTURE … ANALYZING of the next photo) → RECOMMEND → (STAIN of each stain) → CARE → DONE
- Stains at the end, after the outfit (`stainWalk`, at the owner's request): every stain of the session, of both
  photos, possible or likely alike (only the words differ; the MediaPipe detector never decides, it only helps),
  one at a time: said where it is, then the hand guided onto a zone around it, each once (`stainsShown`). Found (or
  a tap while pointing, the user having found it by touch), "Εκεί είναι", and the walk goes on by itself: the next stain, then the washing of those garments said at once and the end of the day, with no
  tap; with no stain, "Καλή σου μέρα!". Only stains: creases and the rest are never walked to. "όχι" or "σταμάτα"
  skips a stain and the walk goes on.
- More clothes, a photo at a time (up to `MAX_PHOTOS`): right after each photo's list, with no "yes" to it,
  ASK_MORE "Do you have more clothes?"; "no", or the last photo's list, goes on to the outfit. "yes"
  keeps this photo's garments (`earlier`) and films the next ones with an empty scan memory, so the camera and the
  analysis never take the new clothes for the old; each photo is analysed on its own (the model never sees all the
  clothes at once) and its list says only its own garments, with their flaws. Their ids go on after the earlier
  ones (g4, g5…) and each garment keeps its `photo` (web only). "όχι" (`noMore`) goes to the outfit, chosen from
  every photo's garments as text; a place then names its photo ("αριστερά της πρώτης φωτογραφίας").
- The back of the clothes is off for now (`BACK_SIDE = false` in `flow.ts`): the front alone is analysed and
  nothing is said about the back. The FLIP code and its tests stay, to turn it on again.
- Filming a photo again (`rescan`), whoever asked ("όχι" to the list, "από την αρχή", a failed analysis, no clothes
  seen): nothing of the attempt is kept, in memory or on the screen; each new filming of the front starts with no
  glances. The screen shows only what the current filming sees, then only that photo's garments until the outfit.
  A stopped camera session delivers nothing more (`startCamera` in useVoiceFlow): no late garment or frame of it
  reaches the next filming.
- For the pitch the analysis gets only the sharp shot (`SCAN_MEMORY = false`): not the garments named from live
  glances nor the frames taken while the phone moved, so nothing else in the room is counted. No frame problem is
  said after the list: the framing was guided before the shot, and the api checked the garments.
- The first question comes after a welcome that says how to switch the language ("Welcome! If you want to
  proceed in Greek, say Greek."); "Greek" or "English", in any step, switches the voice, the listening and the
  screen (`switchLanguage`; one voice and listener per language in useVoiceFlow).
- ASK_PLACE: "σε ποια πόλη πας σήμερα"; the words go to `/api/recommend` as `place` for the weather,
  "παράλειψη" skips it. The recommendation then starts with the day's weather (`weatherSummary`), or says it
  was not found.
- FLIP: after the front, turn every garment over where it lies and film the back; "προσπέρασε" / "μόνο μπροστά"
  analyses the front alone (the same `skip` command as in ASK_PLACE, acting per step).
- ACCESS, only when the browser has not granted camera and microphone yet: say what is coming
  (`accessPrompt`), wait until our speech ends, then let the browser ask once for both (`requestAccess`).
  While its dialog is up we stay silent on purpose (no working ticks), so TalkBack reads it: the one
  exception to "never silent for more than 2 s". Refused: `accessDenied` says how to allow it, a tap asks
  again, and allowing it in the site settings carries on by itself (`watchAccess`). Already granted: skipped.
- Tap = the action of the current step (speak, film, next item). Press and hold = speak a command.
- The voice (`voice.ts`): Gemini's, not the browser's. The fixed phrases (`fixedPhrases`) play from files made
  once (`npm run gen:voice` with the api running, `public/voice/`); anything else goes to `/api/speak`, the lines
  of one speak effect joined into few calls (`utterances`, the speech model allows about ten a minute), kept in
  memory for "επανάληψη", and `prepare` effects ask early for what comes next, cut as they will be said. The
  same voice everywhere: what one speak effect says is said together (`say`): its first line waits, a tick playing,
  until all of it is ready, then it runs on with no gap (the owner did not want a word, then silence while the rest
  loaded); the sentences between fixed phrases are one call, read as one; a failed one is asked once more. Only one not ready within `VOICE_WAIT_MS`, or failed twice, is said by the browser's voice
  (`tts.ts`), never silence. When the browser has no voice for the language (a computer without Greek reads Greek
  with an English voice), Gemini's is waited for up to `VOICE_WAIT_NO_FALLBACK_MS` and asked once more first. Run `gen:voice` again after changing a fixed phrase; until then it is asked live.
- Every wait for a tap says so, last, since the users cannot see the screen (the owner's rule), always in the same
  exact words (`TAP_SAY`, `HOLD_SAY` in the i18n): a question "Tap the screen and, after the beep, tell me." (the
  listening earcon is the beep), a command "press and hold the screen and, after the beep, say "list"", anything
  else "Tap the screen to continue." (`tapToContinue`), and an end "Tap the screen to restart.". Before each task
  what to do with the hands, exactly: where to lay the clothes and hold the phone (`captureInstructions`), that the
  phone can come down while analysing, where the care label usually is, and before the session's first hand
  guidance how to hold the phone and the hand (`guideStart`, `guideExplained`). After a command that leaves the user where they
  were (a list, a search, a garment found by the hand), `nextStep` says what to do now: the step's open question
  again, or "Tap to continue.".
- The start, before any touch: browsers allow no sound until the user touches the page, so the screen reader says
  how to start (the page title and the focused button, see Rules). Where a sound is allowed anyway (Chrome: an app
  added to the home screen, a site often used on a computer; `soundAllowed` tries a silent one), the app also says
  it (`OPENED`, `startPrompt`), never in reader mode, where the screen reader already does.
- Short: every sentence as short as it can be and still tell a blind user what to do (the demo is 2.5 minutes).
  Between two lines said one after the other, a breath (`LINE_PAUSE_MS`): back to back they did not sound natural.
- Noisy rooms (`stt.ts`): Chrome waits for silence to end a recognition, so we end it ourselves once the words
  stop changing for `SETTLE_MS` or after `LISTEN_MAX_MS`, keeping what was heard. Words heard are never thrown
  away: an error after them (noise, network) still returns them, and pieces Chrome splits a noisy utterance into
  are joined. Where the answer is a command (not the occasion or the place), a command followed by other voices
  still counts (`matchCommand`, noisy), and "επανάληψη" / "βοήθεια" (`ANYWHERE`) count anywhere in it.
- CAPTURE: a tap films. The camera's live hints (a fix on the phone, a framing problem, "no garment yet",
  "recording") are spoken while filming and never change what "επανάλαβε" repeats. Each garment that comes
  into view is remembered in `seen` by an internal number, but never said while the user holds the phone: the
  garments are said after the analysis. Framing problems are said as directions (`frameFixes`: "Λίγο πιο αριστερά
  το κινητό."), and "Κράτα το σταθερό εκεί, τραβάω." when it films. Remembered even once
  it leaves the frame; the back, a new capture and the analysis get `seen`, so the list keeps the same order. After the analysis `seen` is the list itself. Leaving CAPTURE in any way turns the camera off. If too
  dark, speak a hint and don't send.
- FLIP: after the front, "turn every garment over where it lies" and a second capture of the back, since a
  stain can be behind. The front frames wait in memory only (`frontFrames`) and leave the state when both go
  to analyze. "προσπέρασε" analyses the front alone, and the inventory then says honestly that only the
  front was looked at. A stain on the back is said as such, and stain pointing asks to turn the garment over.
- The list: the garments one by one in reading order, one short sentence each, by where it lies, then what it
  is, with every flaw at once ("Αριστερά, μπλούζα λευκή, με πιθανό λεκέ στο στήθος.", "…, με τρύπα στη φτέρνα:
  καλύτερα όχι.", "…, ίσως θέλει σιδέρωμα."), never by a number, never "I see five garments". A wrong list is
  filmed again with "από την αρχή". CONFIRM is left only for a failed recommendation, where "ναι" asks again.
- Garments are said by where they lie, never by a number (at the owner's request): "Αριστερά: το τζιν", "στο
  κέντρο", "πάνω δεξιά" when two share a side, in the list, the outfit, the hand guidance, the washing and the
  loads ("το πουκάμισο αριστερά"). The number stays internal (the reading order, `seen`, the live view), and
  "το τρίτο" is still understood. Never a hedge such as "μάλλον" on a garment: the fast model names a kind only
  when it can tell, else "ρούχο" and its colour ("ρούχο λευκό με μπλε ρίγες") until the analysis names it. A garment of kind "other" is
  said by the name the model gave it ("γυαλιά ηλίου"). The outfit says what to pick and where: "Διάλεξε το
  πουλόβερ αριστερά, το τζιν στο κέντρο και τα παπούτσια δεξιά." (a damaged one is never in the outfit). "λίστα"
  reads them one by one again; "ρούχο τρία", "το τρίτο", "νούμερο τρία" or "3ο" goes to that garment, with the
  hand guided to it (in CARE the walk carries on from it). A bare cardinal is not a
  number ("βρες ένα τζιν"). The session remembers the garment the user is on (`current`): "πού ήμασταν"
  and the end of a detour (STAIN) go back to it. Wiped with the session, like everything else.
- The outfit (`onRecommended`): a fixed opening ("Βρήκα τι να φορέσεις.", from a file, so the voice starts at
  once) and the day's weather in words by `weatherBand`, always with the place's name: the city the user named,
  or Athens when they named none or it was not found (the api's default, "In Athens today, it is warm.");
  "No weather found." only when the weather service failed; then the outfit, the day's warnings, and at once the
  first stain (see above).
- Hand guidance to a garment (a number, a stain's garment, the washing): starts after the speech ends,
  directions until "Εκεί είναι", which ends it. The guidance finds the garment by its number wherever it is in the frame now; when it is out of
  view it says "κούνα αργά το κινητό", then "Το βλέπω" once it is back. Guidance is extra help: if it cannot start, the spoken location still stands.
- CARE, after the last stain, or on "πλύσιμο" at any step with an inventory, only for the garments
  with a stain (possible or likely; the rest need no washing today): `/api/care`, asked for with the outfit
  (`washing`), so it is ready, its words made too, when the stains end. Then "the care label has the last word",
  and each garment in few words, nothing left out: "Η μπλούζα λευκή: στους σαράντα, με τα ανοιχτόχρωμα, χωρίς
  σιδέρωμα." (a detergent only when not the usual one), how to treat the stain and whether to rub it, and the loads
  with more than one garment ("never whites with darks or colours" when both are there). After the outfit's
  stain walk all of it is said at once and the day ends; before it ("πλύσιμο" early) one garment a tap, the hand
  guided to it and "βρες τον λεκέ" offered (STAIN comes back to CARE). With no stain seen, the outfit ends the day
  without it, and "πλύσιμο" says so.
- STAIN, after the outfit for every stain (see above), and on "βρες τον λεκέ" whenever there is
  an inventory (not while the backend works): where the stain is and "κράτα το κινητό… και πάτα" at once (no hand
  guidance to the garment first, which opened the camera twice), a tap takes the close-up (`camera/stain.ts`, one
  camera session for the close-up and the hand), "Ψάχνω τον λεκέ…" with working ticks, then directions and a
  quickening `near` earcon to the zone of the stain, and "Εκεί είναι, μάλλον καφές." plus the tip (in the walk the
  tip is left to the washing), also on a tap while pointing (the user found it by touch). For the owner's demo
  (`STAIN_ONCE`), "Εκεί είναι" always comes after a "Πιο αριστερά.": said by the guidance, or said and followed
  by "Εκεί είναι" `STAIN_ONCE_FOUND_MS` (4 s) after its last word, time for the hand to move (a `later` effect,
  timed from the end of the speech; a tap meanwhile brings it at once), the camera showing all along until just
  after "Εκεί είναι" (`keepOpen`, `camera/stain.ts`). And it is tried
  once: anything that does not work (no stain on the close-up, a failed close-up or answer, no hand in
  `STAIN_GUIDE_TIMEOUT_MS`) is said the same way, as found, with no second camera. It hides a failure from the user:
  turn it off after the demo; `false` says what went wrong ("I see no stain there.", "I stopped.") and a tap tries
  again. In the walk after the outfit the day then goes on by itself; a search the user asked for goes back where
  they were on a tap (or "όχι" at any time).
- CALL, from any step on "θέλω άνθρωπο"/"εθελοντής", or after the second miss of the analysis (an "όχι"
  to the inventory, or no clothes seen; network failures don't count): a tap opens
  the share menu with a new call link (`src/call/`), a second tap wipes the session and opens the call.
  "όχι" goes back to CAPTURE. Not "βιντεοκλήση" as a command: it is also an occasion. The camera and the
  hand guidance stop on the way in.
- DONE: wipe all session state. Same on "τέλος" and after 10 min idle [PROVISIONAL]. Every end says how to start
  again last, "Tap to restart." (`tapToRestart`, a file), except leaving for a call. The speech rate survives, and
  the last words said, for "επανάληψη", until the next tap.
- "από την αρχή" / "restart" (`restartStep`), in any step: that step from its beginning, keeping nothing it made.
  In the clothes of a photo (filming, the list, "έχεις κι άλλα;") the photo is filmed again with no scan memory,
  the earlier photos kept; a stain search starts again at its garment; the washing from its first garment; a
  question is asked again. "ξανά" alone is still "επανάληψη".
- Commands in every state: "επανάλαβε", "βοήθεια", "τέλος", "θέλω άνθρωπο", "λίστα", "πού ήμασταν",
  "πιο αργά", "πιο γρήγορα" (rate in `rate.ts`), "σταμάτα" (silence; stops filming too), "βρες …" /
  "πού είναι …" (`search.ts`, matched in the app once the clothes were seen), "ετικέτα", "πλύσιμο".
- "ετικέτα" (not while busy): LABEL (a tap takes a close-up, no guided scan) → READING_LABEL → the symbols
  are spoken and the flow returns to the step where it was said, with its "επανάλαβε". "πίσω" returns
  without reading.
- The mood is part of the occasion utterance ("δουλειά, κάτι άνετο"); there is no separate question.
- Vibration (`haptics.ts`) next to the listening, done and error earcons, never on the waiting tick.
- Every api failure code has a phrase in `web/src/i18n/`: "no connection" only for a network failure, else
  "Δεν τα κατάφερα αυτή τη φορά." and "Μπορείς να το ξαναστείλεις;"; analyze failures go back to CAPTURE (the image is
  never kept), recommend failures to CONFIRM.

## Rules
- One full-screen button with an aria-label; it must work with TalkBack double-tap. Any tap stops TTS.
- The screen, for the people around (`Stage.tsx`, `screen.ts`, `VoiceScreen.css`): the steps, an orb that
  breathes, listens (blue ripples) or works (a turning ring), the step's label, the garments (numbered on the
  screen only, never in speech; outfit in gold, the one being found glowing, a dot for a stain) and the caption. All of it
  is aria-hidden and lets taps through: the button stays the only control, and all of it is also spoken.
  Large type and high contrast for users with some sight left; no motion with prefers-reduced-motion.
- One speech channel by default: our own TTS; the screen reader stays quiet about it, so nothing is said twice.
  Screen reader mode (`?reader=1`, `reader.ts`, a link in ReaderView): our voice goes quiet and every utterance
  goes to a polite live region, so TalkBack or VoiceOver reads it; the earcons stay.
- W3C, WCAG 2.2 AA (checked with axe-core: no violations; the rest by hand):
  - 2.5.3: the button's name is the label the Stage shows, the same words.
  - 2.1.1: holding Enter or Space is the press and hold; a short press is a tap.
  - 1.3.1 and 4.1.3: ReaderView, visually hidden and one pixel big (touches still land on the button), has the
    step as text, the garments by number with their marks, and the log of what was said.
  - 2.2.1: half a minute before the idle wipe the app says so, and a tap carries on.
  - 2.2.2: nothing moves on its own for more than five seconds but the loading ring; no blinking.
  - 1.4.1: the outfit has a check mark, not only a colour. 1.4.3: text contrast above 7:1 on the gradient.
  - 2.4.2: the page title is the app's name and what to do now (the button's name): the first words a screen
    reader says as the page opens are "aWEARe: Let us get dressed: tap anywhere to start". The button has the
    focus from the start, so its name is read too and Enter starts. 3.1.1: the page language follows the app's.

- The first utterance must start inside the tap handler, or mobile browsers block it (see `tts.ts`).
- The screen stays on during a session (`wakeLock.ts`): when it sleeps, both speech APIs stop.
- No hard-coded strings: everything goes through `web/src/i18n/`. Default lang `el-GR` [PROVISIONAL].
- Numbers are spoken as words with the right gender: Greek TTS reads "3 μπλούζες" as "τρία μπλούζες".
- Garments one at a time, by place, never a count ("Βλέπω επτά ρούχα"): the user asked for a narrative.
- Where a garment lies: only left or right, never up or down (`sideAmong`, the owner's choice), from one garment to
  the other in its photo by its order from the left (`from_left`): "αριστερά", "δεξιά", "στο κέντρο" for any between;
  without that order, by its column. With two photos its photo comes first ("στην πρώτη
  φωτογραφία, αριστερά"), and the outfit is one sentence a garment: "Πάρε το τζιν από την πρώτη φωτογραφία,
  αριστερά." `place` in the i18n, the same in the list, the outfit, the hand guidance and the washing.
- Never comment on the user's body or appearance.
- Tone: natural and warm, like a friend helping out, speaking to the user directly. Never gendered words for
  the user ("Ντύθηκες, μπράβο!", not "Έτοιμος!"); garments get their own pronoun ("βάλ' το", "βάλ' τη").
- Earcons are synthesized in `earcons.ts`; recorded ones would go in `web/public/sounds/`.
