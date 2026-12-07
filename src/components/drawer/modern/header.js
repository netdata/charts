import { ButtonGroup, Flex, Tab, Tabs, TextSmall, Toggle } from "@netdata/netdata-ui"
import { useAttributeValue, useChart, useDrawerAction, usePayload } from "@/components/provider"
import { SmallNumeral } from "@/components/modern/numerals"
import { actions, tabs } from "../constants"
import { pickerProps } from "./parts"
import useScope from "./useScope"
import { getWindowRange } from "./selection"
import { formatRange } from "../format"

const tabLabels = [
  [actions.overview, "Overview"],
  [actions.compare, "Compare"],
  [actions.values, "Statistics"],
  [actions.drillDown, "Drill down"],
  [actions.correlate, "Correlate"],
]

const supportsAdvancedStats = { [actions.values]: true, [actions.compare]: true }

const Scope = () => {
  const chart = useChart()
  const { selection, onSelection } = useScope()
  usePayload()

  const visible = getWindowRange(chart)

  return (
    <ButtonGroup
      {...pickerProps}
      aria-label="Analysed time range"
      value={onSelection ? tabs.selectedArea : tabs.window}
      onChange={tab => chart.updateAttribute("drawer.tab", tab)}
      items={[
        {
          value: tabs.window,
          label: (
            <SmallNumeral>
              {visible ? `Window ${formatRange(chart, visible)}` : "Window"}
            </SmallNumeral>
          ),
        },
        {
          value: tabs.selectedArea,
          buttonProps: { disabled: !selection },
          title: selection ? undefined : "Drag on the chart to analyse a selection",
          label: (
            <SmallNumeral>
              {selection ? `Selection ${formatRange(chart, selection)}` : "Selection"}
            </SmallNumeral>
          ),
        },
      ]}
    />
  )
}

const Header = ({ tabId, panelId }) => {
  const chart = useChart()
  const action = useDrawerAction()
  const showAdvancedStats = useAttributeValue("drawer.showAdvancedStats", false)

  return (
    <Flex
      alignItems="center"
      justifyContent="between"
      gap={4}
      padding={[0, 4]}
      flexWrap
      data-noprint
      data-testid="drawer-modern-header"
    >
      <Tabs
        noDefaultBorder
        selected={tabLabels.findIndex(([id]) => id === action)}
        onChange={index => chart.updateAttribute("drawer.action", tabLabels[index][0])}
        tabsProps={{ "aria-label": "Chart analysis" }}
      >
        {tabLabels.map(([id, label]) => (
          <Tab
            key={id}
            label={label}
            id={tabId(id)}
            aria-controls={id === action ? panelId : undefined}
          />
        ))}
      </Tabs>
      <Flex alignItems="center" gap={4}>
        {supportsAdvancedStats[action] && (
          <Toggle
            size="compact"
            labelLeft="More statistics"
            Label={TextSmall}
            checked={showAdvancedStats}
            data-testid="drawer-header-advanced-stats"
            onChange={() => chart.updateAttribute("drawer.showAdvancedStats", !showAdvancedStats)}
          />
        )}
        <Scope />
      </Flex>
    </Flex>
  )
}

export default Header
