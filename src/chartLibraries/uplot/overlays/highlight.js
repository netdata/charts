import { withAlpha } from "@/chartLibraries/helpers/color"
import { applyHighlightOpacity } from "@/chartLibraries/helpers/highlightOpacity"
import { trigger, getArea, getEdgeArea } from "./helpers"

const edgeStyles = {
  grip: { dash: [], lineWidth: 2 },
  dashed: { dash: [2, 7], lineWidth: 1 },
}

export default (chartUI, id) => {
  const overlays = chartUI.chart.getAttribute("overlays")
  const { range } = overlays[id]

  if (!range) return

  const u = chartUI.getUPlot()

  const { top, height: h } = chartUI.getPlotArea()
  const { ctx } = u

  const area = getArea(chartUI, range)

  if (!area)
    return trigger(
      chartUI,
      id,
      typeof chartUI.chart.getAttribute("rangeActions") === "function"
        ? getEdgeArea(chartUI, range)
        : undefined
    )

  const { from, width } = area

  trigger(chartUI, id, area)

  ctx.save()
  applyHighlightOpacity(ctx, chartUI.chart)
  ctx.beginPath()

  ctx.rect(from, top, width, h - 1)
  const color = chartUI.chart.getThemeAttribute("themeHighlightColor")
  ctx.fillStyle = withAlpha(color, 0.12)
  ctx.fill()

  ctx.beginPath()
  ctx.rect(from, top, 0, h - 1)
  ctx.rect(from + width, top, 0, h - 1)
  ctx.fill()
  const edge = chartUI.chart.getAttribute("markRange") ? edgeStyles.grip : edgeStyles.dashed
  ctx.setLineDash(edge.dash)
  ctx.lineWidth = edge.lineWidth
  ctx.strokeStyle = color
  ctx.stroke()

  ctx.stroke()
  ctx.closePath()
  ctx.restore()
}
