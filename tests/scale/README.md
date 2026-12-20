# Large model checks

Run after `npm ci` and installing the Chromium dependencies from e2e.

```sh
node tests/exact-picking-check.cjs
python -m pytest -qs e2e/test_model_scale.py
```

The Python checks bundle the actual React tree and viewport picking helper
into isolated Chromium pages. The fixtures do not increase document limits
or ship a test route. Run the existing history, exact selection and planar
mate scenarios against the production preview for application coverage.

## Picking

At 4,096 indexed triangles the viewport builds one indirect MeshBVH per
immutable inspection result. Smaller meshes retain native Three.js raycasts.
Assembly occurrences share the acceleration structure. Clipping is tested
in world coordinates before choosing the closest visible face. The index
buffer still maps triangles to the original OCCT face ranges. The last
release removes the shared entry.

One local Node sample with 32 transformed rays, 12 timed batches after warmup:

| OCCT mesh | Triangles | Build ms | Retained buffer bytes | Native median ms/ray | BVH median ms/ray |
| --- | ---: | ---: | ---: | ---: | ---: |
| Torus | 12,852 | 46.7 | 142,728 | 1.073 | 0.011 |
| Torus and box | 31,764 | 52.6 | 346,504 | 3.942 | 0.006 |

The browser fixture sends one ray to each of 64 rotated and translated
instances of a 12,288-triangle box. A section removes the front surface.
All 64 object and triangle identities must match the filtered native hits.
The BVH retains 133,600 bytes. The browser check limits BVH buffers to
64 bytes per triangle and verifies that the attachment is released.
Counts exclude the source mesh, JavaScript object overhead and GPU memory.
Building the index is synchronous. Timings depend on hardware and load.

## History

At 200 unique nodes the tree switches to 44 px rows with six overscan rows
per side. Its active descendant stays mounted during manual scrolling.
The 10,000-node fixture exercises movement, typeahead, selection, relation
jumps and ARIA position. It checks a budget of fewer than 100 mounted rows.
The dependency inspector still renders the full relation list. This fixture
uses sparse links and does not measure large transitive dependency graphs.

## Local Chromium comparison

Three fresh pages per version on the same host gave these medians. Time
covers React mount through the first visible tree item observed by Playwright.
The baseline used the same fixture against commit 01a1db1.

| Tree | Mounted rows | DOM elements | Median ms |
| --- | ---: | ---: | ---: |
| Original | 10,000 | 90,018 | 2,720.6 |
| Windowed | 15 | 169 | 64.0 |

For 64 clipped rays after warmup, the local median across three pages was
41.0 ms native and 2.8 ms accelerated, with a separate 13.2 ms median index
build. CI checks pick identities and structural budgets instead of imposing
these host-specific timing numbers.
