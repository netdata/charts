import getOffsets from "@/helpers/eventOffset"
import { getHoverArgs, getHoverBand } from "@/helpers/hoverRows"
import { areAnnotationsDisabled } from "@/chartLibraries/helpers/annotations"
import { isHeatmap } from "@/helpers/heatmap"
import { hasAnomalyAt, hasAnnotationAt } from "@/chartLibraries/helpers/rowMarks"
import { findDivergingStackedPoint } from "./divergingStack"

const shouldFindMaxValue = {
  stacked: true,
  stackedBar: true,
}

export default chartUI => {
  const getClosestHeatmapDimension = offsetY => {
    const ids = chartUI.chart.getVisibleHeatmapIds?.()
    if (!ids?.length) return

    const dygraph = chartUI.getDygraph()
    let closestId
    let closestDistance = Infinity

    ids.forEach((id, index) => {
      const y = dygraph.toDomYCoord(index)
      if (!Number.isFinite(y)) return

      const distance = Math.abs(y - offsetY)
      if (distance < closestDistance) {
        closestId = id
        closestDistance = distance
      }
    })

    return closestId
  }

  const findClosest = (event, points) => {
    if (!Array.isArray(points)) return {}

    const _dygraph = chartUI.getDygraph()

    const { offsetX, offsetY } = getOffsets(event)

    const heatmap = isHeatmap(chartUI.chart)
    const row = points[0]?.idx

    if (offsetY > _dygraph.getArea().h - 10 && (!heatmap || hasAnnotationAt(chartUI.chart, row)))
      return { seriesName: "ANNOTATIONS" }
    if (offsetY < 15 && (!heatmap || hasAnomalyAt(chartUI.chart, row)))
      return { seriesName: "ANOMALY_RATE" }

    if (heatmap) {
      const dimensionId = getClosestHeatmapDimension(offsetY)
      return dimensionId ? { dimensionId } : {}
    }

    if (shouldFindMaxValue[chartUI.chart.getAttribute("chartType")]) {
      const closestPoint = findDivergingStackedPoint(points, offsetY, value =>
        _dygraph.toDomYCoord(value)
      )

      return closestPoint.seriesName ? closestPoint : _dygraph.findClosestPoint(offsetX, offsetY)
    }

    return _dygraph.findClosestPoint(offsetX, offsetY)
  }

  let lastX
  let lastY
  let lastPoints
  let lastTimestamp

  const getDimension = (event, points) => {
    const { seriesName, dimensionId } = findClosest(event, points)

    if (dimensionId) return dimensionId

    if (!seriesName) return

    const seriesProps = chartUI.getDygraph().getPropertiesForSeries(seriesName)

    if (!seriesProps) return

    const dimensionIds = chartUI.chart.getPayloadDimensionIds()

    if (!dimensionIds?.length) return
    return (
      dimensionIds[seriesProps.column - 1] ?? getHoverBand(seriesProps.name) ?? seriesProps.name
    )
  }

  const emitHover = (event, x, points) => {
    const target = getDimension(event, points)
    if (!target) return

    const args = getHoverArgs(x, target)
    chartUI.sdk.trigger("highlightHover", chartUI.chart, ...args)
    chartUI.chart.trigger("highlightHover", ...args)
  }

  const highlight = (event, x, points) => {
    if (lastTimestamp === x) return

    lastPoints = points
    lastTimestamp = x

    const offsets = getOffsets(event)
    lastX = offsets.offsetX
    lastY = offsets.offsetY

    emitHover(event, x, points)
  }

  const isNearAnnotation = event => {
    const overlays = chartUI.chart.getAttribute("overlays")
    const dygraph = chartUI.getDygraph()
    const { offsetX } = getOffsets(event)

    for (const overlay of Object.values(overlays)) {
      if (overlay.type === "annotation") {
        const annotationX = dygraph.toDomXCoord(overlay.timestamp * 1000)
        if (Math.abs(offsetX - annotationX) < 10) {
          return true
        }
      }
    }
    return false
  }

  const annotate = (event, x) => {
    if (isNearAnnotation(event)) return

    const existingDraft = chartUI.chart.getAttribute("draftAnnotation")

    if (existingDraft && existingDraft.status === "editing") return

    chartUI.chart.updateAttribute("draftAnnotation", {
      timestamp: x / 1000,
      createdAt: new Date(),
      status: "draft",
    })

    chartUI.sdk.trigger("annotationCreate", chartUI.chart, x / 1000)
    chartUI.chart.trigger("annotationCreate", x / 1000)
  }

  const clickCell = (event, x, points) => {
    const dimensionId = getDimension(event, points)
    if (dimensionId?.band || chartUI.chart.getHeatmapYIndex(dimensionId) === -1) return

    chartUI.sdk.trigger("heatmapCellClick", chartUI.chart, x, dimensionId)
    chartUI.chart.trigger("heatmapCellClick", x, dimensionId)
  }

  const click = (event, x, points) => {
    if (isHeatmap(chartUI.chart) && chartUI.chart.getAttribute("heatmapCellClick"))
      return clickCell(event, x, points)
    if (areAnnotationsDisabled(chartUI.chart)) return

    if (chartUI.chart.getAttribute("designFlavour") === "modern")
      chartUI.chart.updateAttribute("clickX", [x, null])

    if (lastTimestamp === x) return

    lastPoints = points
    lastTimestamp = x

    const offsets = getOffsets(event)
    lastX = offsets.offsetX
    lastY = offsets.offsetY

    const target = getDimension(event, points)
    const dimensionId = target?.band ?? target

    annotate(event, x)

    chartUI.sdk.trigger("highlightClick", chartUI.chart, x, dimensionId)
    chartUI.chart.trigger("highlightClick", x, dimensionId)
  }

  const mousemove = event => {
    const { offsetX, offsetY } = getOffsets(event)
    if (Math.abs(offsetX - lastX) < 5 && Math.abs(offsetY - lastY) < 5) return

    lastX = offsetX
    lastY = offsetY

    emitHover(event, lastTimestamp, lastPoints)
  }

  const mouseout = () => {
    chartUI.sdk.trigger("highlightBlur", chartUI.chart)
    chartUI.chart.trigger("highlightBlur")
  }

  const destroy = () => {
    lastY = null
    lastPoints = null
    lastTimestamp = null

    chartUI.off("highlightCallback", highlight)
    chartUI.off("mousemove", mousemove)
    chartUI.off("mouseout", mouseout)
    chartUI.off("click", click)
  }

  const toggle = enabled => {
    return enabled
      ? chartUI
          .on("highlightCallback", highlight)
          .on("mousemove", mousemove)
          .on("mouseout", mouseout)
          .on("click", click)
      : destroy()
  }

  return { toggle, destroy }
}
