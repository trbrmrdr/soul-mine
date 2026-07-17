# SeedThree development source

- Upstream: https://github.com/SkyeShark/SeedThree
- Local checkout: `Resources/SeedThree`
- Audited revision: `3a1b511ebb891cb2274ac1b1fbad4fd22d48d5ad`
- License: MIT (`Resources/SeedThree/LICENSE`)
- Soulmine integration: offline geometry bake plus runtime PBR material binding; SeedThree runtime/WebGPU code is not copied or imported.

`npm run seedthree:bake:dev` creates an ignored development pack in
`.dev-control/seedthree-packs`. The dev server exposes that pack and the upstream
asset checkout through read-only URLs. The manifest catalogs every upstream
resource, while the runtime fetches only a demanded species and its three LODs.

Production builds do not mount either development URL and do not copy the
upstream checkout. A release pack must later be created explicitly from the
artist-selected species/textures and retain this provenance plus the MIT license.
