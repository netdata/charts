export default sdk => {
  let deactivated = []
  let fullscreenChartId = null

  const restore = () => {
    deactivated.forEach(node => node.activate())
    deactivated = []
    fullscreenChartId = null
  }

  return sdk
    .on("fullscreen", (chart, isFullscreen) => {
      if (isFullscreen) {
        fullscreenChartId = chart.getId()
        deactivated = sdk.getNodes(
          (node, { active }) =>
            node.type === "chart" && active && node.getId() !== chart.getId()
        )
        deactivated.forEach(node => node.deactivate())
        return
      }

      restore()
    })
    .on("chartRemoved", (_container, chart) => {
      if (chart.getId() === fullscreenChartId) restore()
    })
}
