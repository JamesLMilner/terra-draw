# Shared adapter rendering

This private workspace holds the frame scheduler for the six adapters and the GeoJSON source cache which can be optionally used (currently used for Mapbox GL and MapLibre GL). Each adapter imports the TypeScript files directly so Microbundle includes the implementation in that adapter. The only Terra Draw runtime dependency is the existing `terra-draw` peer.

The core checks for `renderFromStore` before sending changed IDs. Older adapters keep receiving complete snapshots via `render`. Older cores can call `render` on new adapters, which batch those snapshots before painting. Only the combination of a new core and a new adapter avoids copying the entire store on each edit. 

The adapter TypeScript projects use the packages directory as their common source root. This keeps relative imports valid inside each adapter’s published `dist` directory. When changing the build, check that `npm pack --dry-run` includes the adapter declaration and the shared frame declaration.
