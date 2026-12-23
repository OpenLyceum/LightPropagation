/**
 * WaveSceneCamera.test.ts
 *
 * Verifies the orbit camera: the near side of the scene follows a drag, zoom
 * steps move and clamp the range, and reset() restores the starting view.
 */

import { Vector3 } from "scenerystack/dot";
import { describe, expect, it } from "vitest";
import { WaveSceneCamera } from "../src/common/view/WaveSceneCamera.js";
import { CAMERA_RANGE } from "../src/LightPropagationConstants.js";

/** Screen direction (x right, y up) of a world point as seen by the camera, before perspective scaling. */
function project(camera: WaveSceneCamera, point: Vector3): { x: number; y: number } {
  const position = { x: 0, y: 0, z: 0 };
  camera.getPosition(position);
  const forward = new Vector3(-position.x, -position.y, -position.z).normalized();
  const right = forward.cross(new Vector3(0, 1, 0)).normalized();
  const up = right.cross(forward);
  return { x: point.dot(right), y: point.dot(up) };
}

describe("WaveSceneCamera", () => {
  it("moves a point on the near side with the pointer", () => {
    for (const preset of ["nice", "side", "front", "back"] as const) {
      const camera = new WaveSceneCamera(preset);
      const position = { x: 0, y: 0, z: 0 };
      camera.getPosition(position);
      const near = new Vector3(position.x, position.y, position.z).normalized();

      camera.orbitByDrag(50, 0);
      expect(project(camera, near).x, preset).toBeGreaterThan(0);

      camera.setPreset(preset);
      camera.orbitByDrag(0, 50); // screen y points down
      expect(project(camera, near).y, preset).toBeLessThan(0);
    }
  });

  it("zoomIn and zoomOut are inverse steps, clamped to the range", () => {
    const camera = new WaveSceneCamera();
    const start = camera.rangeProperty.value;
    camera.zoomIn();
    expect(camera.rangeProperty.value).toBeLessThan(start);
    camera.zoomOut();
    expect(camera.rangeProperty.value).toBeCloseTo(start, 10);
    for (let i = 0; i < 100; i++) {
      camera.zoomOut();
    }
    expect(camera.rangeProperty.value).toBe(CAMERA_RANGE.max);
    for (let i = 0; i < 100; i++) {
      camera.zoomIn();
    }
    expect(camera.rangeProperty.value).toBe(CAMERA_RANGE.min);
    camera.reset();
    expect(camera.rangeProperty.value).toBe(start);
  });
});
