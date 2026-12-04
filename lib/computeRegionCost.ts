export const DEFAULT_MIN_VIA_PAD_DIAMETER = 0.3
export const TRACE_VIA_MARGIN = 0.15
const traceWidth = 0.1
const IMPOSSIBLE_SINGLE_LAYER_INTERSECTION_COST = 10

export const isKnownSingleLayerMask = (regionAvailableZMask: number) =>
  regionAvailableZMask > 0 &&
  (regionAvailableZMask & (regionAvailableZMask - 1)) === 0

export const computeRegionCost = (
  regionWidth: number,
  regionHeight: number,
  numSameLayerIntersections: number,
  numCrossLayerIntersections: number,
  numEntryExitChanges: number,
  traceCount: number,
  regionAvailableZMask = 0,
  minViaPadDiameter = DEFAULT_MIN_VIA_PAD_DIAMETER,
  traceDensityCostFactor = 0,
  viaAreaFraction = 1,
  isConductiveTerminal = false,
) => {
  const area = regionWidth * regionHeight

  return computeRegionCostForArea(
    area,
    numSameLayerIntersections,
    numCrossLayerIntersections,
    numEntryExitChanges,
    traceCount,
    regionAvailableZMask,
    minViaPadDiameter,
    traceDensityCostFactor,
    viaAreaFraction,
    isConductiveTerminal,
  )
}

export const computeRegionCostForArea = (
  area: number,
  numSameLayerIntersections: number,
  numCrossLayerIntersections: number,
  numEntryExitChanges: number,
  traceCount: number,
  regionAvailableZMask = 0,
  minViaPadDiameter = DEFAULT_MIN_VIA_PAD_DIAMETER,
  traceDensityCostFactor = 0,
  viaAreaFraction = 1,
  isConductiveTerminal = false,
) => {
  // This is movement within already-conducting, exclusively owned terminal
  // copper, so it adds neither a via nor a new planar route.
  if (isConductiveTerminal) return 0
  const estViasRequired =
    numSameLayerIntersections * 2 +
    numCrossLayerIntersections * 1 +
    numEntryExitChanges * 1
  const viaSizeWithMargin = minViaPadDiameter + TRACE_VIA_MARGIN
  const viaSizeWithMarginSq = viaSizeWithMargin ** 2

  const traceCountMult = 1 + traceCount / 5
  const impossibleSingleLayerIntersectionCost = isKnownSingleLayerMask(
    regionAvailableZMask,
  )
    ? numSameLayerIntersections * IMPOSSIBLE_SINGLE_LAYER_INTERSECTION_COST
    : 0
  const layerCount = countAvailableLayers(regionAvailableZMask)
  const traceDensityCost =
    (traceDensityCostFactor *
      (traceCount / layerCount) ** 2 *
      traceWidth ** 2) /
    area

  return (
    (estViasRequired * viaSizeWithMarginSq * traceCountMult) /
      (area * viaAreaFraction) +
    impossibleSingleLayerIntersectionCost +
    traceDensityCost
  )
}

const countAvailableLayers = (regionAvailableZMask: number) => {
  if (regionAvailableZMask === 0) return 2

  let mask = regionAvailableZMask >>> 0
  let count = 0
  while (mask !== 0) {
    count += mask & 1
    mask >>>= 1
  }
  return count
}
