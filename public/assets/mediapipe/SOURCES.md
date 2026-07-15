# MediaPipe hand tracking assets

Runtime package: `@mediapipe/tasks-vision@0.10.35` (Apache-2.0).

The files in `wasm/` are copied byte-for-byte from
`node_modules/@mediapipe/tasks-vision/wasm/` for same-origin loading. The
Hand Landmarker model is the official MediaPipe model, whose model card lists
the Apache License 2.0.

- Model: <https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task>
- Model card: <https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Hand%20Tracking%20%28Lite_Full%29%20with%20Fairness%20Oct%202021.pdf>
- MediaPipe: <https://github.com/google-ai-edge/mediapipe>

## SHA-256

```text
fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1  hand_landmarker.task
e7fd9858e8e8f221d9b96eddc11f8e077f263e0b7bbd79d3cbe882b134274f8c  wasm/vision_wasm_internal.js
6a5c64584c2ab61c763b6e204afbdbc7ce1caf7f5216187322bca8df94f646bc  wasm/vision_wasm_internal.wasm
1f1d6215324a1fe62f6742d49a3db911170987ca18ad8c1b75f1a1c82acf2b44  wasm/vision_wasm_module_internal.js
617b8e0248dbd27e9d7ece4218004eae4cefb499196d1bb4fa0e3fef21708756  wasm/vision_wasm_module_internal.wasm
438d1fe8ff7f4d946025bc211c291543c037d8a3785ed4eee60f1f521b236296  wasm/vision_wasm_nosimd_internal.js
8a3092d34c79d3f57e6ba8592105e8a90f6b07c27891ffecd14cca428bfd3e31  wasm/vision_wasm_nosimd_internal.wasm
```

The public URLs are intentionally stable and are cached by the Soulmine
service worker. When replacing any file under this directory, bump/version its
URL or use the project's asset-cache reset release flow.
