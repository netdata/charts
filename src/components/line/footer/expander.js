import styled from "styled-components"
import { Flex, TextSmall, getColor } from "@netdata/netdata-ui"
import chevronExpand from "@netdata/netdata-ui/dist/components/icon/assets/chevron_expand.svg"
import Tooltip from "@/components/tooltip"
import { useChart, useAttributeValue, useDrawerAction, useIsModern } from "@/components/provider"
import Icon from "@/components/icon"

const Container = styled(Flex).attrs(props => ({
  "data-testid": "chartExpander",
  alignItems: "center",
  justifyContent: "center",
  gap: 1,
  ...props,
}))`
  &:hover > * {
    color: ${getColor("text")};
    fill: ${getColor("text")};
  }
`

const actionDescriptions = {
  overview: "See what changed, the peak, top contributors and related metrics",
  values: "View detailed statistics, dimension values, and time ranges",
  drillDown: "Explore related metrics and child contexts",
  compare: "Compare data across different time periods",
  correlate: "Find correlated metrics and patterns",
}

const Expander = () => {
  const chart = useChart()
  const expanded = useAttributeValue("expanded")
  const drawerAction = useDrawerAction()
  const isModern = useIsModern()

  const expandTooltip = expanded
    ? "Collapse to hide chart analysis tools"
    : `Expand to access chart analysis tools - ${actionDescriptions[drawerAction]}`

  if (isModern)
    return (
      <Tooltip content={expandTooltip}>
        <Container
          data-noprint
          cursor="pointer"
          onClick={() => chart.updateAttribute("expanded", !expanded)}
        >
          <TextSmall color="textLite">
            {expanded ? "Collapse" : "Compare, drill down, correlate"}
          </TextSmall>
          <Icon
            svg={chevronExpand}
            color="textLite"
            width="7.5px"
            height="5px"
            rotate={expanded ? 2 : 0}
          />
        </Container>
      </Tooltip>
    )

  return (
    <Tooltip content={expandTooltip}>
      <Container
        data-noprint
        cursor="pointer"
        onClick={() => chart.updateAttribute("expanded", !expanded)}
        alignSelf="center"
      >
        <Icon
          svg={chevronExpand}
          color="textLite"
          width="7.5px"
          height="5px"
          rotate={expanded ? 2 : 0}
        />
        <TextSmall color="textLite">
          {expanded
            ? "Collapse"
            : `Expand - ${drawerAction === "compare" ? "Compare Periods" : drawerAction === "values" ? "Chart Analysis" : drawerAction === "drillDown" ? "Drill Down" : "Find Correlations"}`}
        </TextSmall>
        <Icon
          svg={chevronExpand}
          color="textLite"
          width="7.5px"
          height="5px"
          rotate={expanded ? 2 : 0}
        />
      </Container>
    </Tooltip>
  )
}

export default Expander
