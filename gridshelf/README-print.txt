GridShelf v4.1 - modular cabinet shelf on a 20 mm grid
Mathoose3Dprints / Bambu P1P, 0.4 nozzle, PLA, 256 mm bed

OPEN designer/gridshelf_designer.html in Chrome or Safari (needs internet the first time)
to pick shelf size, shelf hole size (default 14.00 mm), leg height, and peg fit
(14.10 / 14.05 / 13.95 / 13.85 / 13.80), then download STLs. Four leg types:
  - Standard: 18x18 column, peg on both ends, centred on any hole
  - Corner-flush: peg on both ends, sits flush with the shelf corner (max 4)
  - Base: flat foot on the cabinet floor, peg on the top only
  - Base corner: floor foot, flush with the first-shelf corner (max 4)

PRINT FIRST: the fit-test plate (coupon + 5 short labeled pegs). The coupon holes
are 13.90, 13.95, 14.00, 14.05, 14.10 mm; the pegs are 14.10, 14.05, 13.95, 13.85,
13.80 mm. Labels read left-to-right from above as printed (lying on the bed).
Try combinations from both faces. Pick the peg + hole pair that presses in firmly
by hand and pulls out without cracking, then set both the peg fit and the shelf
hole size in the designer and re-export.

PRINTING (P1P, 0.4 nozzle, PLA, 0.2 mm Standard, 2-3 walls, 15% infill, supports OFF)
 - All STLs in STL/ and PrintReady/ are already in print orientation. Do NOT rotate them.
 - Shelves and the fit coupon print flat. Bottom outer edges and hole bottoms are
   50 deg chamfers so they need no supports; top edges stay rounded.
 - Legs and fit pegs print lying on one full-length flat face (including the peg,
   and including the foot on a base leg). Chamfers are 40 deg from vertical or
   shallower, so no supports are needed.
 - A base leg's height is the clear gap from the cabinet floor to the underside of
   the first shelf. Printed length = height + 6 mm. Use base legs as the bottom row;
   stack standard or corner legs above the first shelf. A standard/corner leg's
   height is the clear gap between shelves; printed length = height + 12 mm.

STACKING: a leg above a shelf and a leg below it can share one hole (6 mm peg each
side, 0.7 mm gap). Insert both with the FLAT FACE pointing the same way so the
columns line up flush on the outside. (The peg is slightly off-centre in the column
so the leg can print lying down with no supports. If you rotate one leg 180 deg,
the columns will be offset by 4.2 mm.)

DEFAULT PRINTS already sliced for the P1P (Bambu PLA Basic, 0.2 mm Standard):
 - PrintReady/1_fit_test_5pegs_5holes_P1P_PLA_0.2mm.gcode.3mf
     26.02 g, 55 min 36 s model / 1 h 1 min 50 s total. Supports OFF.
     (Auto-support at 45 deg adds zero support volume: 0 support features.)
 - PrintReady/shelf_10x6_P1P_PLA_0.2mm.gcode.3mf
     93.51 g, 3 h 8 min 33 s model / 3 h 14 min 48 s total. Supports OFF.
 - PrintReady/leg_100_lying_x1_P1P_PLA_0.2mm.gcode.3mf
     13.46 g, 28 min 5 s. Supports OFF.
 - PrintReady/legs_100mm_lying_x4_P1P_PLA_0.2mm.gcode.3mf
     53.40 g, 1 h 25 min 35 s. Supports OFF.
 - PrintReady/base_100mm_lying_x4_P1P_PLA_0.2mm.gcode.3mf
     51.65 g, 1 h 15 min 4 s model / 1 h 21 min 19 s total. Supports OFF.
     (Auto-support at 45 deg adds zero support volume: same 51.65 g, 0 support features.)

Default STLs also include base and base-corner legs at 50, 100 and 150 mm, plus
plates of 4x standard 100 mm and 4x base 100 mm.
