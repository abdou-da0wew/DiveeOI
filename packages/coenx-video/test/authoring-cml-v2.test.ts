import { describe, expect, it } from "bun:test"
import { createCompositionV2, createPrefabV2, groupV2, prefabInstanceV2 } from "../src/authoring/composition-v2"
import { compileCmlProjectV2 } from "../src/format/compiler-v2"
import type { VideoCompositionV2 } from "../src/model/types-v2"

describe("CML v2 and typed authoring parity", () => {
  it("compiles groups, prefab bindings, constraints and physics into the typed v2 schema", () => {
    const expected = createCompositionV2({
      id: "cml-parity",
      title: "CML parity",
      stage: { width: 640, height: 360, fps: 30, background: "#0b1020" },
      scenes: [
        {
          id: "main",
          durationFrames: 60,
          background: "#0b1020",
          interactions: [],
          nodes: [
            groupV2({
              id: "layout",
              transform: { x: 8, y: 4, scaleX: 1.2, scaleY: 1 },
              children: [
                {
                  kind: "rect",
                  id: "panel",
                  x: 0,
                  y: 0,
                  width: 200,
                  height: 100,
                  fill: "#18243a",
                  rotation: 0,
                  opacity: 1,
                  zIndex: 0,
                  fontFamily: "Geist",
                  fontSize: 32,
                  fontWeight: 500,
                  animations: [],
                  stroke: "none",
                  strokeWidth: 1,
                  radius: 0,
                },
              ],
            }),
            prefabInstanceV2({
              id: "card-one",
              prefabId: "card",
              parameters: { label: "Ready" },
            }),
          ],
          constraints: [
            {
              id: "pin-card",
              kind: "pin",
              node: { sceneId: "main", path: ["card-one", "content", "title"] },
              anchor: [5, 6],
            },
          ],
          physics: {
            stageUnitsPerMeter: 100,
            fixedTimeStepSeconds: 1 / 60,
            bodies: [],
            joints: [],
          },
        },
      ],
      prefabs: [
        createPrefabV2({
          id: "card",
          nodes: [
            groupV2({
              id: "content",
              transform: { x: 4, y: 3 },
              children: [
                {
                  kind: "text",
                  id: "title",
                  x: 1,
                  y: 2,
                  width: 100,
                  height: 20,
                  text: "Default",
                  fontSize: 14,
                  rotation: 0,
                  opacity: 1,
                  zIndex: 0,
                  fontFamily: "Geist",
                  fontWeight: 500,
                  animations: [],
                  align: "center",
                  color: "#ffffff",
                  lineHeight: 0,
                },
              ],
            }),
          ],
          parameters: [{ id: "label", type: "string", defaultValue: "Default" }],
          bindings: [{ parameterId: "label", targetPath: ["content", "title"], property: "text" }],
        }),
      ],
      audio: [],
      initialState: {},
      assets: {},
      provenance: { mode: "general" },
    })

    const actual = compileCmlProjectV2({
      markup: `<coenx version="2" id="cml-parity" title="CML parity" width="640" height="360" fps="30" background="#0b1020">
  <prefab id="card">
    <parameter id="label" type="string" default="Default" />
    <bind parameter="label" target="content/title" property="text" />
    <group id="content" x="4" y="3">
      <text id="title" x="1" y="2" width="100" height="20" font-size="14">Default</text>
    </group>
  </prefab>
  <scene id="main" frames="60">
    <group id="layout" x="8" y="4" scaleX="1.2" scaleY="1">
      <rect id="panel" x="0" y="0" width="200" height="100" fill="#18243a" />
    </group>
    <instance id="card-one" prefab="card" parameters='{"label":"Ready"}' />
    <constraints json='[{"id":"pin-card","kind":"pin","node":{"sceneId":"main","path":["card-one","content","title"]},"anchor":[5,6]}]' />
    <physics2d json='{"stageUnitsPerMeter":100,"fixedTimeStepSeconds":0.016666666666666666,"bodies":[],"joints":[]}' />
  </scene>
</coenx>`,
    })

    expect(actual).toEqual(expected)
    expect(actual.version).toBe(2)
    expect(actual.scenes[0]!.nodes[0]!.kind).toBe("group")
    expect(actual.scenes[0]!.nodes[1]!.kind).toBe("prefab-instance")
    expect((actual as VideoCompositionV2).prefabs[0]!.bindings[0]!.targetPath).toEqual(["content", "title"])
  })

  it("requires an explicit v2 version in CML", () => {
    expect(() =>
      compileCmlProjectV2({
        markup: '<coenx id="missing-version"><scene id="main" frames="1" /></coenx>',
      }),
    ).toThrow(/root version="2"/)
  })
})
