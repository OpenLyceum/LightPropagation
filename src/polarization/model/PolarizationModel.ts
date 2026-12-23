/**
 * PolarizationModel.ts
 *
 * Model for the Polarization screen: two always-on waves whose superposition
 * passes through an optional dichroic filter (polarizer) — a material with
 * extinction only (n stays 1.00, so there is no refraction or birefringence
 * on this screen). The filter's axes are fixed: κ₁ absorbs the vertical and
 * κ₂ the horizontal field component of both waves, whichever polarizations
 * the waves are given.
 *
 * The initial state is EMANIM's "Linear + linear, in phase" preset: wave 1
 * vertical + wave 2 horizontal, equal amplitudes, δ = 0, sum shown. The
 * polarizer starts out of the scene but already set to absorb the vertical
 * component, so inserting it has a visible effect.
 *
 * Both waves share one wavelength control: wave 1's wavelength number is the
 * source of truth and wave 2 tracks it (unequal wavelengths are Lab-only).
 */
import type { TModel } from "scenerystack/joist";
import { WaveSceneModel } from "../../common/model/WaveSceneModel.js";
import type { LightPropagationPreferencesModel } from "../../preferences/LightPropagationPreferencesModel.js";

/** Starting κ for the vertical component: over the default slab it transmits about 2% of the amplitude. */
const INITIAL_VERTICAL_EXTINCTION = 0.5;

export class PolarizationModel implements TModel {
  public readonly scene: WaveSceneModel;

  public constructor(preferences: LightPropagationPreferencesModel) {
    this.scene = new WaveSceneModel(
      {
        wave1: { enabled: true, polarization: "vertical" },
        wave2: { enabled: true, polarization: "horizontal" },
        material: { kappa1: INITIAL_VERTICAL_EXTINCTION },
        sumEnabled: true,
      },
      {
        extinctionActsOn: "axes",
        wavelengthDependentAbsorptionProperty: preferences.wavelengthDependentAbsorptionProperty,
      },
    );
    // One shared wavelength control drives both waves.
    this.scene.wave1.wavelengthNumberProperty.link((wavelengthNumber) => {
      this.scene.wave2.wavelengthNumberProperty.value = wavelengthNumber;
    });
  }

  /**
   * Resets all model state to initial values.
   * Called when the user presses the Reset All button.
   */
  public reset(): void {
    this.scene.reset();
  }

  /**
   * Steps the model forward by dt seconds.
   * @param dt - elapsed time in seconds since the last frame
   */
  public step(dt: number): void {
    this.scene.step(dt);
  }
}
