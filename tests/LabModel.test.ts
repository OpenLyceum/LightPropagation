/**
 * LabModel.test.ts
 *
 * Verifies the preset selector: choosing a preset applies its state, a manual
 * edit turns the selection custom, and reset() returns to the starting preset.
 */

import { describe, expect, it } from "vitest";
import { getLabPresetState } from "../src/common/model/LabPresets.js";
import { LabModel } from "../src/lab/model/LabModel.js";
import { LightPropagationPreferencesModel } from "../src/preferences/LightPropagationPreferencesModel.js";

describe("LabModel", () => {
  it("applies a preset before later listeners on the selector run", () => {
    const model = new LabModel(new LightPropagationPreferencesModel());
    let seen: unknown;
    model.presetProperty.lazyLink(() => {
      seen = model.scene.getState();
    });
    model.presetProperty.value = "standingWave";
    expect(seen).toEqual(getLabPresetState("standingWave"));
  });

  it("turns custom on a manual edit and returns to the starting preset on reset", () => {
    const model = new LabModel(new LightPropagationPreferencesModel(), {
      state: getLabPresetState("absorption"),
      selection: "absorption",
    });
    model.scene.material.kappa1Property.value = 0.5;
    expect(model.presetProperty.value).toBe("custom");
    model.reset();
    expect(model.presetProperty.value).toBe("absorption");
    expect(model.scene.getState()).toEqual(getLabPresetState("absorption"));
  });

  it("exposes the live absorption preference", () => {
    const preferences = new LightPropagationPreferencesModel();
    const model = new LabModel(preferences);
    preferences.wavelengthDependentAbsorptionProperty.value = true;
    expect(model.wavelengthDependentAbsorptionProperty.value).toBe(true);
  });
});
