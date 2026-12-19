# Editable DXF exchange

The millimetre fixture `planar.dxf` combines entity records from two external writers. The small test envelope keeps the sheet at 297 × 210 mm and omits the original dimension blocks so import must recover the dimensions from their definition points.

- ezdxf 1.4.4 generated the circle at (35, 160) with radius 10, an arc at (80, 160) with radius 20 from 330° through zero to 60°, a rotated dimension from (20, 90) to (50, 130) and a horizontal dimension from (100, 110) to (150, 110). Both dimensions measure 50 mm.
- DXF Writer 2.10.1 generated the 2 × 2 text table at (170, 170) with 10 mm rows, 35 mm columns and Cyrillic labels.

Run `node src/drawing/exchange/dxfRoundTrip.test.cjs` after `npm ci`. The test uses dxf-parser 1.1.2 to check the exported geometry, measurements and display blocks, then reimports the cells with the original DXF group pairs. dxf-parser skips ACAD_TABLE records. The browser test `e2e/test_dxf_exchange.py` covers the file picker, native drawing state, Undo/Redo, download and reimport.

## Scope

Editable export writes R2007 XY circles and circular arcs, plain linear and aligned dimensions, and unrotated rectangular text grids of up to 10,000 cells with at most 250 encoded characters per cell. It includes anonymous graphics blocks for dimensions and tables. Compatible R2000 export uses text and lines. Complex dimensions and unsupported table layouts fall back to graphics. Import warns about unsupported entities, lost references and style changes. Merged cells, block cells and non-planar geometry are outside the subset.

A native assembly BOM retains its source links in the drawing. DXF contains a static view of the BOM and its balloon values. Import into a sheet containing either uses a separate sheet to protect those links. Use the native document for editing associations and CSV for parts data.
