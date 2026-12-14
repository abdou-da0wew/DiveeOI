import type { PhysicsSettings, VideoComposition } from "../../src/model/types"

export const PARITY_FRAME = 30
export const PARITY_FPS = 30
export const PARITY_WIDTH = 320
export const PARITY_HEIGHT = 180
export const PARITY_BALL_COLOR = "#ff00aa"

export const parityPhysicsSettings: PhysicsSettings = {
  gravity: [0, 240],
  bodies: [
    {
      nodeId: "ball",
      position: [80, 30],
      velocity: [15, 0],
      size: [24, 24],
      mass: 1,
      collider: "circle",
      restitution: 0.2,
    },
    {
      nodeId: "floor",
      position: [160, 145],
      velocity: [0, 0],
      size: [300, 20],
      mass: 0,
      isStatic: true,
      collider: "aabb",
    },
  ],
}

export function createPhysicsParityComposition(): VideoComposition {
  return {
    version: 1,
    id: "coenx-physics-renderer-parity",
    title: "Physics renderer parity fixture",
    stage: { width: PARITY_WIDTH, height: PARITY_HEIGHT, fps: PARITY_FPS },
    initialState: {},
    scenes: [
      {
        id: "physics-parity",
        durationFrames: PARITY_FRAME + 2,
        background: "#080808",
        physics: parityPhysicsSettings,
        nodes: [
          {
            id: "floor",
            kind: "rect",
            x: 160,
            y: 145,
            width: 300,
            height: 20,
            fill: "#444444",
          },
          {
            id: "ball",
            kind: "ellipse",
            x: 80,
            y: 30,
            width: 24,
            height: 24,
            fill: PARITY_BALL_COLOR,
          },
        ],
      },
    ],
  }
}
