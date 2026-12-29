# Third-party geometry components

The exact geometry adapter uses `occt-wasm` **5.27.0**, pinned in `package-lock.json`. This software uses facilities of the Open CASCADE Technology software.

- The occt-wasm C++ facade, TypeScript wrapper and build tooling are licensed under MIT OR Apache-2.0. [MIT license](public/licenses/occt-wasm-LICENSE-MIT) · [Apache 2.0 license](public/licenses/occt-wasm-LICENSE-APACHE)
- Open CASCADE Technology (OCCT) in the WebAssembly build is licensed under LGPL-2.1-only WITH OCCT-exception-1.0. [LGPL 2.1 license](public/licenses/OCCT-LGPL-2.1.txt) · [Open CASCADE exception](public/licenses/OCCT_LGPL_EXCEPTION.txt)
- The build uses RapidJSON. [RapidJSON license notice](public/licenses/LICENSE_RAPIDJSON.txt)
- The npm 5.27.0 publication and release tag `v5.27.0` identify occt-wasm commit `5c017142d5d9e4860b93ee499f501c806501ef7b`. [occt-wasm source](https://github.com/andymai/occt-wasm/tree/5c017142d5d9e4860b93ee499f501c806501ef7b)
- The release pins the OCCT submodule from the `andymai/OCCT` fork at commit `a9620f61e167ebaef90a15d61d25ebe00a6a8720`. [OCCT source](https://github.com/andymai/OCCT/tree/a9620f61e167ebaef90a15d61d25ebe00a6a8720)

To build the npm package with a modified OCCT, check out occt-wasm at `v5.27.0`, initialize the submodule and edit files in `occt/`. Use Rust 1.95+, Emscripten SDK 5.0.3, CMake and Ninja. Follow the upstream npm setup instructions, then run `bash scripts/fetch-rapidjson.sh`, `cargo xtask build-occt` and `cargo xtask build --release` from the occt-wasm checkout. [Published source and rebuild instructions](public/licenses/occt-wasm-SOURCE.txt) · [Upstream README](public/licenses/occt-wasm-README.md)

The application emits the generated JavaScript glue and WASM as separate assets and loads them lazily in a dedicated worker. To substitute a compatible kernel, replace the WASM at the emitted asset URL, using matching JavaScript glue if the build changes the glue interface. You can also rebuild the application with the replacement package so Vite emits the matching assets.

Existing dependencies retain their respective licenses; see their distributed package notices.

## Feature history scheduling

- [Graphlib 4.1.0](https://github.com/dagrejs/graphlib) supplies the directed dependency graph. Its MIT notice is distributed in `public/licenses/graphlib-LICENSE`.
- [TinyQueue 3.0.0](https://github.com/mourner/tinyqueue) orders ready operations by document priority. Its ISC notice is distributed in `public/licenses/tinyqueue-LICENSE`.

## Drawing exchange

The drawing exporter uses [DXF Writer](https://github.com/dxfjs/writer) (`@tarikjabiri/dxf` 2.10.1) for circular geometry. The [MIT license](public/licenses/LICENSE_DXF_WRITER.txt) accompanies the application. The test suite also uses [dxf-parser](https://github.com/gdsestimating/dxf-parser) 1.1.2 under the MIT license.

## Viewport and history performance

- [three-mesh-bvh 0.10.1](https://github.com/gkjohnson/three-mesh-bvh) accelerates exact mesh raycasts. [MIT license](public/licenses/three-mesh-bvh.txt).
- [TanStack Virtual 3.15.4](https://github.com/TanStack/virtual) supplies the React adapter and virtual list core. Both packages share the [MIT license](public/licenses/tanstack-virtual.txt).

## Workspace storage

[idb 8.0.4](https://github.com/jakearchibald/idb) provides the IndexedDB promise API. [ISC license](public/licenses/idb.txt). Tests use fake-indexeddb 6.2.9 (Apache-2.0) as a development dependency.

## Planar tube clearance

- @flatten-js/core 1.7.2 ([MIT](public/licenses/flatten-core.txt)) for planar circular arcs, polygons and intersections.
- @flatten-js/interval-tree 2.1.1 ([MIT](public/licenses/flatten-interval-tree.txt)) for the geometry library's spatial index.
