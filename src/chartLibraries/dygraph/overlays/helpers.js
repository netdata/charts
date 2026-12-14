import {
  getArea as getNeutralArea,
  getEdgeArea as getNeutralEdgeArea,
} from "@/chartLibraries/helpers/overlayArea"

const toNeutral = dygraph => ({
  getXAxisRange: () => dygraph.xAxisRange(),
  getXCoord: tsMs => dygraph.toDomXCoord(tsMs),
})

export const getArea = (dygraph, range) => getNeutralArea(toNeutral(dygraph), range)

export const getEdgeArea = (dygraph, range) => getNeutralEdgeArea(toNeutral(dygraph), range)

export const trigger = (chartUI, id, area) =>
  requestAnimationFrame(() => chartUI.trigger(`overlayedAreaChanged:${id}`, area))
