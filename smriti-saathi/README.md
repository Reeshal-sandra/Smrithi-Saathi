# Smriti Saathi — ಸ್ಮೃತಿ ಸಾಥಿ

A Kannada-first memory companion for residents of an old age home that cares for
people with dementia. Residents play on the home's shared devices (tablets or phones kept in the home); the person in charge
follows every resident and sets their reminders; each resident's family can see how
they are doing and download a weekly report. A check-in alert flags a change for a
person to review.

**It supports engagement and daily routines. It does not diagnose, treat or
improve dementia.** Say this in the presentation before anyone asks.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

## The three sides

- `#elder` — the shared device: "who is playing?", then the resident's greeting, seven
  activities, reminders and mood check-in. Reminders reset each morning; "Later" brings
  a reminder back after 30 minutes. "I'm done" (or 10 minutes without a touch) returns
  to "who is playing?".
- `#caregiver` — the care home page for the person in charge: residents, shared
  devices, reminders, family invites, weekly reports, plus a simulated cohort of 100
  elders with the decline alert scored against it.
- `#family` — the family page: one resident, read-only, with the weekly report.

Without a Firebase project (a fresh copy with no `.env.local`), all three sides still
open on one computer, for a demo: the elder plays on this device, and the care home and
family pages show this device's records, the family page read-only with the weekly report.
Linking devices, family invites and seeing residents from other devices need the cloud.

## Where everything lives

| File | What it holds |
| --- | --- |
| `src/adaptive.ts` | The adaptive difficulty engine and the decline-alert rule. **Read this first** — every team member should be able to explain both in two sentences. |
| `src/synthetic.ts` | The simulated cohort. Fixed seed (42) and fixed dates (the series ends on 8 Dec 2026), so everyone sees identical data on any day, in any timezone. |
| `src/content.ts` | The Karnataka content set and the daily routine. |
| `src/i18n.ts` | Every Kannada and English string. **A native speaker must review these.** |
| `src/games/` | The seven activities. |
| `src/patient/ElderApp.tsx` | The elder's screens. |
| `src/patient/Tablet.tsx` | The shared device's own screens: link to the home, "who is playing?", records made before linking. |
| `src/caregiver/Dashboard.tsx` | The care home page. |
| `src/caregiver/CloudPanel.tsx` | Sign-in, the home, residents, shared devices, family invites, live view, reminder editor. |
| `src/caregiver/FamilyPage.tsx` | The family page: join with an invite code, then a read-only view. |
| `src/caregiver/WeeklyReport.tsx` | The weekly report and its PDF download. |
| `src/cloud/` | The Firebase backend: `elder.ts` (link a shared device, send the outbox, receive reminders), `caregiver.ts` (accounts, home, residents, invites, live data, reminders), `firebase.ts` (loads Firebase only when needed). |
| `firestore.rules` | Who may read and write what. This file is the backend's security. |

## How the difficulty adapts

Each elder has a skill rating per domain. After every round the rating rises if
they did better than expected and falls if worse. The level moves up when we
expect more than 80% success at the current level, and down when we expect less
than 55%. One level at a time, and **no timers at any level**.

"Find the pairs" scores only *memory errors* (a miss on a card already seen), not
matches per attempt. Matches per attempt counts the unavoidable first guesses, so
even a perfect memory scored 65–78% and could never pass the 80% line to move up.

## How the decline alert works

Compare the last 3 days against the elder's **own established baseline** — the 14
days following a 3-day calibration period — and flag a drop that is both beyond
1.5 standard deviations **and** at least 7 accuracy points.

Both conditions are needed, and both were tuned by measurement, not guesswork:

| Version of the rule | Caught | False alarms | Precision |
| --- | --- | --- | --- |
| z-threshold only, rolling baseline | 11/11 | 46 | 19% |
| z-threshold + 7-point margin, rolling baseline | 4/11 | 16 | 20% |
| **z-threshold + margin, fixed baseline (shipped)** | **10/11** | **2** | **83%** |

A rolling baseline drifts down with a slow decline, so it never sees one. That is
why the baseline is fixed. These numbers are on the simulated cohort and the
dashboard shows them live. A planted decline counts as caught only if the alert
fires on or after the day the decline starts.

## Cloud backend (Firebase)

The app works fully offline without it. With it, the home's shared devices send each
resident's activities, reminder answers and mood to the cloud; the person in charge
sees every resident live and sets their reminders; and family members see their own
relative from their own phones.

**Who signs in, and how.** A new device opens on a start screen with three choices:

| Choice | Who | Signs in with | Can |
| --- | --- | --- | --- |
| ಹಿರಿಯರು · Elder | a shared device in the home (a tablet or phone) | a 6-digit device code, once | play, answer reminders and mood, for any resident |
| ಆರೈಕೆ ಮನೆ · Care home | the person in charge (one account per home) | email and password | add residents, link and remove shared devices, set reminders, invite and remove family members, see everything, weekly reports |
| ಕುಟುಂಬ · Family | a resident's family member | email and password, plus a 6-digit invite code once | see that one resident, read-only, and download the weekly report |

Residents never have a password. The person in charge links each shared device once
with a device code (it works once and expires after 24 hours); the device then signs in
anonymously and stays linked. On the shared device, a resident taps their name on "who is
playing?", and everything they do is saved to their own record. "I'm done", or 10
minutes without a touch, goes back to the list, so the next person's games are not
saved under the wrong name. For a family member, the person in charge taps **Invite a
family member** on that resident and gives them the code; the family member creates an
account on their own phone and types it. The person in charge can remove a family
member or a shared device at any time, and it takes effect at once.

**Offline first.** Everything is saved on the shared device first, in each resident's own
outbox (`pendingSync`). When the device is online the outboxes are sent in batches, and
an entry leaves its outbox only after the cloud confirms it, so nothing is lost offline.
Linking a shared device needs the internet once; a device with no connection is offered
"Use on this device for now", and when it is linked later it asks whose activities were played
in the meantime and adds them to that resident's record. The chip at the top of the
shared device says "Sent to the care home" or how many records are waiting.

**Weekly report.** On the care home page and the family page, **Open weekly report**
shows one resident's week (Monday to Sunday): days played, average score against their
usual level, medicines and reminders done, mood, and the check-in alert, then a
day-by-day table. **Download PDF** opens the print window; choose *Save as PDF*. Only
the report is printed, and Kannada names print correctly.

**Data in Firestore.**

| Path | Holds | Written by |
| --- | --- | --- |
| `homes/{inChargeUid}` | home's name, linked shared devices, residents' names | person in charge (a device adds itself once, with its code) |
| `families/{id}` | one resident: name, family members who may see them | person in charge (a family member adds themselves once, with an invite code) |
| `families/{id}/reminders` | what to remind, and when | person in charge |
| `families/{id}/reminderStatus` | today's Done / Later | shared device |
| `families/{id}/reminderLog` | every day's answer, kept for the weekly report | shared device |
| `families/{id}/sessions` | one record per activity | shared device |
| `families/{id}/moods` | one mood per day | shared device |
| `families/{id}/meta/elder` | levels, ratings, last seen | shared device |
| `pairCodes/{code}` | a device code or a family invite; expires after 24 h | person in charge |

`firestore.rules` enforces this: a family member can read only the residents they were
invited to and can write nothing about them; a shared device can write results only for its
own home's residents; only the person in charge can change reminders; every code works
once, within 24 hours.

**Real and example data are kept apart.** Signed in, the care home page has two tabs:
*Residents and devices* (live data) and *How the alert was tested* (the 100 simulated
elders, clearly labelled as example data). The simulated cohort stays because a real
resident needs 20 days of play before the check-in alert can run, so it is the only
place the alert can be shown working. It can also be opened from the sign-in screen
without an account, for presentations.

**Consent.** Health-related data about a resident is shared with their family only with
the agreement of the home and the family (and the resident, as far as they can give
it), in line with India's Digital Personal Data Protection Act, 2023. The invite step
is where the home records that agreement.

### Set it up (about 15 minutes, once)

1. Go to https://console.firebase.google.com and create a project (Google Analytics
   is not needed).
2. **Build → Authentication → Get started.** Under *Sign-in method*, turn on
   **Email/Password** and **Anonymous**.
3. **Build → Firestore Database → Create database.** Choose a location in India
   (`asia-south1`, Mumbai) and start in **production mode**.
4. **Project settings → Your apps → Web (`</>`)**: register an app (no hosting tick
   needed), and copy the `firebaseConfig` values.
5. In this folder, copy `.env.example` to `.env.local` and paste in the four values.
6. Put the security rules live, and publish the app with HTTPS (devices need HTTPS for
   the offline app):

   ```powershell
   npm install -g firebase-tools
   firebase login
   firebase use --add          # pick your project
   firebase deploy --only firestore:rules
   npm run build
   firebase deploy --only hosting
   ```

   The last command prints the app's address, `https://<project-id>.web.app`.
   Open it on the shared device, the laptop and the family phone.

### Demo with three devices

1. Care home (laptop): open the address, tap **ಆರೈಕೆ ಮನೆ · Care home**, then **New here?
   Create an account**. Name the home, add two residents, and tap **Link a shared device**.
2. Shared device: open the address, tap **ಹಿರಿಯರು · Elder**, type the device code. "Who is
   playing?" lists the residents. Tap one, answer a reminder and play an activity;
   within seconds the care home page shows it. Tap **I'm done**.
3. Care home: on a resident, tap **Invite a family member**.
4. Family (a phone): tap **ಕುಟುಂಬ · Family**, create an account, type the invite code.
   The phone shows that resident only. Tap **Open weekly report**, then **Download PDF**.

If the hall's internet fails, the shared device keeps working and its outboxes wait; the *How
the alert was tested* tab still works, without signing in.

### Testing without a real Firebase project

The Firebase emulators run the backend on this computer (needs Java 21+):

```powershell
npx firebase-tools emulators:start --only auth,firestore --project demo-smriti
```

Then, in a second terminal, `npm run dev:emulator` (uses `.env.emulator`), and
`node .cloudtest/rules.test.mjs` checks the security rules (55 checks). To fill a
resident with five weeks of play for the weekly report, make a device code on the care
home page and run `node .cloudtest/seed-weeks.mjs <code> <resident name>`. Emulator
accounts and data are fake and disappear when the emulators stop. All three sides can be
open as tabs in one browser.

## Before the presentation

- [ ] A native Kannada speaker reviews every string in `src/i18n.ts`
- [ ] Replace the emoji placeholders in `src/content.ts` with real photographs
      (team photos first, then Wikimedia Commons with the licence credited)
- [ ] Set up Firebase (above), deploy with `firebase deploy`, and test on a real low-cost Android tablet or phone
- [ ] Make the care home account, add residents, link the shared device and invite a family member **before** the demo; keep each device signed in
- [ ] Agree with the care home what families may see, and say so in the presentation

## Honest limits

- **Reminders.** A website cannot reliably fire an alarm when it is closed and the
  device is offline. Present the shared device as one that stays open in the common room.
  An Android app would be needed for true background alarms.
- **No voice.** The app is text and tap only. Voice prompts were removed to keep the
  prototype simple; clause (c) of the problem statement asks for voice-assisted
  interaction, so present voice as the next step on the roadmap.
- **The cohort is simulated.** No real patient data is used anywhere. The cloud
  backend stores only what the home's shared devices send.
- **Device codes and invites** are 6 digits, single use, and expire after 24 hours. A production
  app would also rate-limit code guesses (Firebase App Check).
- **The images are emoji placeholders** until the team swaps in real photographs.
- **Who is playing** is chosen by tapping a name. A resident who taps the wrong name, or
  a shared device left on one resident, saves games under the wrong person until "I'm done" or
  the 10-minute timeout. Staff should help residents start.
- **The weekly report counts what was tapped.** A medicine given by staff but not marked
  "Done" on the shared device shows as not done.

## Colours and why

The palette follows published guidance for dementia and ageing eyes:

| Choice | Colour | Why |
|---|---|---|
| Background | Warm cream `#fbf3e3` | Less glare than pure white; plain backgrounds behind text (Alzheimer's Society). |
| Text | Near-black `#1c1712` (16:1) | Strong light/dark contrast matters more than hue (Dementia Alliance International). |
| Action buttons, game cards | Deep terracotta `#a8401a`, white text | Warm hues stay easy to see through a yellowed lens; high-contrast red helped people with Alzheimer's eat and drink more (Dunne et al., 2004). |
| "Done" / correct | Deep green `#1e6b3a`, always with a ✓ | Never colour alone. |
| Reminder needing attention | Light yellow `#ffe08a` with dark brown edge | Light yellow on dark is a recommended pairing; yellow on white is not. |
| Avoided | Blue on the elder's screens, pale blue/green, pastel on pastel, lilac | Hard to tell apart with ageing eyes; Alzheimer's Society advises against blue for important controls. |

UX: 22px+ text, 72–92px tap targets, 2px visible borders, flat matte cards (no shadows), a thick focus ring, a ▶ cue on every game tile, and no motion if the phone asks for reduced motion.

## Activities (7)

| Activity | Skill | What gets harder with level |
|---|---|---|
| Find the pairs | memory | more cards |
| Look and remember | memory | more pictures to remember, bigger grid |
| Which one is different? | attention | more choices |
| Count them | attention | bigger numbers |
| Order of the day | routine | more daily steps |
| What is this? | recognition | more name options |
| Put in groups | recognition | more groups to choose from; at level 5, the picture without its name |

After every activity the elder sees a "finished" screen: stars (always at least one), a kind message, what the next level will be in plain words, "Your game is saved", the mood question (once a day), and two big buttons: Another activity / Play again. Back on the home screen a green banner confirms what they just finished, and "Activities done today" shows a tick for each one played.
