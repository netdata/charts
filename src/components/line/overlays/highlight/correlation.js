import { Flex } from "@netdata/netdata-ui"
import Tooltip from "@/components/tooltip"
import { useChart } from "@/components/provider"
import { Item } from "@/components/modern/menu"

const minTimeframe = 15

const validatePeriodSelected = total => {
  if (total < minTimeframe) return "requires 15 secs minimum selection"
  return ""
}

const CorrelationItem = ({ range, onClose }) => {
  const chart = useChart()
  const [after, before] = range
  const errorMessage = validatePeriodSelected(before - after)

  return (
    <Tooltip
      content={errorMessage && `Metrics correlation: ${errorMessage}`}
      data-toolbox={chart.getId()}
    >
      <Flex column>
        <Item
          data-track={chart.track("metrics-correlation")}
          data-testid="highlight-action-correlation"
          disabled={!!errorMessage}
          onClick={() => {
            onClose()
            chart.sdk.trigger("correlation", chart, range)
          }}
        >
          Metrics correlation
        </Item>
      </Flex>
    </Tooltip>
  )
}

export default CorrelationItem
