/**
 * LabScreenView.ts
 *
 * The Lab screen: full EMANIM parity. A "Show me" preset menu over 20
 * phenomena, complete per-wave controls (enable, polarization, amplitude,
 * independent wavelength, phase, reverse direction), the full material
 * (n and κ per wave plus "same as wave 1"), and every display toggle
 * including the magnetic field. Builds on WaveScreenView, which owns the 3D
 * viewport, time control, Reset All and layout plumbing.
 */

import { BooleanProperty, stepTimer, type TimerListener } from "scenerystack/axon";
import { localeProperty } from "scenerystack/joist";
import { combineOptions, type EmptySelfOptions, optionize } from "scenerystack/phet-core";
import { StringUtils } from "scenerystack/phetcommon";
import { HBox, Text, VBox } from "scenerystack/scenery";
import type { ScreenViewOptions } from "scenerystack/sim";
import { RectangularPushButton } from "scenerystack/sun";
import { Utterance } from "scenerystack/utterance-queue";
import {
  FLAT_RECTANGULAR_BUTTON_OPTIONS,
  LIGHT_SURFACE_TEXT_FILL,
} from "../../common/LightPropagationButtonOptions.js";
import { LightPropagationPanel } from "../../common/LightPropagationPanel.js";
import { permalinkQueryString } from "../../common/model/labQueryParameterMapping.js";
import {
  CONTROL_FONT,
  CONTROL_TEXT_OPTIONS,
  CONTROL_TITLE_OPTIONS,
} from "../../common/view/LightPropagationControlOptions.js";
import { MaterialControlNode } from "../../common/view/MaterialControlNode.js";
import { booleanPhraseProperty } from "../../common/view/summaryPhrases.js";
import { ThemedCheckbox } from "../../common/view/ThemedCheckbox.js";
import { ViewControlNode } from "../../common/view/ViewControlNode.js";
import { WaveControlNode } from "../../common/view/WaveControlNode.js";
import { WaveScreenView, type WaveScreenViewOptions } from "../../common/view/WaveScreenView.js";
import { StringManager } from "../../i18n/StringManager.js";
import LightPropagationColors from "../../LightPropagationColors.js";
import { SCREEN_VIEW_MARGIN } from "../../LightPropagationConstants.js";
import { getPermalinkPassthrough } from "../../preferences/lightPropagationQueryParameters.js";
import type { LabModel } from "../model/LabModel.js";
import { LabPresetComboBox } from "./LabPresetComboBox.js";
import { LabScreenSummaryContent, labConfigurationProperty } from "./LabScreenSummaryContent.js";

export class LabScreenView extends WaveScreenView {
  public constructor(model: LabModel, providedOptions?: ScreenViewOptions) {
    const strings = StringManager.getInstance();
    const a11y = strings.getLabA11yStrings();
    const controls = strings.getControlsStrings();
    const presets = strings.getPresetsStrings();

    const configurationProperty = labConfigurationProperty(model.scene);

    const options = combineOptions<WaveScreenViewOptions>(
      {
        waveViewAccessibleNameProperty: a11y.waveView.accessibleNameStringProperty,
        waveViewAccessibleHelpTextProperty: a11y.waveView.accessibleHelpTextStringProperty,
        // Two columns of panels: the scene is framed to fit beside them.
        panelLayout: "twoColumn",
      },
      optionize<ScreenViewOptions, EmptySelfOptions, ScreenViewOptions>()(
        {
          screenSummaryContent: new LabScreenSummaryContent(model, configurationProperty),
        },
        providedOptions,
      ),
    );

    super(model, options);

    const scene = model.scene;

    // One description of the result, in place of a message per changed setting.
    // The model's own listener ran first, so the preset is already applied.
    const presetUtterance = new Utterance();
    model.presetProperty.lazyLink((preset) => {
      if (preset !== "custom") {
        presetUtterance.alert = StringUtils.fillIn(a11y.responses.presetAppliedPatternStringProperty.value, {
          configuration: configurationProperty.value,
        });
        this.addAccessibleContextResponse(presetUtterance);
      }
    });

    const presetComboBox = new LabPresetComboBox(model, this);
    const presetControl = new VBox({
      children: [new Text(presets.titleStringProperty, CONTROL_TITLE_OPTIONS), presetComboBox],
      spacing: 6,
      align: "left",
    });

    const wave1Control = new WaveControlNode(scene.wave1, {
      titleStringProperty: controls.wave1StringProperty,
      titleColorProperty: LightPropagationColors.wave1ColorProperty,
      showEnabledCheckbox: true,
      showReverse: true,
    });

    const wave2Control = new WaveControlNode(scene.wave2, {
      titleStringProperty: controls.wave2StringProperty,
      titleColorProperty: LightPropagationColors.wave2ColorProperty,
      showEnabledCheckbox: true,
      showPhase: true,
    });

    const sumCheckbox = new ThemedCheckbox(
      scene.sumEnabledProperty,
      new Text(controls.sumStringProperty, CONTROL_TEXT_OPTIONS),
      // The sum is only meaningful while both waves are on (the EMANIM rule).
      { enabledProperty: scene.sumAllowedProperty, accessibleName: controls.sumStringProperty },
    );

    const materialControl = new MaterialControlNode(scene.material, {
      showSameAsWave1: true,
    });

    const viewControl = new ViewControlNode(scene, this.camera, {
      showSumCurveCheckbox: true,
    });

    // "Copy link": puts a permalink for the current configuration on the
    // clipboard; the label flips to a brief confirmation on success only.
    const linkCopiedProperty = new BooleanProperty(false);
    // Each copy restarts the two-second confirmation: without cancelling the
    // pending timeout, a second click would have its label cleared early by
    // the first click's timer.
    let pendingConfirmationReset: TimerListener | null = null;
    const showLinkCopied = (): void => {
      linkCopiedProperty.value = true;
      if (pendingConfirmationReset) {
        stepTimer.clearTimeout(pendingConfirmationReset);
      }
      pendingConfirmationReset = stepTimer.setTimeout(() => {
        pendingConfirmationReset = null;
        linkCopiedProperty.value = false;
      }, 2000);
    };
    // Selection + execCommand fallback for insecure contexts and browsers
    // where the async Clipboard API is unavailable or permission is denied.
    const fallbackCopy = (text: string): boolean => {
      const textArea = document.createElement("textarea");
      textArea.value = text;
      textArea.style.position = "fixed";
      textArea.style.opacity = "0";
      document.body.appendChild(textArea);
      textArea.select();
      let copied = false;
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
      document.body.removeChild(textArea);
      return copied;
    };
    const copyLinkButton = new RectangularPushButton({
      ...FLAT_RECTANGULAR_BUTTON_OPTIONS,
      content: new Text(
        booleanPhraseProperty(linkCopiedProperty, controls.linkCopiedStringProperty, controls.copyLinkStringProperty),
        { font: CONTROL_FONT, fill: LIGHT_SURFACE_TEXT_FILL, maxWidth: 140 },
      ),
      baseColor: LightPropagationColors.controlSurfaceColorProperty,
      listener: () => {
        // Everything is read at click time (language and absorption law from
        // their live Properties, Lab state from the scene), so the link
        // reproduces the current session rather than the startup one.
        const passthrough = getPermalinkPassthrough(
          localeProperty.value,
          model.wavelengthDependentAbsorptionProperty.value,
        );
        const query = permalinkQueryString(passthrough, scene.getState());
        const url = `${window.location.origin}${window.location.pathname}${query ? `?${query}` : ""}`;
        if (navigator.clipboard) {
          navigator.clipboard.writeText(url).then(showLinkCopied, () => {
            if (fallbackCopy(url)) {
              showLinkCopied();
            }
          });
        } else if (fallbackCopy(url)) {
          showLinkCopied();
        }
      },
      accessibleName: controls.copyLinkStringProperty,
    });

    const waveColumn = new VBox({
      children: [
        new LightPropagationPanel(presetControl),
        new LightPropagationPanel(wave1Control),
        new LightPropagationPanel(wave2Control),
      ],
      spacing: 8,
      align: "left",
    });
    const settingsColumn = new VBox({
      children: [
        new LightPropagationPanel(sumCheckbox),
        new LightPropagationPanel(materialControl),
        new LightPropagationPanel(viewControl),
        copyLinkButton,
      ],
      spacing: 8,
      align: "left",
    });

    const panelColumns = new HBox({
      children: [waveColumn, settingsColumn],
      spacing: 10,
      align: "top",
      // Scales the whole control surface down if a locale's strings make it
      // taller than the screen.
      maxHeight: this.layoutBounds.height - 2 * SCREEN_VIEW_MARGIN,
      right: this.layoutBounds.maxX - SCREEN_VIEW_MARGIN,
      top: this.layoutBounds.minY + SCREEN_VIEW_MARGIN,
    });
    this.addChild(panelColumns);

    this.setScreenPdomOrder([
      presetComboBox,
      ...wave1Control.interactiveNodes,
      ...wave2Control.interactiveNodes,
      sumCheckbox,
      ...materialControl.interactiveNodes,
      ...viewControl.interactiveNodes,
      copyLinkButton,
    ]);
  }
}
