import { expect, test } from "bun:test"
import { loadSerializedHyperGraph } from "lib/compat/loadSerializedHyperGraph"
import {
  computeRegionCost,
  isKnownSingleLayerMask,
} from "lib/computeRegionCost"
import { TinyHyperGraphSolver } from "lib/index"
import { getAvailableZFromMask } from "lib/layerLabels"

test("handles bit 31 (z=31) unsigned single-layer availableZ masks across loading, labels, and crossing rejection", () => {
  expect(isKnownSingleLayerMask(1 << 31)).toBe(true)
  expect(isKnownSingleLayerMask((1 << 31) | 1)).toBe(false)
  expect(getAvailableZFromMask(1 << 31)).toEqual([31])
  expect(computeRegionCost(3, 3, 1, 0, 0, 2, 1 << 31)).toBeGreaterThan(10)

  const { topology } = loadSerializedHyperGraph({
    regions: [
      {
        regionId: "r0",
        pointIds: ["p0", "p1", "p2", "p3"],
        d: {
          center: { x: 0, y: 0 },
          width: 3,
          height: 3,
          availableZ: [31],
        },
      },
      {
        regionId: "r1",
        pointIds: ["p0", "p1", "p2", "p3"],
        d: { center: { x: 4, y: 0 }, width: 1, height: 1 },
      },
    ],
    ports: [
      {
        portId: "p0",
        region1Id: "r0",
        region2Id: "r1",
        d: { x: 1, y: 0, z: 31 },
      },
      {
        portId: "p1",
        region1Id: "r0",
        region2Id: "r1",
        d: { x: 0, y: 1, z: 31 },
      },
      {
        portId: "p2",
        region1Id: "r0",
        region2Id: "r1",
        d: { x: -1, y: 0, z: 31 },
      },
      {
        portId: "p3",
        region1Id: "r0",
        region2Id: "r1",
        d: { x: 0, y: -1, z: 31 },
      },
    ],
    connections: [],
  })

  expect(topology.regionAvailableZMask?.[0]).toBe(1 << 31)
  expect(topology.regionMetadata?.[0]?.layer).toBe("z31")

  const solver = new TinyHyperGraphSolver(topology, {
    routeCount: 2,
    portSectionMask: new Int8Array(4).fill(1),
    routeStartPort: new Int32Array([0, 1]),
    routeEndPort: new Int32Array([2, 3]),
    routeNet: new Int32Array([0, 1]),
    regionNetId: new Int32Array(2).fill(-1),
  })
  solver.state.currentRouteNetId = 0
  solver.appendSegmentToRegionCache(0, 0, 2)
  solver.state.currentRouteNetId = 1

  expect(
    solver.computeG({ nextRegionId: 0, portId: 1, f: 0, g: 0, h: 0 }, 3),
  ).toBe(Number.POSITIVE_INFINITY)
})
