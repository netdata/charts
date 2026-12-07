import { Box } from "@netdata/netdata-ui"
import Tooltip from "@/components/tooltip"

export const definitions = {
  total:
    "Sum of the dimensions shown on the chart at each moment (absolute values), averaged over the window.",
  change: label =>
    `Now compared with ${label}: (now − then) ÷ then, using the total across dimensions.`,
  maxTotal: "Highest total across dimensions at a single moment.",
  minTotal: "Lowest total across dimensions at a single moment.",
  peak: "Highest value any single dimension reached in the window or selection, as shown on the chart.",
  share: "This item's average as a part of all items at the same level. Shares add up to 100%.",
  average: "Average value over the window, in the chart's unit.",
  latest: "Most recent value in the window.",
  anomalyPeak: "Highest anomaly rate any dimension reached at a single moment in the window.",
  correlationChange:
    "The metric's average in the window compared with its average in the period right before it: (window − before) ÷ before. The period before is 4 times as long as the window when the window is under 1 hour, 2 times when under 6 hours, otherwise the same length. A context shows the largest change among its dimensions.",
  changedMost:
    "The first 3 metrics in the agent's ranking of what changed versus the period before this window. Each shows its dimension with the largest change in average, as Correlate does; dimensions with no average before are left out. They are not compared with this chart.",
  anomalyRate:
    "Share of this item's data points in the window that the node's anomaly detection flagged as unusual.",
  groupAverage:
    "Average of the item's values in the window. A group's average combines all its members' points, weighted by how many points each has.",
}

const Explain = ({ content, children, ...rest }) => (
  <Tooltip content={content} align="top">
    <Box as="span" sx={{ display: "inline-block" }} tabIndex={0} cursor="help" {...rest}>
      {children}
    </Box>
  </Tooltip>
)

export default Explain
export { Explain }
