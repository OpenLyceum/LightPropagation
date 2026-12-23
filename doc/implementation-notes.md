# Light Propagation — Implementation Notes

Notes for maintainers. The physics is documented for educators in [model.md](./model.md).

## Architecture

Light Propagation is a four-screen SceneryStack simulation of light passing through polarizers and
wave plates, with a true-3D wave view rendered through `scenerystack/mobius` (three.js). All four
screens share one model core and one 3D display; each screen composes them with a screen-appropriate
initial state and control surface.

```
main.ts
  ├─ src/intro/            IntroScreen: one wave (polarization / amplitude / wavelength)
  ├─ src/polarization/     PolarizationScreen: two waves + sum, shared λ, κ-only material
  ├─ src/wave-plates/      WavePlatesScreen: locked V+H basis, n-only material, QWP/HWP presets
  └─ src/lab/              LabScreen: full EMANIM parity (presets menu, all controls, permalinks)

src/preferences/           lightPropagationQueryParameters + Preferences dialog
src/common/                TimeModel (composed into WaveSceneModel, unitless, starts playing),
                           LightPropagationPanel / LightPropagationButtonOptions (projector-safe
                           panels and flat buttons), LightPropagationScreenIcons

src/common/model/          plain axon classes — no mobius imports, fully unit-testable
  ├─ PolarizationType.ts   "vertical" | "horizontal" | "leftCircular" | "rightCircular"
  ├─ WaveEquations.ts      pure static math: region phase/decay, field components, B from E
  ├─ EMWave.ts             one wave's Properties (enabled, polarization, A, w, δ, reversed)
  ├─ OpticalMaterial.ts    slab Properties (enabled, m, n/κ per wave, sameAsWave1 coupling)
  ├─ FieldSampler.ts       static 1153-point x-grid + preallocated Float32Array field buffers
  ├─ WaveSceneState.ts     serializable state type + defaults + merge + clamp/snap validator
  ├─ WaveSceneModel.ts     shared screen-model core (composed, not subclassed)
  ├─ LabPresets.ts         20 EMANIM presets as PartialWaveSceneState entries
  └─ labQueryParameterMapping.ts pure permalink mapping (both directions)

src/common/view/
  ├─ WaveDisplayNode.ts    3D Three.js viewport (with threeCompat.ts, the only mobius imports)
  ├─ threeCompat.ts        typed Three.js compatibility shims for scenerystack/mobius on three ~0.185.1
  ├─ WaveSceneCamera.ts    yaw/pitch/range/parallel Properties + camera presets
  ├─ WaveScreenView.ts     shared ScreenView base: 3D node, time control, Reset All, layout
  └─ WaveControlNode.ts, MaterialControlNode.ts, ViewControlNode.ts, …
```

Data flows Model → View through AXON `Property` objects; the hot path (field sampling) writes into
preallocated `Float32Array` buffers once per frame instead.

## Key design decisions

- **Composition over inheritance.** Every screen model holds a `scene: WaveSceneModel` with a
  screen-specific `PartialWaveSceneState` for startup and reset. Cross-screen physics lives in
  `src/common/model/` only.
- **Serializable state is physics-only.** `WaveSceneState` (presets + permalinks) excludes camera
  and display toggles, mirroring EMANIM. Lab watches `scene.stateProperties` and flips to `"custom"`
  on manual edits (`scene.isApplyingState` guards bulk apply/reset).
- **Model/view test seam.** Vitest runs in happy-dom (no WebGL). Nothing under `src/common/model/`,
  the screen `model/` directories, or `tests/` may import mobius transitively — physics is fully
  unit-tested; the 3D layer is verified manually against EMANIM.
- **Mobius isolation & explicit WebGL initialization.** `WaveDisplayNode.ts` and `threeCompat.ts`
  are the only files importing three.js/mobius. `threeCompat.ts` installs typed compatibility shims
  (`applyThreeCompatibilityShims()`) so SceneryStack's `mobius` layer runs on modern `three`
  (`~0.185.1`), restoring `WebGLRenderer.context`, `Scene.dispose()`, and a plain WebGL context
  probe for `ThreeUtils.isWebGLEnabled()` that accepts software renderers. `WaveDisplayNode`
  represents WebGL scene initialization explicitly through a single nullable `rendering` bundle
  (`rendering: { ... } | null`): when WebGL is unavailable, `rendering` is `null` and a localized
  warning is shown instead of relying on definite-assignment fields. `WaveScreenView` replicates
  the `ThreeIsometricNode` plumbing (not barrel-exported by scenerystack), calls
  `sceneNode.render()` from `ScreenView.step()` after the model steps, and emulates parallel
  projection by narrowing FOV while dollying out (EMANIM trick).
- **Scene framing is a per-screen choice.** The three.js canvas covers the whole window and the
  Scenery panels are painted over it, so each screen declares a `panelLayout` (`"singleColumn"` |
  `"twoColumn"`) and `WaveScreenView` picks the matching projection offset and starting camera
  range from `SCENE_FRAMING`. Screens with two panel columns must start further out, or the right
  end of the axis — the transmitted wave and its E-vector arrow — hides behind the controls.

## Preset / permalink flow

- **Presets (Lab):** `src/common/model/LabPresets.ts` → `LabModel.presetProperty` → `scene.applyState()`.
- **Query parameters & validated overrides:** declarations live in `src/preferences/lightPropagationQueryParameters.ts`
  (all `public`, including `?wavelengthDependentAbsorption` surfaced in Preferences → Simulation via
  `LightPropagationPreferencesModel`); pure bidirectional mapping lives in
  `src/common/model/labQueryParameterMapping.ts` (unit-testable, no QueryStringMachine import).
  Application order is defaults → `preset` → explicit parameters. `lightPropagationQueryParameters.ts`
  inspects `QueryStringMachine.warnings` around parsing so invalid values (which fall back to schema
  defaults) are excluded from `getLabQueryParameterValues()` rather than silently overriding a
  selected preset; finite numeric overrides are clamped and snapped to the slider grid by
  `WaveSceneState`. `LabScreen` feeds mapped state as `LabModel`'s initial state so Reset All
  restores the permalink. "Copy link" passes the live locale and absorption preference to
  `getPermalinkPassthrough()` and always writes `initialScreen=4` (the Lab's position in `main.ts`).

## Accessibility

Each screen has its own `*ScreenSummaryContent` and `*KeyboardHelpContent`, with strings under
`a11y.<screenKey>`. The 3D view is a single focusable node: arrow keys / WASD orbit the camera
through a `RichDragListener`, and `+` (Shift with `=`, or the numpad key) / `=` / `-` zoom (`WaveViewHotkeyData.ts`, shared by the
listener and the help row). It has the `application` role so screen readers pass the arrow keys
through. The zoom buttons in `ViewControlNode` are the touch equivalent. Shared phrase builders for the summaries live in
`src/common/view/summaryPhrases.ts`.

## Testing

- **Unit & leak tests** (`npm test`, Vitest with `happy-dom` and `--expose-gc`):
  - `tests/WaveEquations.test.ts`, `tests/FieldSampler.test.ts` — pure field math and grid sampling
  - `tests/WaveSceneModel.test.ts`, `tests/TimeModel.test.ts` — physics, state round-trip, and time stepping
  - `tests/PolarizationModel.test.ts`, `tests/LabModel.test.ts`, `tests/WaveSceneCamera.test.ts` —
    the fixed-axis polarizer, the preset selector, and orbit/zoom
  - `tests/WavePlatesModel.test.ts` — retardation Δφ and the exact QWP/HWP presets
  - `tests/LabPresets.test.ts`, `tests/labQueryParameterMapping.test.ts` — presets, validated
    permalink overrides, and state→preset matching so a copied link reopens with its preset selected
  - `tests/memory-leak.test.ts` — `TimeModel` dispose and that a dropped `WaveSceneModel` is collected
- **Browser checks** (`npm run test:browser`): `tests/browser/interaction.spec.ts` covers zoom keys and
  buttons, drag direction, live-region messages, the copied link, and the no-WebGL fallback.
- **Fuzz & soak:** `tests/fuzz/fuzz.spec.ts` (`npm run test:fuzz`) and headless/browser memory
  soaks in `tests/soak/headless.soak.ts` and `tests/soak/browser.spec.ts` (`npm run test:soak`).

What the 3D layer draws has no automated test (happy-dom has no WebGL); check it by eye against the EMANIM
web app after any change to `WaveDisplayNode.ts`, `threeCompat.ts` or the `three` pin.

## Known gaps

- `THREE.Line` renders 1 px on ANGLE/Windows; thicker sum curves would need `Line2` or a ribbon mesh.
- es/fr translations were machine-drafted and marked for native review.
- Screens live for the whole session and the three.js resources in `WaveDisplayNode` are created
  once per screen, so nothing is disposed during normal use.
