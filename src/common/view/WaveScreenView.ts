/**
 * WaveScreenView.ts
 *
 * Shared ScreenView base for all four screens: owns the 3D WaveDisplayNode
 * and its orbit camera, the time control (bottom, under the 3D scene), the
 * Reset All button, the WebGL context-loss dialog, and the mobius layout /
 * render-on-step plumbing (patterned on MobiusScreenView, which scenerystack
 * does not barrel-export).
 *
 * Subclasses add their control panels (typically a VBox of
 * LightPropagationPanels along the right edge) and then call
 * setScreenPdomOrder() with their interactive nodes in traversal order; the
 * base appends the 3D viewport, time control and Reset All last.
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import type { Bounds2 } from "scenerystack/dot";
import { Vector2 } from "scenerystack/dot";
import { getGlobal, optionize } from "scenerystack/phet-core";
import { StringUtils } from "scenerystack/phetcommon";
import { Node, Text, VBox } from "scenerystack/scenery";
import { PhetFont, ResetAllButton } from "scenerystack/scenery-phet";
import type { ScreenViewOptions } from "scenerystack/sim";
import { Dialog, ScreenView } from "scenerystack/sim";
import { RectangularPushButton } from "scenerystack/sun";
import { Utterance } from "scenerystack/utterance-queue";
import { StringManager } from "../../i18n/StringManager.js";
import LightPropagationColors from "../../LightPropagationColors.js";
import { CAMERA_RANGE_DEFAULT, CAMERA_RANGE_TWO_COLUMN, SCREEN_VIEW_MARGIN } from "../../LightPropagationConstants.js";
import {
  FLAT_RECTANGULAR_BUTTON_OPTIONS,
  FLAT_RESET_ALL_BUTTON_OPTIONS,
  LIGHT_SURFACE_TEXT_FILL,
} from "../LightPropagationButtonOptions.js";
import type { EMWave } from "../model/EMWave.js";
import type { PolarizationType } from "../model/PolarizationType.js";
import type { WaveSceneModel } from "../model/WaveSceneModel.js";
import { CONTROL_FONT } from "./LightPropagationControlOptions.js";
import { WaveDisplayNode } from "./WaveDisplayNode.js";
import { WaveSceneCamera } from "./WaveSceneCamera.js";
import { WaveTimeControlNode } from "./WaveTimeControlNode.js";

/**
 * How much room a screen's control panels leave for the 3D scene.
 *
 * The three.js canvas spans the whole window and the Scenery panels are
 * painted on top of it, so the scene only "clears" the controls if it is
 * shifted left and zoomed out enough to fit in the strip beside them. Getting
 * this wrong hides the right end of the propagation axis — where the
 * transmitted wave and its E-vector arrow are, i.e. the part these screens
 * exist to show.
 */
type PanelLayout = "singleColumn" | "twoColumn";

/** Projection shift (layout pixels) and starting zoom for each panel layout. */
const SCENE_FRAMING: Record<PanelLayout, { viewOffset: Vector2; cameraRange: number }> = {
  singleColumn: { viewOffset: new Vector2(-130, 0), cameraRange: CAMERA_RANGE_DEFAULT },
  twoColumn: { viewOffset: new Vector2(-250, 0), cameraRange: CAMERA_RANGE_TWO_COLUMN },
};

/** What the base class needs from a screen model. */
export type WaveScreenModel = {
  scene: WaveSceneModel;
  reset(): void;
};

type WaveScreenViewSelfOptions = {
  waveViewAccessibleNameProperty: TReadOnlyProperty<string>;
  waveViewAccessibleHelpTextProperty: TReadOnlyProperty<string>;
  /** Frames the 3D scene for the screen's panel stack (default: "singleColumn"). */
  panelLayout?: PanelLayout;
};

export type WaveScreenViewOptions = WaveScreenViewSelfOptions & ScreenViewOptions;

export class WaveScreenView extends ScreenView {
  protected readonly camera: WaveSceneCamera;
  protected readonly waveDisplay: WaveDisplayNode;
  protected readonly timeControlNode: WaveTimeControlNode;
  protected readonly resetAllButton: ResetAllButton;

  private contextLossDialog: Dialog | null = null;

  public constructor(model: WaveScreenModel, providedOptions: WaveScreenViewOptions) {
    const options = optionize<WaveScreenViewOptions, WaveScreenViewSelfOptions, ScreenViewOptions>()(
      {
        // Fitting is pointless here: most rendering happens in the three.js stage.
        preventFit: true,
        panelLayout: "singleColumn",
      },
      providedOptions,
    );

    super(options);

    const { waveViewAccessibleNameProperty, waveViewAccessibleHelpTextProperty, panelLayout } = options;

    const controls = StringManager.getInstance().getControlsStrings();
    const framing = SCENE_FRAMING[panelLayout];
    const sceneOffset = framing.viewOffset;

    this.camera = new WaveSceneCamera("nice", framing.cameraRange);
    this.waveDisplay = new WaveDisplayNode(model.scene, this.camera, this.layoutBounds, {
      viewOffset: sceneOffset,
      accessibleName: waveViewAccessibleNameProperty,
      accessibleHelpText: waveViewAccessibleHelpTextProperty,
      webglWarningStringProperty: controls.webglWarningStringProperty,
    });
    this.addChild(this.waveDisplay);

    this.waveDisplay.contextLostEmitter.addListener(() => this.showContextLossDialog());
    this.waveDisplay.contextRestoredEmitter.addListener(() => this.contextLossDialog?.hide());

    this.timeControlNode = new WaveTimeControlNode(model.scene, {
      centerX: this.layoutBounds.centerX + sceneOffset.x,
      bottom: this.layoutBounds.maxY - SCREEN_VIEW_MARGIN,
    });
    this.addChild(this.timeControlNode);

    this.resetAllButton = new ResetAllButton({
      ...FLAT_RESET_ALL_BUTTON_OPTIONS,
      listener: () => {
        model.reset();
        this.resetView();
      },
      right: this.layoutBounds.maxX - SCREEN_VIEW_MARGIN,
      bottom: this.layoutBounds.maxY - SCREEN_VIEW_MARGIN,
    });
    this.addChild(this.resetAllButton);

    const commonA11y = StringManager.getInstance().getCommonA11yStrings();
    const polarizationDescriptionMap: Record<PolarizationType, TReadOnlyProperty<string>> = {
      vertical: commonA11y.polarizationDescription.verticalStringProperty,
      horizontal: commonA11y.polarizationDescription.horizontalStringProperty,
      leftCircular: commonA11y.polarizationDescription.leftCircularStringProperty,
      rightCircular: commonA11y.polarizationDescription.rightCircularStringProperty,
    };
    // Announces a user's change to a visible wave, naming the wave. Bulk state
    // changes (Lab presets) are described once by the screen that applies them.
    const announcePolarization = (wave: EMWave, patternProperty: TReadOnlyProperty<string>): void => {
      const utterance = new Utterance();
      wave.polarizationProperty.lazyLink((polarization) => {
        if (model.scene.isApplyingState || !wave.enabledProperty.value) {
          return;
        }
        utterance.alert = StringUtils.fillIn(patternProperty.value, {
          polarization: polarizationDescriptionMap[polarization].value,
        });
        this.addAccessibleContextResponse(utterance);
      });
    };
    announcePolarization(model.scene.wave1, commonA11y.responses.wave1PolarizationPatternStringProperty);
    announcePolarization(model.scene.wave2, commonA11y.responses.wave2PolarizationPatternStringProperty);

    const sumUtterance = new Utterance();
    model.scene.sumEnabledProperty.lazyLink((enabled) => {
      if (model.scene.isApplyingState) {
        return;
      }
      sumUtterance.alert = enabled
        ? commonA11y.responses.sumShownStringProperty
        : commonA11y.responses.sumHiddenStringProperty;
      this.addAccessibleContextResponse(sumUtterance);
    });
  }

  /**
   * Registers the parallel-DOM traversal order: the subclass's controls
   * first, then the 3D viewport, time control, and Reset All.
   */
  protected setScreenPdomOrder(controlNodes: Node[]): void {
    this.addChild(
      new Node({
        pdomOrder: [...controlNodes, this.waveDisplay, this.timeControlNode, this.resetAllButton],
      }),
    );
  }

  /** Resets view-side state (the camera); model state is reset by the model. */
  protected resetView(): void {
    this.camera.reset();
  }

  private showContextLossDialog(): void {
    if (!this.contextLossDialog) {
      const controls = StringManager.getInstance().getControlsStrings();
      const content = new VBox({
        spacing: 15,
        children: [
          new Text(controls.contextLossWarningStringProperty, {
            font: new PhetFont(14),
            fill: LightPropagationColors.textColorProperty,
            maxWidth: 500,
          }),
          new RectangularPushButton({
            ...FLAT_RECTANGULAR_BUTTON_OPTIONS,
            baseColor: LightPropagationColors.controlSurfaceColorProperty,
            content: new Text(controls.reloadStringProperty, {
              font: CONTROL_FONT,
              fill: LIGHT_SURFACE_TEXT_FILL,
            }),
            listener: () => window.location.reload(),
            accessibleName: controls.reloadStringProperty,
          }),
        ],
      });
      this.contextLossDialog = new Dialog(content, {
        fill: LightPropagationColors.panelBackgroundColorProperty,
      });
    }
    this.contextLossDialog.show();
  }

  /**
   * mobius pattern: size the three.js stage to the full window (the canvas
   * spans the whole viewport, not just the ScreenView).
   */
  public override layout(viewBounds: Bounds2): void {
    super.layout(viewBounds);
    if (!this.waveDisplay.supportsWebGL) {
      return;
    }
    const sim = getGlobal("phet.joist.sim") as
      | { dimensionProperty?: { value: { width: number; height: number } } }
      | undefined;
    const width = sim?.dimensionProperty?.value.width || document.documentElement.clientWidth;
    const height = sim?.dimensionProperty?.value.height || document.documentElement.clientHeight;
    this.waveDisplay.layoutStage(width, height);
    // An initial render is required for layout-dependent code.
    this.waveDisplay.render();
  }

  /** Renders the 3D scene each frame (the model has already stepped). */
  public override step(_dt: number): void {
    this.waveDisplay.render();
  }
}
