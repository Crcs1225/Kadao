# Offline and low-signal behavior

Owner: @Marc · Status: Accepted (built 2026-12-11, R-17) · Last reviewed: 2026-12-11

Some tourist spots have no signal. A booked trip must still start, run and end, and an SOS must not be lost.

## Principles

1. **Book online, run offline.** Booking and payment need a connection. Starting and ending a trip, and SOS, work without one (phone app only; the website needs signal).
2. **Kept, then sent.** What the person does is saved on the phone first (`features/offline/queue.ts`), then sent when there is signal: at once, or after hours. Each step has its own id (`<booking>:start`, `<booking>:end`, `sos-<uuid>`), so sending twice counts once.
3. **The server decides.** `tripSync.save` applies a step in its own transaction with the time it happened (server clock, corrected for the phone's clock, never before the driver had the ride or in the future). A step that no longer fits (the ride was cancelled meanwhile, a wrong code) is refused; if it is more than 2 minutes old, the admins and the driver are told, because the ride really happened.

## What the phone keeps (encrypted, `lib/kept.ts`)

| Kept | Passenger | Driver | When |
| --- | --- | --- | --- |
| Up to 5 rides with a driver: names, phone, plate, pickup and destination, cash due | ✓, with the trip code | ✓, with a check number instead of the code | While signed in (`tripSync.mine`); deleted on sign-out |
| Emergency contact | ✓ | ✓ | Same |
| The town's emergency numbers | ✓ | ✓ | Always |
| Steps not sent yet | — | Start, end | Until the server answered |
| SOS not sent yet | ✓ | ✓ | Until the server answered |

## The trip code without signal

The driver's phone never gets the passenger's code: the passenger showing it is the proof they are there. It gets a check number (`tripCodeCheck` in core `tripRun.ts`, 64 values) that catches 63 of 64 mistyped codes on the spot, but fits thousands of codes, so it does not tell the driver the real one. The server checks the whole code when the step arrives, with the usual limit of 5 tries.

## Starting without signal

If the app opens without signal, signing in cannot finish. After 7 seconds the person gets what the phone kept instead (`StartScreen`): their rides, the trip code (passenger), start and end (driver), SOS, the emergency numbers and a text to their emergency contact. The app opens normally by itself when signal returns.

## Staying signed in

- Kadao usernames (drivers, staff): a failed token renewal leaves the person signed in until signal returns.
- Website accounts (Clerk): their tokens last a minute; the app waits for signal instead of treating a failed renewal as signed out (`useSteadyAuth`).
- If the connection stays stuck for 45 seconds although the server answers, the app starts again (`ConnectionDoctor`, at most every 5 minutes). Nothing is lost: it is kept on the phone.

## SOS

SOS is sent before anything else that waits, with the time it was pressed. The SOS page says honestly when Kadao does not know yet, and offers sharing the location by the share sheet or by text message to the emergency contact (texts often get through where mobile data does not).

## Not done

- No extras (waiting, overtime, extra km) without signal: both phones must agree in the app.
- "Arrived", "passenger did not show" and giving a trip back need signal (the buttons say so).
- Tested in a browser with the connection cut and 1-minute tokens; **TC-P1-09-04 (a real no-signal spot) and the website-account case on a real phone are still to do.**
