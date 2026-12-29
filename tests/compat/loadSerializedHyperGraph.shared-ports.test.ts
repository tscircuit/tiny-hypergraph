import { expect, test } from "bun:test"
import { loadSerializedHyperGraph } from "lib/compat/loadSerializedHyperGraph"
import { sameNetSharedBottleneckFixture } from "tests/fixtures/same-net-shared-bottleneck.fixture"

test("direct neighbors in either direction need no route even with repeated ports", () => {
  const fixture = sameNetSharedBottleneckFixture
  const port = fixture.ports[0]!
  const direct = {
    connectionId: "direct",
    startRegionId: port.region1Id,
    endRegionId: port.region2Id,
    mutuallyConnectedNetworkId: "net-0",
  }
  const { problem } = loadSerializedHyperGraph({
    ...fixture,
    ports: [...fixture.ports, { ...port, portId: "parallel" }],
    connections: [
      ...fixture.connections!,
      direct,
      {
        ...direct,
        connectionId: "reverse",
        startRegionId: port.region2Id,
        endRegionId: port.region1Id,
      },
    ],
  })
  expect(problem.routeCount).toBe(2)
  expect(problem.routeMetadata).toEqual(fixture.connections)
})
