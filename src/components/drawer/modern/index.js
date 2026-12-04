import { useId } from "react"
import { Flex } from "@netdata/netdata-ui"
import { useAttributeValue, useDrawerAction } from "@/components/provider"
import Statistics from "./statistics"
import DrillDown from "./drillDown"
import Compare from "./compare"
import Correlate from "./correlate"
import { actions } from "../constants"
import Header from "./header"
import Overview from "./overview"

const componentsByAction = {
  [actions.overview]: Overview,
  [actions.values]: Statistics,
  [actions.drillDown]: DrillDown,
  [actions.compare]: Compare,
  [actions.correlate]: Correlate,
}

const scrollsItself = {
  [actions.values]: true,
  [actions.drillDown]: true,
  [actions.correlate]: true,
}

const hasOwnPadding = { [actions.overview]: true, [actions.compare]: true }

const ModernDrawer = () => {
  const expandedHeight = useAttributeValue("expandedHeight")
  const action = useDrawerAction()
  const id = useId()
  const tabId = value => `${id}-tab-${value}`
  const Component = componentsByAction[action] || Overview

  return (
    <Flex
      height={`${expandedHeight}px`}
      flex={false}
      column
      data-testid="drawer"
      background="cardBackground"
    >
      <Header tabId={tabId} panelId={`${id}-panel`} />
      <Flex
        flex
        column
        border={{ side: "top", color: "borderSecondary" }}
        padding={hasOwnPadding[action] ? [0] : [2, 4, 3]}
        overflow={{ vertical: scrollsItself[action] ? "hidden" : "auto" }}
        height={{ min: "0px", base: "100%" }}
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={tabId(action)}
        data-testid="drawer-content"
      >
        <Component />
      </Flex>
    </Flex>
  )
}

export default ModernDrawer
