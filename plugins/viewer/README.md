# Pi Viewer

[Português](README.pt-BR.md) · [Install and verify](SKILL.md) · 0.1.0 · Pi Roam 1.12.0

Inspect a local 3D mesh on a desktop or phone without attaching it to a chat. In a Coding session, select **Viewer** (under **Tools** if grouped) or run **Open Viewer**. Try the example ring first.

1. Use **Choose model** to select a trusted file on this device. This is a local picker, **not** Pi’s attachment button. Don’t drop private files into chat.
2. Drag to rotate and pinch or scroll to zoom. Alternatively use the on-screen arrows and **− / +**, or focus the canvas and use the arrow keys and **− / +**. **Front**, **Right** and **Top** fit standard Z-up views. **Reset** or **Home** returns to the initial angle.
3. Check the triangle count and approximate XYZ extents in the file’s own units. Verify dimensions, tolerances and completeness in CAD. **Clear** releases the model from the panel and returns to the example. An unsuccessful replacement also returns to the example.

## What opens

- **STL**: exact-length little-endian binary (including headers beginning with `solid`), or ASCII with standard facet/loop/vertex lines.
- **OBJ**: `v` positions and `f` faces with positive or relative indices referring to earlier vertices. Optional `vt` and `vn` references are checked but not rendered. Groups, materials and textures are ignored. No curves, points, lines, scripts or external resources.
- **Very limited STEP** (`.stp`, `.step`): one Part 21 `FACETED_BREP` → `CLOSED_SHELL` → `FACE`, each with one `FACE_OUTER_BOUND` or `FACE_BOUND` → `POLY_LOOP` of 3D `CARTESIAN_POINT`s. Only these facets are displayed, in raw coordinates. No general STEP, advanced B-reps, holes within a face, assemblies, placements, unit conversion, IGES, glTF, HTML or SVG. For other CAD files, export a triangulated STL or OBJ in your CAD application.

Use triangles or strictly convex planar faces with 3–32 corners. Zero-area triangles are skipped and counted. The viewer is not a file validator: it doesn’t verify closed solids, topology, units or other STEP entities. The flat-shaded orthographic preview uses a depth buffer on Canvas 2D; thin details can disappear and a flat sheet may be invisible edge-on. Rotate to inspect it.

Limits: 12 MiB, 150,000 triangles, 300,000 OBJ vertices, UTF-8 for text. STL/OBJ text lines up to 4,096 characters. STEP: up to 100,000 entities and 32,000 faces. Dense models may be slow, drawn at lower resolution or refused. Simplify the mesh or zoom out if needed.

## Access and privacy

Only availability is shared through Pi. The plugin reads the chosen file into this browser tab, not from Pi session files. It neither uploads nor stores models, displays file names, contacts third parties, grants agents access nor edits CAD files. People in the same chat do not receive your selection. Like any displayed content, a model is visible on your screen. Clear it before screen sharing. Closing or reloading the panel can lose the selection.

Install once in **Global**. Current and future chats inherit the feature through projects unless inheritance is off or locally overridden. In a chat or project use **Settings → Viewer access → Disable here**. The panel, shortcut and command stop here and in inheriting chats, not in other places. Restore via **Disabled here → Enable**. No file is deleted; reselect it to preview again.

The rail uses Pi Browser patterns ([LICENSE.jan](LICENSE.jan), [LICENSE.roland](LICENSE.roland)).
