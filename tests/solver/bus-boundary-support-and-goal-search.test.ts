import { expect, test } from "bun:test"
import { BusBoundaryPlanner } from "lib/bus-solver/BusBoundaryPlanner"
import {
  computeCenterGoalHopDistance,
  computeRegionDistanceToGoal,
} from "lib/bus-solver/busGoalSearch"
import type { TinyHyperGraphProblem, TinyHyperGraphTopology } from "lib/core"

test("BusBoundaryPlanner.getBoundarySupportPenalty accounts for reversed port orientation", () => {
  const topology = {
    portCount: 4,
    regionCount: 2,
    portZ: new Int32Array([0, 0, 0, 0]),
    portX: new Float64Array([0, 0, 0, 0]),
    portY: new Float64Array([0, 1, 2, 3]),
    incidentPortRegion: [
      [0, 1],
      [0, 1],
      [0, 1],
      [0, 1],
    ],
    regionCenterX: new Float64Array([-1, 1]),
    regionCenterY: new Float64Array([1.5, 1.5]),
  } as unknown as TinyHyperGraphTopology

  const problem = {
    routeCount: 4,
    routeStartPort: new Int32Array([0, 1, 2, 3]),
  } as unknown as TinyHyperGraphProblem

  const planner = new BusBoundaryPlanner({
    topology,
    problem,
    busTraceOrder: {
      traces: [{ routeId: 0 }, { routeId: 1 }, { routeId: 2 }, { routeId: 3 }],
      normalX: 0,
      normalY: 1,
    } as any,
    centerTraceIndex: 2,
    CENTER_PORT_OPTIONS_PER_EDGE: 4,
    isUsableCenterlineBoundaryPort: () => true,
  })

  const boundaryStep = {
    fromRegionId: 0,
    toRegionId: 1,
    centerPortId: 1,
    normalX: 0,
    normalY: 1,
  }

  expect(planner.assignBoundaryPortsForStep(boundaryStep)).toEqual([3, 2, 1, 0])
  expect(planner.getBoundarySupportPenalty(boundaryStep)).toBe(0)
})

test("busGoalSearch guards out-of-range goal region IDs without corrupting distances", () => {
  const neighbors = [[1], [0], [], [0]]
  const hopsOutOfBounds = computeCenterGoalHopDistance(3, 3, neighbors)
  expect(Array.from(hopsOutOfBounds)).toEqual([-1, -1, -1])

  const topology = {
    regionCount: 3,
    regionCenterX: new Float64Array([0, 1, 2]),
    regionCenterY: new Float64Array([0, 0, 0]),
  } as unknown as TinyHyperGraphTopology

  const distNegative = computeRegionDistanceToGoal(topology, -1, neighbors)
  expect(Array.from(distNegative)).toEqual([
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  ])

  const distOutOfBounds = computeRegionDistanceToGoal(topology, 3, neighbors)
  expect(Array.from(distOutOfBounds)).toEqual([
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  ])
})
