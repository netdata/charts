import { memo } from "react"
import Icon, { Button } from "@/components/icon"
import zoomInIcon from "@netdata/netdata-ui/dist/components/icon/assets/zoom_in.svg"
import { useChart } from "@/components/provider"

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

const ZoomIn = ({ id }) => {
  const chart = useChart()

  return (
    <Button
      icon={<Icon svg={zoomInIcon} size="20px" />}
      title="Zoom to selection"
      onClick={() => zoomToRange(chart, id)}
      data-testid="highlight-zoomIn"
    />
  )
}

export default memo(ZoomIn)
