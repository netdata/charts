import { useEffect, useMemo, useReducer } from "react"
import { Flex } from "@netdata/netdata-ui"
import Line from "@/components/line"
import makeDefaultSDK from "@/makeDefaultSDK"
import { actions, tabs } from "./constants"

const contexts = [
  "system.cpu",
  "system.load",
  "system.net",
  "system.ram",
  "system.io",
  "disk.io",
  "disk.util",
  "net.net",
  "apps.cpu",
]

const useLiveChart = ({
  host,
  context,
  theme,
  designFlavour,
  chartLibrary,
  action,
  tab,
  after,
}) => {
  const chart = useMemo(() => {
    const sdk = makeDefaultSDK({ attributes: { theme, designFlavour, chartLibrary } })
    const next = sdk.makeChart({
      attributes: {
        id: `drawer-${context}`,
        host,
        agent: true,
        contextScope: [context],
        after,
        before: 0,
        syncHover: true,
        expandable: true,
        expanded: true,
        expandedHeight: 340,
        drawer: { action, tab, showAdvancedStats: false },
      },
    })
    sdk.appendChild(next)
    return next
  }, [host, context, theme, designFlavour, chartLibrary, action, tab, after])

  useEffect(() => () => chart.destroy(), [chart])

  return chart
}

const useDrawerHeight = chart => {
  const [, forceUpdate] = useReducer(count => count + 1, 0)

  useEffect(() => {
    const offExpanded = chart.onAttributeChange("expanded", forceUpdate)
    const offHeight = chart.onAttributeChange("expandedHeight", forceUpdate)
    return () => {
      offExpanded()
      offHeight()
    }
  }, [chart])

  return chart.getAttribute("expanded") ? chart.getAttribute("expandedHeight") : 0
}

export const LiveAgent = ({ width, height, ...rest }) => {
  const chart = useLiveChart(rest)
  const drawerHeight = useDrawerHeight(chart)

  return (
    <Flex padding={[6]} background="mainBackground">
      <Flex width={`${width}px`} background="mainChartBg" round={1}>
        <Line chart={chart} height={`${height + drawerHeight}px`} width="100%" />
      </Flex>
    </Flex>
  )
}

export default {
  title: "Drawer/Live agent",
  component: LiveAgent,
  parameters: { layout: "fullscreen" },
  args: {
    host: "http://localhost:19999/api/v3",
    context: "system.cpu",
    theme: "dark",
    designFlavour: "modern",
    chartLibrary: "uplot",
    action: actions.overview,
    tab: tabs.window,
    after: -900,
    width: 920,
    height: 320,
  },
  argTypes: {
    host: { control: "text" },
    context: { control: "select", options: contexts },
    theme: { control: "radio", options: ["dark", "default"] },
    designFlavour: { control: "radio", options: ["modern", "default"] },
    chartLibrary: { control: "radio", options: ["uplot", "dygraph"] },
    action: { control: "select", options: Object.values(actions) },
    tab: { control: "radio", options: Object.values(tabs) },
    after: { control: "select", options: [-300, -900, -3600, -21600, -86400] },
    width: { control: { type: "range", min: 380, max: 1400, step: 20 } },
    height: { control: { type: "range", min: 200, max: 600, step: 20 } },
  },
}
