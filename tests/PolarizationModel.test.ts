/**
 * PolarizationModel.test.ts
 *
 * Verifies the Polarization screen's polarizer: inserting it has an effect
 * from the starting state, it absorbs by field component rather than by wave,
 * and the two waves share one wavelength.
 */

import { describe, expect, it } from "vitest";
import type { PolarizationType } from "../src/common/model/PolarizationType.js";
import { WAVE_SAMPLE_COUNT } from "../src/LightPropagationConstants.js";
import { PolarizationModel } from "../src/polarization/model/PolarizationModel.js";
import { LightPropagationPreferencesModel } from "../src/preferences/LightPropagationPreferencesModel.js";

/** Largest |component| beyond the slab, per axis. */
function transmitted(buffer: Float32Array): { y: number; z: number } {
  let y = 0;
  let z = 0;
  for (let i = Math.floor(0.8 * WAVE_SAMPLE_COUNT); i < WAVE_SAMPLE_COUNT; i++) {
    y = Math.max(y, Math.abs(buffer[2 * i] ?? 0));
    z = Math.max(z, Math.abs(buffer[2 * i + 1] ?? 0));
  }
  return { y, z };
}

function modelWithPolarizer(polarization1: PolarizationType, polarization2: PolarizationType): PolarizationModel {
  const model = new PolarizationModel(new LightPropagationPreferencesModel());
  model.scene.wave1.polarizationProperty.value = polarization1;
  model.scene.wave2.polarizationProperty.value = polarization2;
  model.scene.material.enabledProperty.value = true;
  model.scene.sampleNow();
  return model;
}

describe("PolarizationModel", () => {
  it("transmits only the horizontal part of the sum as soon as the polarizer is inserted", () => {
    const { sampler } = modelWithPolarizer("vertical", "horizontal").scene;
    expect(transmitted(sampler.sumElectric).y).toBeLessThan(0.1);
    expect(transmitted(sampler.sumElectric).z).toBeCloseTo(5, 1);
  });

  it("treats two identically polarized waves the same", () => {
    for (const polarization of ["vertical", "horizontal", "leftCircular"] as const) {
      const { sampler } = modelWithPolarizer(polarization, polarization).scene;
      expect(sampler.wave1Electric).toEqual(sampler.wave2Electric);
    }
  });

  it("absorbs only the vertical part of a circular wave", () => {
    const { sampler } = modelWithPolarizer("leftCircular", "vertical").scene;
    expect(transmitted(sampler.wave1Electric).y).toBeLessThan(0.1);
    expect(transmitted(sampler.wave1Electric).z).toBeCloseTo(5, 1);
    expect(transmitted(sampler.wave2Electric).y).toBeLessThan(0.1);
  });

  it("keeps one wavelength for both waves, and reset() restores the starting filter", () => {
    const { scene } = modelWithPolarizer("vertical", "horizontal");
    scene.wave1.wavelengthNumberProperty.value = 7;
    expect(scene.wave2.wavelengthNumberProperty.value).toBe(7);
    scene.material.kappa1Property.value = 0;
    scene.reset();
    expect(scene.material.enabledProperty.value).toBe(false);
    expect(scene.material.kappa1Property.value).toBe(0.5);
  });
});
