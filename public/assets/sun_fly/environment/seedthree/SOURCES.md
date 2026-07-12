# SeedThree terrain resources

Source repository: https://github.com/SkyeShark/SeedThree

Local source checkout used for this integration:

- `Resources/SeedThree` (workspace-relative source checkout)
- commit `3a1b511ebb891cb2274ac1b1fbad4fd22d48d5ad`
- SeedThree version `0.1.0-alpha`

Adapted concepts:

- deterministic layered terrain noise from `src/core/environment.js`;
- coordinated grass / gravel / rock material blending from `src/core/environment.js` and `src/core/terrain-material.js`;
- shared wind controls from `src/core/wind.js`;
- directional sun and shadow configuration from `src/main.js`.

Copied assets:

- `assets/ground/grass_*`;
- `assets/ground/rock_*`;
- `assets/ground/gravel_*`;
- `assets/ground/desert_ground_*`;
- `assets/ground/desert_rock_*`;
- `assets/ground/desert_sandstone_*`;
- `assets/ground/blend_brush.png`.
- all remaining `assets/ground/*.png` texture families used by the eight-theme
  Morph terrain catalog;
- `assets/leaves/{grass_tuft,sagebrush,blackbrush,creosote}_*`, copied into the
  runtime `ground-cover/` directory for the opt-in scatter layer.

The copied asset files are preserved unchanged. Runtime loading is opt-in through the MorphMesh environment configuration, so legacy presets do not allocate these textures.

License: MIT. See `SEEDTHREE_LICENSE.txt` in this directory.
