# Chain card links

[← Back to the README](../README.md)

A chain measured on its own gets a card whose QR code opens the phone page set up for that chain: its pitch and pin diameter as measured with calipers, and its colours. The card holds a link; this page is its grammar. The decision behind it is D30 in [web-build.md](web-build.md).

The link is built and read by `splinelink/chainlink.py` and its TypeScript port `web/src/pipeline/chainlink.ts`. Both are checked against one file of test vectors, `web/src/pipeline/chainlink-vectors.json` (good links, refused links with their messages, built links), so the two give the same answer and the same words. `splinelink chain-link` makes a chain's link and card.

## The link

```
https://splinelink.com/phone/#cal=1;base=snap;p=12.987;d=8.78;k=e
```

**The address.** Cards carry `https://splinelink.com/phone/` (`PHONE_PAGE` in both languages; D35 in [web-build.md](web-build.md)). The link is read from its fragment alone, by the page and by the Scan key (`web/src/camera/qr.ts`): a card carries only numbers, so its host isn't checked, and a card made on a development address works too.

One fragment parameter, `cal`, beside any others in the fragment (`#pair=…&cal=…` and `#cal=…&pair=…` both work; each reader strips only its own key). Being in the fragment, it never reaches a server. Its value is `;`-separated fields, the version first and the check character last:

```
value    = version *( ";" field ) ";k=" check
version  = "1"
field    = name "=" text          ; name: lowercase letters
check    = one of 0-9 a-z
```

| Field | Meaning | Values | If left out |
|---|---|---|---|
| `1` | the format version (first, no name) | `1` | required |
| `base` | the chain's preset, `data/chain-<base>.yaml` (`oring` is `data/chain.yaml`) | a preset this site has | required |
| `p` | pitch, mm | digits with up to 3 decimals; 25% to 400% of the preset's pitch | required |
| `d` | pin diameter, mm: the chain's width across a pin, what touches the target, as people read and type it | digits with up to 3 decimals; within ±10% of the preset's at the chain's scale | the preset's at that scale |
| `shade` | the fiducials' shade against the links | `light`, `dark` | the preset's |
| `ch` | the colour channel detection reads (the spec's `gray_channel`, [experiments/colour_channel/](../experiments/colour_channel/README.md)) | `luma`, `r`, `g`, `b` | the preset's (`luma`) |
| `n` | pins in the chain (the calibration wizard always gives it) | a whole number, 3 to 200, no leading zero | the preset's |
| `k` | the check character (last) | below | required |

**The pin diameter and its half.** The code, the presets and the relay's `curve` message keep half the pin diameter, `half_width_mm`, which is how far the curve is from the pin line. Only the link has the whole: `link_value` doubles the half and `parse_link` halves the diameter (`linkValue` and `parseLink` in the port). Both are exact, so a link that is read and written again is the same link, for every value with up to 3 decimals (tested from 0 to 40 mm). The diameter is what is rounded, not its half. A half width of 4.445 mm is `d=8.89`; one of 4.4405 is `d=8.881`, and is read back as 4.4405; one of 4.44026 doubles to 8.88052, is written `d=8.881` and is read back as 4.4405. Rounding moves the diameter by at most 0.0005 mm and the curve by half of that. Until 2027-01-02 the link gave the half, as `h`. No card had been given to anyone, so `h` is now a field like any other that the site does not know, and the format version is still 1.

Everything else about the chain (the fiducial's kind and size, the contact model, the bend limit) is the preset's design and comes from `base`. **A preset named on a printed card is never changed in place**: a revised design takes a new name, since cards are permanent and the site is not. The bend limit is the exception: it limits the reading software, not the chain, so it may be tuned in place.

**A scaled chain** (2026-12-28). Up to 2% off the preset's pitch is the print's own error, and only the pitch differs. Past that the chain was printed at another scale: its pin diameter (unless `d` gives it) and its rims are scaled with the pitch (`at_pitch` in `splinelink/chain.py`, `atPitch` in the port), and the pages say its size, for example "150% of the model's size". The rims matter because detection tells the chain by its pitch against their size. A chain k times as large, photographed from k times as far, makes the same photo, so scales can be simulated exactly: 9 photos (an S, a 30 mm pipe and a 40 mm cove, at tilts of 5°, 20° and 30°) all read whole at 25% to 400%, with the worst pin 0.0053 mm off times the scale, as at 100%. With the design's rims, 5 of the 9 failed at 150% and all of them at 200% and up and at 50% and under. This is the software alone: no scaled print has been tried, and whether the clip still snaps and grips is not known.

Reading a link:

- The value is percent-decoded (a QR reader or a messenger may have written `;` as `%3B`), trimmed and case-folded, so `1;BASE=SNAP;P=12.987;…` reads the same as the lowercase link. A link may be given whole, as its fragment (`#cal=…`), as `cal=…` or as the value alone.
- Checked in this order, the first failure is the message: the value starts with a version number; a version above 1 is from a newer site ("reload the page"); the last field is `k=` and one character (else the link was cut short); the check character; each field is `name=value`, given once, and known (version 1 refuses a field it does not know, and says to make a new card or calibrate again if reloading the page does not help); `base` and `p` are given; the preset exists; the numbers' form; the bands; the words.
- Fields between the version and `k` may come in any order. The builder writes them in the order of the table, numbers rounded half up to 3 decimals and written without trailing zeros (`13`, not `13.000`), and leaves out what is not given.
- Errors are sentences a person can act on, for example "This chain card's code is damaged (check character): scan it again or type the pitch in Settings." (Python: `ChainLinkError`, a `ValueError`; TypeScript: `ChainLinkError`, a `PipelineError`; each has a `code`, which the vectors name.)

## The check character

Luhn mod N with N = 36 over the alphabet `0123456789abcdefghijklmnopqrstuvwxyz`, computed on the value before `;k=`, counting only its digits and letters (case-folded); `;`, `=` and `.` are skipped. The QR code corrects its own damage; the check is for links typed by hand or cut short.

To make it: give each counted character its place in the alphabet (`0`–`9` are 0–9, `a` is 10, … `z` is 35). From the right, double every other one, starting with the rightmost. Of each doubled number keep `a // 36 + a % 36` (its two base-36 digits summed). Add everything up; the check character is the one at place `(36 − sum % 36) % 36`.

To check: append the check character and do the same with the doubling starting one place to the left (the check character itself is not doubled); the sum is a multiple of 36.

What it catches (measured in `tests/test_chainlink.py` and `chainlink.test.ts`): every change of one counted character (665 of 665 on the example below) and every swap of two neighbouring counted characters except `0`↔`z` (1 pair of 630). It does not see a moved decimal point (`.` is not counted), but a moved point puts the pitch or the pin diameter far outside its range, which is refused.

### Worked example

`1;base=snap;p=13` counts `1 b a s e s n a p p 1 3`:

| Character | Place | Weight | × | Kept |
|---|---|---|---|---|
| `1` | 1 | ×1 | 1 | 1 |
| `b` | 11 | ×2 | 22 | 22 |
| `a` | 10 | ×1 | 10 | 10 |
| `s` | 28 | ×2 | 56 | 21 (1·36 + 20: 1 + 20) |
| `e` | 14 | ×1 | 14 | 14 |
| `s` | 28 | ×2 | 56 | 21 |
| `n` | 23 | ×1 | 23 | 23 |
| `a` | 10 | ×2 | 20 | 20 |
| `p` | 25 | ×1 | 25 | 25 |
| `p` | 25 | ×2 | 50 | 15 (1 + 14) |
| `1` | 1 | ×1 | 1 | 1 |
| `3` | 3 | ×2 | 6 | 6 |

The sum is 179; 179 % 36 = 35; (36 − 35) % 36 = 1, so the check character is `1` and the link is `1;base=snap;p=13;k=1`.

The same algorithm over the alphabet `abcdef` gives `e` for `abcdef`, the example in Wikipedia's article on the Luhn mod N algorithm; it is the first of the vectors' check characters.

### More examples

| Chain | `cal` value |
|---|---|
| snap-fit, pitch 13 mm | `1;base=snap;p=13;k=1` |
| snap-fit, pitch 12.987, pin diameter 8.78 | `1;base=snap;p=12.987;d=8.78;k=e` |
| snap-fit, pitch 12.98749 (rounded) | `1;base=snap;p=12.987;k=u` |
| snap-fit, 13.2, 8.8, dark fiducials, blue channel, 40 pins | `1;base=snap;p=13.2;d=8.8;shade=dark;ch=b;n=40;k=8` |
| O-ring chain, pitch 9.95, pin diameter 8 | `1;base=oring;p=9.95;d=8;k=x` |

## Making a card

```bash
uv run splinelink chain-link --pitch 12.987 --pin-diameter 8.78 --qr out/card.svg
# https://splinelink.com/phone/#cal=1;base=snap;p=12.987;d=8.78;k=e
```

`--shade dark`, `--channel b`, `--pins 20` and `--base` add the other fields; `--page` sets the phone page (the default is the live site's). The card is 85.6 × 54 mm (a bank card): the QR code (error correction M, with its 4-module quiet zone), the numbers in words and the link in small type for a person to type. Print it at 100% scale.

To measure with the numbers on a computer: `splinelink measure PHOTO --chain-link URL`, or `--pitch` and `--pin-diameter` over the chain file's. `splinelink synth --pitch P` renders a chain off its nominal pitch, to test both.

## On the pages

On the ordinary pages since 2026-11-30 (in debug mode only before then; a card made then carries `?debug`, which turns debug mode on, and Leave debug mode turns it off). The phone page reads a card's link when it opens and when a link is scanned while it is open, from the address or from the page's own Scan (the QR reader); a toast says which chain was set up, with Undo. The phone keeps up to 10 calibrated chains (Settings, Chain, beside the presets; **Type a pitch** makes one by hand), and each photo keeps the numbers of the chain it was measured with. The paired desktop page hears the phone's chain (the relay's `chain` message carries the same link text) and Measure a photo uses it; the desktop page also reads a link in its own address. The desktop page drops a stored link it can't read, such as one from an earlier version, when it opens. Code: `web/src/phone/calibration.ts` and `settings.ts`, `web/src/desktop/use-chain.ts`.
