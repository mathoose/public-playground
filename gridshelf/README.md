# GridShelf

Modular cabinet shelf on a **20 mm grid**: 12.7 mm panel with filleted square holes, separately printed press-fit legs that print lying on their side (supports OFF), and a fit-test strip.

**GridShelf v5 · Dec 3, 2026** (package v4.1)

The page starts with the flat grid tile that locks the two plates, then the leg-and-hole test. The modeler clearance is the room under the shelf for cups or plates: the leg length, not including the peg.

## Open the designer

[Open designer](https://htmlpreview.github.io/?https://github.com/mathoose/public-playground/blob/cursor/gridshelf-slide-lock-4eba/gridshelf/index.html)

After merge: [designer on main](https://htmlpreview.github.io/?https://github.com/mathoose/public-playground/blob/main/gridshelf/index.html) · [files on GitHub](https://github.com/mathoose/public-playground/tree/main/gridshelf)

Also listed on the [3d print hub](https://mathoose.github.io/cursor-apps/3d-printing-library/) and [Mathoose3Dprints on Etsy](https://www.etsy.com/shop/Mathoose3Dprints).

## Leg types

- **Standard / corner-flush** — peg both ends; printed length = height + 12 mm
- **Base / base corner** — flat chamfered foot on the cabinet floor, peg on top only; printed length = height + 6 mm

## Print notes

1. **Print the fit-test plate first.** Peg labels read left-to-right from above as printed.
2. Shelf flat on the bed; legs already lying on their flat bed face — **supports OFF**.
3. Insert stacked legs with **flat faces pointing the same way** so columns line up flush.
4. Use base legs for the bottom row on the floor; stack standard/corner legs above the first shelf.

Ready-made STLs and P1P `.gcode.3mf` files are in `STL/` and `PrintReady/`. [Download everything](gridshelf-v4.1-everything.zip).

## Rebuild

```bash
npm install
npm test
npm run build
```

`app.bundle.js` is committed so htmlpreview works without `npm install` on the phone.
