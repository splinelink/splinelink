# splinelink: the first-time flow, across the site

How a person gets from a first visit to a curve in CAD, on the computer and on the phone, as the pages do it now. The
decisions behind it are D37 (setup), D38 (the desktop page), D39 (the phone's first screen) and D42 (the opening) in
[`docs/web-build.md`](../docs/web-build.md). `desktop/` beside this file is an earlier draft of a landing page, kept for
reference and not built; `phone/` has the mockup and the sketch that the phone page's layout came from.

## Principles

1. **Organize around the first curve.** The moment that matters is "my first curve appeared on my computer". Everything
   before it is one guided path: a chain, the phone, the CAD program, a photo.
2. **The tool appears with the first spline.** Until then the opening stays, and once a phone has paired a line under it says
   what to do next on the phone.
3. **The chain card is a front door.** Scanning it opens the phone page with the chain set (`/phone/#cal=…`).
4. **Phones at the root go to `/phone/`** (`web/public/to-phone.js`).
5. **Setup can happen in any order.** `#pair=` and `#cal=` are independent and share the fragment, so each page shows what
   is missing, not a fixed sequence.

## What a first-time person has to end up with

| Fact | Where it lives | How it is set | Required? |
|---|---|---|---|
| **Chain known** | the phone's `localStorage` | the card's code (`#cal=`), the calibration wizard, a typed pitch, or the design's 13 mm by default | No: the default reads a slightly-off print slightly large or small |
| **Paired** | both pages' `localStorage` | the computer's code scanned by the phone's camera app or by **Scan** | No: the phone alone has Copy spline and the downloads |
| **Lens known** | the phone's `localStorage` | a photo from the phone's own camera app, or learned from the first still that names it | No: without it the focal length is estimated from the chain, which is less accurate |
| **CAD picked** | the computer's `localStorage` | the CAD column, or the Into CAD panel at the first curve | No: DXF, SVG and Copy spline are always there |
| **First curve** | the phone's history; the computer's list | a photo measured | Yes: this is the success |

## First-run setup

A first-time visitor is walked through setup; a returning one goes straight to the tool. No accounts: each device keeps its
own setup in `localStorage`. The chain and the lens are set on the phone, and the computer shows their state. White rims on
black links are assumed; other colors are a setting reached by a hint. The Fusion palette (`?fusion`) keeps its own pairing
welcome.

### Computer: the desktop page

| State | When | The tool's place |
|---|---|---|
| **Opening** | no spline and no photo | the opening words and the demo; with a phone paired, what to do next on it |
| **Upload** | the same, in desktop-only mode | what to do with the chain, and where the photo goes |
| **Try it with a virtual chain** | the address ends in `#try` | a chain on the screen to scan with the phone, and its three steps ([screen-chain.md](../docs/screen-chain.md)) |
| **Tool** | at least one spline, or a photo being measured | the spline |

At the first spline the page changes before the person's eyes: the opening slides out to the right, the list slides in from the
left, and the strip goes down to the window's foot (`web/src/desktop/reveal.ts`). In a hidden tab it waits until the tab is seen.

Setup and settings are under the tool in three columns, **Chain, Phone** and **CAD**, each with its next step at the top until
it is done. The strip between the tool and the columns says how each stands (D38; `web/src/desktop/setup.ts`).

`/buy/` and `/print/`, where the Chain step leads, have the strip and the columns too, so the other steps stay in view. The
strip floats over the page; a press on it opens the columns over the page, and they are also at the page's end. The
connection's status in the header opens the pairing code on all three pages.

**I've ordered one,** beside Buy a chain and Print your own, is for a chain that hasn't come yet. The strip then says "On its
way" and the phone is next, also once a phone has paired and uses the design's numbers. I haven't ordered one takes it back,
and a calibrated chain ends it.

**Desktop-only mode** (D9), a toggle under Advanced in the Phone column, is for measuring photos on the computer without a
phone. It shows Measure a photo… (on a first visit, the upload area in its place) and its settings, and the strip says "Desktop only" with no pairing step; the code is still
there, folded away. A photo dropped on the page turns it on.

**The CAD pick** decides which export hints the tool shows beside DXF, SVG and Copy spline, which are always there. Copy
spline is the big button only while a picked program pastes the points (Fusion, Onshape, FreeCAD, Blender); otherwise it is
one of the equal buttons. Each picked program adds its hint, and one with an add-on (Fusion, Onshape, FreeCAD, Blender)
opens its install steps at once, in the CAD column. Other exports show only when a picked program uses them; a **More
exports** fold has every one, and CSV, JSON, Fusion CSV and TSV are only there (`web/src/desktop/cad.ts`, `help.ts`).

| Program picked | Hint on the tool page |
|---|---|
| Fusion | Copy spline, then Insert → Paste from splinelink; or the paired add-in puts each spline straight into the open sketch |
| FreeCAD | Copy spline, then Edit → Paste from splinelink |
| Blender | Copy spline, then Add → Curve → Paste from splinelink |
| Onshape | Copy spline, then Custom features → Paste from splinelink, paste into Points |
| SOLIDWORKS | DXF, then Insert → DXF/DWG as a 2D sketch in mm |
| AutoCAD, NX, Creo | DXF, then the import line for that program |
| Inkscape | Copy as SVG, then Edit → Paste |
| OpenSCAD | Copy as OpenSCAD, then paste into your file |

The **Into CAD** panel shows above the exports at the first curve only if nothing is picked, and offers the same pick. A pick,
Done, or a first Copy spline or download ends the panel for good.

### Phone: the setup card

A phone with nothing yet (no chain set, no paired computer, no curve) first gets the opening, with links to buy or print a
chain and a button on to setup; a link with `#cal=` or `#pair=` goes straight to setup (`web/src/phone/intro.ts`).

The setup card stands in place of the working curve while the phone has no photos (`showSetup`). Its rows are in this order,
the first one not done marked as next:

| Row | Done when | Not done: what it offers |
|---|---|---|
| Chain | A calibrated chain is active | Scan the chain's card; links to buy, print and calibrate one, and to set its colors |
| Computer | Paired with a computer | Open splinelink.com there and scan its code |
| Lens | A focal length is known (`savedFocal`, which falls back to `mainLens`) | Choose photo: one photo from the phone's own camera app |

The Lens row shows on every phone. A photo from the ultra-wide or a telephoto lens is learned for that lens, but leaves the
row unticked. A chain that the wizard measured reads **"Calibrated · pitch … mm"**, also when it came by the computer's code.
The phone tells the computer whether a focal length is known and which (the `focal` message), so that the Phone column can
show it.

### The calibration wizard

Camera-free, three steps, one caliper reading a step, each with a drawing of where the jaws go: the outside span (with
the number of rims between the jaws, 10 to start with), the inside span, and the pin diameter at a few pins. The chain is
pushed against a straight edge thinner than itself, which the jaws reach over. The last two can be skipped. The steps'
names are keys, and Next goes past a blank step, so a visitor can look through all three before measuring; the outside
span is asked for at the end. A pitch more than 2% off the design is taken for a chain printed at another scale and said
("This chain is 150% of the model's size"), with a count of rims that would fit the design if there is one. With both
spans, rims of the design's size give a miscount away, and it is refused. The pins in the chain are shown throughout and
can be changed. On a computer it is on `/print/`, and ends in a QR code that pairs the phone and sends it the chain in
one scan, in Go to your splines, back to the tool, and in Print a card. On a phone it is `/phone/calibrate/`, linked from the setup card's Chain row; it saves
the chain, makes it active, and Done goes back to the phone page (`web/src/calibrate/`).

### Handoff: one QR pairs and sends the chain

The wizard's chain rides in the computer's pairing code as `use=`. The phone always makes a `use=` chain its active one,
marked Calibrated, whatever chains it holds and also when it is paired with that computer already. `chain=`, the paired
phone's own chain, only restores a chain to a phone that has none. The computer keeps the wizard's chain, and every code it
shows carries it, until the phone reports that chain back; then its code carries the phone's chain again
(`web/src/desktop/use-chain.ts`). A printed card has the chain card's own `#cal=` code, never the pairing.

## What is next, live

One line under the opening words, from when a phone has paired until the first spline (`web/src/desktop/coach.ts`). It follows
what the phone tells the computer, the first of these that holds:

| What the phone says | The line |
|---|---|
| The camera is open: the `activity` message, sent when Scan opens and closes | how to hold the phone |
| Its page is closed: no `hello` | open the page on the phone |
| No calibrated chain: its `chain` message has `null` | scan the chain's card (when it arrives, for a chain on its way) |
| Anything else | wrap the chain, lay it flat and tap Scan |

The chain is advice, not a gate: with the camera open, the photo is next.

Both sides' contract is `web/src/relay/messages.ts`; they change together (D45).

## Pairing with both

A phone can be paired with the website and the Fusion palette at once. They are two browsers with two secrets, so two rooms on
the relay, and the relay and the desktop pages need nothing for it; it is all on the phone page (`web/src/phone/pairings.ts`).

- **At most two pairings, one of each kind,** website and Fusion. The kind is learned from the computer's `hello` (the palette
  says "Fusion"). A new code of a kind already held replaces that one, and a third pairing drops the oldest.
- **Each pairing has its own link, outbox and sync state.** Every curve goes to both, settled separately, so a closed palette
  still gets the curve when Fusion next opens.
- **Stars, names and deletions** go through the phone: a change on either computer reaches the other, and a deletion anywhere
  deletes everywhere.
- **The computer pill** on the phone names both, and its details list each with its outbox and **Forget**.
