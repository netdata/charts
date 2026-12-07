import { tabs } from "../constants"

export const selectRange = (chart, range) => {
  const { overlays, after, before } = chart.getAttributes()
  const [start, end] = chart.getDateWindow()

  chart.updateAttributes({
    overlays: { ...overlays, highlight: { range, type: "highlight", moveX: { after, before } } },
    ...(after < 0 && { after: Math.floor(start / 1000), before: Math.ceil(end / 1000) }),
  })
  chart.updateAttribute("drawer.tab", tabs.selectedArea)
}

export const getWindowRange = chart => {
  const { all = [] } = chart.getPayload()
  if (!all.length) return null

  return [all[0][0] / 1000, all[all.length - 1][0] / 1000]
}
