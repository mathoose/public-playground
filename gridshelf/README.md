# GridShelf

Modular cabinet shelf on a **20 mm grid**: 12.7 mm panel with filleted square holes, separately printed press-fit legs that print lying on their side (supports OFF), and a fit-test strip.

**GridShelf v1 · Nov 28, 2026**

## Open the designer

[Open designer](https://htmlpreview.github.io/?https://github.com/mathoose/public-playground/blob/cursor/gridshelf-7a62/gridshelf/index.html)

After merge: [designer on main](https://htmlpreview.github.io/?https://github.com/mathoose/public-playground/blob/main/gridshelf/index.html) · [files on GitHub](https://github.com/mathoose/public-playground/tree/main/gridshelf)

Also listed on the [3d print hub](https://mathoose.github.io/cursor-apps/3d-printing-library/) and [Mathoose3Dprints on Etsy](https://www.etsy.com/shop/Mathoose3Dprints).

## Print notes

1. **Print the fit-test plate first.** Try peg + hole combinations; set both peg fit and shelf hole size in the designer.
2. Shelf flat on the bed; legs already lying on their flat bed face — **supports OFF**.
3. Insert stacked legs with **flat faces pointing the same way** so columns line up flush.

Ready-made STLs and P1P `.gcode.3mf` files are in `STL/` and `PrintReady/`. [Download everything](gridshelf-v4-everything.zip).

## Rebuild

```bash
npm install
npm test
npm run build
```

`app.bundle.js` is committed so htmlpreview works without `npm install` on the phone.
