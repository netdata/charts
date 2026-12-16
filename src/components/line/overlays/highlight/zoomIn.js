export const zoomToRange = (chart, id) => {
  chart.zoomIn()

  const {
    [id]: {
      range: [after, before],
    },
  } = chart.getAttribute("overlays")

  chart.getApplicableNodes({ syncHighlight: true }).forEach(node => {
    const overlays = { ...node.getAttribute("overlays") }
    delete overlays.highlight
    node.updateAttribute("overlays", overlays)
  })

  chart.moveX(after, before)
}
