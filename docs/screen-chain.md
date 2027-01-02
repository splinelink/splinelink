# Trying splinelink without a chain

[← Back to the README](../README.md)

Built and deployed 2026-12-29 (the owner's idea; D48 in [web-build.md](web-build.md)). The computer's page shows a chain that can be posed with the mouse. The phone pairs, scans that chain off the screen, and the curve comes back beside the pose it was scanned from. A visitor sees the whole loop work before buying or printing anything, and so can someone reviewing the add-in or the iPhone app for a store.

## Does it work?

Yes, with the pipeline and the live view as they are. The owner scanned a picture of the chain off a screen, and it "scanned great" (2026-12-28). The figures are from simulation:

- **The photo:** 71 of 72 simulated photos gave all 13 pins, with no warning. The worst pin was 0.11 mm off, 0.013 mm in the median photo. In the other one, a band of moire lay on the end pin; the page would still know its curve ([experiments/screen_chain/](../experiments/screen_chain/photo.py): four poses, a white and a black page, a 1080p, a 1440p and a Retina screen with the stripes of their pixels, tilts of 0, 18 and 35°, the coach's limit).
- **The sharpest poses it can be dragged into:** 48 of 48, the worst pin 0.13 mm off (eight poses of a chain pulled about at random, `draw.ts … tight`). For this the page keeps pins that aren't neighbors 1.8 pitches apart, a bend of 52° at most. At 1.5 pitches (83°), 14 of 72 such photos, up to 25° of tilt, lost pins, and one had them in the wrong order.
- **The live view:** all 13 pins from the first frame, with the chain filling 22 to 55% of the frame's shorter side, on the 1080p screen, one pose (`experiments/live_view/regions.ts` on the same kind of photo). The coach asks for 26%.
- **The size on the screen doesn't matter.** The pitch sets the scale, so a chain drawn at half or one and a half times its size gives the real chain's curve. The page needs to know nothing about the monitor.
- **A monitor stands upright, which changes nothing:** nothing in the page reads gravity, and the tilt is measured from the chain's own plane.

Not simulated, so to be seen on more screens: a lamp or window reflected in the glass, dark bands from the screen's refresh, a curved monitor, and the phone's exposure and focus on a bright page.

## The flow

```
┌───────────────────────────────────────────────┬──────────────────────────────┐
│  Drag any pin to pose the chain.              │  Try it with a virtual   [×] │
│                                               │  chain                       │
│        o──o──o                                │                              │
│                 \                             │  1 Pair your phone    [QR]   │
│                  o                            │  2 Scan the chain on this    │
│                   \                           │    screen                    │
│                    o──o──o──o──o              │  3 See the curve             │
│                                               │                              │
│                     [S-curve] [Arc] [Hook]    │                              │
└───────────────────────────────────────────────┴──────────────────────────────┘
```

1. **Getting there.** A button under the opening on the computer's page, a link in the line that says what is next on a paired phone, and links from `/about/`, `/buy/` and `/print/`, all to `/#try`. Back closes it and a reload keeps it. The phone's opening says to open splinelink.com on a computer.
2. **Pair.** The usual code. Once a phone is paired the code goes, because Scan reads any code in view.
3. **Pose,** if wanted: the chain is posed already. A pin that is dragged tows the others, as a real chain on a table. There are three set poses, and the arrow keys move the pin that has the focus.
4. **Scan.** The steps tick from what the phone says.
5. **The curve** fades in on the chain. Then: pose it again, **Keep the curve**, or get a chain.

## How it is built

In `web/src/desktop/`: `pose.ts` (posing and matching, no page), `try.ts` (the state), `try-view.ts` and `try.css`.

- **A state of the desktop page, not a page of its own.** Pairing, the relay's connection and the list of curves live there, and a second page would be a second computer to the phone. It is never in the Fusion palette.
- **The phone photographs the page, so what is round the chain matters.** The chain is black and white on white in both themes: the page's own chain colors turn round in dark mode, to dark rims, which the phone doesn't look for by default. The small chain in the header is hidden. The curve is drawn over the chain only while the phone's camera is off.
- **The chain drawn is the phone's:** the design, pins and colors from its `chain` message, else the default chain with 13 pins. A phone whose Pins were changed by hand doesn't say so, and its coach then does ("N pins found, but Pins is set to …").
- **No new relay message,** so nothing changes for the iPhone app (D44). The page knows the curve by its pins: the pose's, turned and moved, from either end, not mirrored, within 0.15 of the pitch (2 mm), with up to two pins missing. The last few poses count too, since the chain can be moved while the photo is measured. None of the set poses looks the same turned half round; otherwise the curve could be drawn on the wrong side of the chain.
- **The test curve is an ordinary curve** called "Test curve". Leaving deletes it, here and on the phone, so both pages are back at a first visit; if the page was closed instead, its next visit does. **Keep the curve** leaves to it in the list, to try the way into CAD.
- **Another curve that comes meanwhile** is added to the list as ever, and the panel says that it doesn't match.
- **The phone's setup card still asks for the chain's card,** and the computer says that it isn't needed. If that confuses people, the pairing code could say that this is a try, but the iPhone app reads that code too, so tell the owner first.
- **What it doesn't show is said:** a chain on a screen has no play in its joints, so its curve matches better than a real chain's would. The panel links to the accuracy on `/buy/`, and gives no number.

**Tests:** `pose.test.ts`, and `web/e2e/try.spec.ts`, in which the real phone page measures a screenshot of the demo, so that nothing else on the page may look like a rim.

Later, if wanted: the chain wraps itself on one of the opening's things (`opening/things.ts`), so that the curve is of something.

## The sample photo, which this replaces

The earlier idea (agreed 2026-12-07) was a **Try a sample photo** button on the computer's first screen. It would open a photo of a real chain that ships with the site and measure it in the browser, as Measure a photo does with a photo dropped on the page: the pins marked, the curve drawn, Copy points and the downloads ready.

| | Sample photo | Chain on the screen |
|---|---|---|
| Needs | a computer | a computer and a phone |
| Shows | measuring, and the curve into CAD | pairing, scanning, measuring, and the curve into CAD |
| The visitor's part | one click, the same result every time | their own pose, on their own phone |
| Answers | "what do I get?" | "will this work for me?" |
| To make | a photo of a real chain on a real object, about 1 to 3 MB, and a button | the panel, the posing, the matching |

What is lost without it is a try for someone with no phone at hand, or whose phone's camera is refused. The opening's demo already shows them what they would get. If people turn out to stop at the pairing code, the sample photo can come back as a line in this panel ("Measure a sample photo instead"): the measuring is there, and only the photo is missing.
