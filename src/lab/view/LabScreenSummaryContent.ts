/**
 * LabScreenSummaryContent.ts
 *
 * The accessible screen summary for the Lab screen. The current-details
 * paragraph is a live description of the scene configuration (each wave's
 * settings, the sum, and the material's constants) plus the play state. The
 * configuration part is also what LabScreenView announces after a preset.
 */
import { PatternStringProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { ScreenSummaryContent } from "scenerystack/sim";
import type { WaveSceneModel } from "../../common/model/WaveSceneModel.js";
import {
  booleanPhraseProperty,
  motionStatePhraseProperty,
  polarizationPhraseProperty,
  sumStateProperty,
} from "../../common/view/summaryPhrases.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { LabModel } from "../model/LabModel.js";

/** Live description of everything that determines the wave picture, except time. */
export function labConfigurationProperty(scene: WaveSceneModel): TReadOnlyProperty<string> {
  const a11y = StringManager.getInstance().getLabA11yStrings();
  const { wave1, wave2, material } = scene;

  const wave1OnProperty = new PatternStringProperty(a11y.wave1OnPatternStringProperty, {
    polarization: polarizationPhraseProperty(wave1.polarizationProperty),
    amplitude: wave1.amplitudeProperty,
    wavelength: wave1.wavelengthNumberProperty,
    direction: booleanPhraseProperty(
      wave1.reversedProperty,
      a11y.directionReversedStringProperty,
      a11y.directionForwardStringProperty,
    ),
  });
  const wave2OnProperty = new PatternStringProperty(a11y.wave2OnPatternStringProperty, {
    polarization: polarizationPhraseProperty(wave2.polarizationProperty),
    amplitude: wave2.amplitudeProperty,
    wavelength: wave2.wavelengthNumberProperty,
    phase: wave2.phaseDegreesProperty,
    direction: booleanPhraseProperty(
      wave2.reversedProperty,
      a11y.directionReversedStringProperty,
      a11y.directionForwardStringProperty,
    ),
  });
  const materialInsertedProperty = new PatternStringProperty(a11y.materialInsertedPatternStringProperty, {
    length: material.lengthNumberProperty,
    n1: material.n1Property,
    kappa1: material.kappa1Property,
    n2: material.n2Property,
    kappa2: material.kappa2Property,
  });

  return new PatternStringProperty(a11y.configurationPatternStringProperty, {
    wave1State: booleanPhraseProperty(wave1.enabledProperty, wave1OnProperty, a11y.waveOffStringProperty),
    wave2State: booleanPhraseProperty(wave2.enabledProperty, wave2OnProperty, a11y.waveOffStringProperty),
    sumState: sumStateProperty(scene.sumEnabledProperty),
    materialState: booleanPhraseProperty(
      material.enabledProperty,
      materialInsertedProperty,
      a11y.materialRemovedStringProperty,
    ),
  });
}

export class LabScreenSummaryContent extends ScreenSummaryContent {
  public constructor(model: LabModel, configurationProperty: TReadOnlyProperty<string>) {
    const a11y = StringManager.getInstance().getLabA11yStrings();

    const currentDetailsProperty = new PatternStringProperty(a11y.currentDetailsPatternStringProperty, {
      configuration: configurationProperty,
      motionState: motionStatePhraseProperty(model.scene.timer.isPlayingProperty),
    });

    super({
      playAreaContent: a11y.screenSummary.playAreaStringProperty,
      controlAreaContent: a11y.screenSummary.controlAreaStringProperty,
      currentDetailsContent: currentDetailsProperty,
      interactionHintContent: a11y.screenSummary.interactionHintStringProperty,
    });
  }
}
