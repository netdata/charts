import { useEffect, useId, useRef, useState } from "react"
import { Button, ButtonGroup, Drop, Flex, InputRange, TextSmall } from "@netdata/netdata-ui"
import Tooltip from "@/components/tooltip"
import { useChart, useAttributeValue } from "@/components/provider"
import { Item, MenuScroll, Panel, dropProps, useMenuNavigation } from "@/components/modern/menu"
import { actionProps, pickerProps } from "../parts"
import {
  formatScore,
  minimumCorrelationRange,
  minimumCorrelationToWeight,
  weightToMinimumCorrelation,
} from "./format"

const viewOptions = [
  { label: "By context", value: "context" },
  { label: "Ranked", value: "ranked" },
]

const methodOptions = [
  { label: "Volume", value: "volume" },
  { label: "KS2", value: "ks2" },
]

const aggregationOptions = [
  { label: "Average", value: "average" },
  { label: "Median", value: "median" },
  { label: "Min", value: "min" },
  { label: "Max", value: "max" },
  { label: "StdDev", value: "stddev" },
]

const dataTypeOptions = [
  { label: "Metrics", value: "" },
  { label: "Anomaly rate", value: "anomaly-bit" },
]

const viewHelp =
  "By context: one row per context, with its strongest change; expand it for its dimensions.\nRanked: one row per dimension, ordered by the agent's score."
const methodHelp =
  "Algorithm used to calculate correlation strength.\nVolume: Percentage change between periods\nKS2: Statistical distribution comparison"
const aggregationHelp =
  "How to aggregate data points within the time period.\nAffects how metrics are summarized before correlation calculation."
const dataTypeHelp =
  "Type of data to correlate.\nMetrics: Actual metric values\nAnomaly Rate: Anomaly detection patterns"
export const thresholdHelp =
  "Show only metrics whose Correlation, the rank in the table's column, is above this value.\nA higher value shows fewer metrics: only the biggest changes."

const Toggle = ({ label, help, options, value, onChange }) => (
  <Tooltip content={help}>
    <ButtonGroup
      {...pickerProps}
      aria-label={label}
      items={options}
      value={value}
      onChange={onChange}
    />
  </Tooltip>
)

const ChipDrop = ({ name, label, ariaLabel, help, popup, children }) => {
  const chart = useChart()
  const [target, setTarget] = useState(null)
  const id = useId()
  const open = useAttributeValue("correlate.openControl") === name
  const setOpen = isOpen => chart.updateAttribute("correlate.openControl", isOpen ? name : null)
  const close = () => {
    setOpen(false)
    target?.focus()
  }

  return (
    <>
      <Tooltip content={help}>
        <Button
          {...actionProps}
          compact
          ref={setTarget}
          label={label}
          aria-label={ariaLabel}
          aria-haspopup={popup}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => setOpen(!open)}
        />
      </Tooltip>
      {open && target && (
        <Drop target={target} onEsc={close} onClickOutside={close} {...dropProps}>
          {children(close, id)}
        </Drop>
      )}
    </>
  )
}

const AggregationMenu = ({ id, value, onSelect }) => {
  const { ref, onKeyDown } = useMenuNavigation(
    "aggregation",
    '[role="menuitemradio"][aria-checked="true"]'
  )

  return (
    <Panel
      ref={ref}
      id={id}
      role="menu"
      aria-label="Aggregation"
      width="160px"
      onKeyDown={onKeyDown}
    >
      <MenuScroll>
        {aggregationOptions.map(option => (
          <Item
            key={option.value}
            role="menuitemradio"
            check={option.value === value}
            onClick={() => onSelect(option.value)}
          >
            {option.label}
          </Item>
        ))}
      </MenuScroll>
    </Panel>
  )
}

const ThresholdPanel = ({ id, minimum, threshold, onChange }) => {
  const ref = useRef()

  useEffect(() => {
    ref.current?.focus()
  }, [])

  return (
    <Flex
      id={id}
      role="dialog"
      aria-label="Minimum Correlation"
      column
      gap={1}
      padding={[3]}
      width="220px"
    >
      <TextSmall color="textDescription">{`Metrics with a Correlation above ${minimum}`}</TextSmall>
      <InputRange
        ref={ref}
        aria-label="Minimum Correlation"
        aria-valuetext={minimum}
        {...minimumCorrelationRange}
        value={weightToMinimumCorrelation(threshold)}
        onChange={event => onChange(minimumCorrelationToWeight(parseFloat(event.target.value)))}
      />
    </Flex>
  )
}

const Controls = () => {
  const chart = useChart()
  const view = useAttributeValue("correlate.view", "context")
  const method = useAttributeValue("correlate.method", "volume")
  const aggregation = useAttributeValue("correlate.aggregation", "average")
  const dataType = useAttributeValue("correlate.dataType", "")
  const threshold = useAttributeValue("correlate.threshold", 0.01)
  const minimum = `${formatScore(chart, threshold)}%`
  const selectedAggregation = aggregationOptions.find(option => option.value === aggregation)

  return (
    <>
      <Toggle
        label="View"
        help={viewHelp}
        options={viewOptions}
        value={view}
        onChange={value => chart.updateAttribute("correlate.view", value)}
      />
      <Toggle
        label="Method"
        help={methodHelp}
        options={methodOptions}
        value={method}
        onChange={value => chart.updateAttribute("correlate.method", value)}
      />
      <Toggle
        label="Data"
        help={dataTypeHelp}
        options={dataTypeOptions}
        value={dataType}
        onChange={value => chart.updateAttribute("correlate.dataType", value)}
      />
      <ChipDrop
        name="aggregation"
        label={selectedAggregation?.label}
        ariaLabel={`Aggregation: ${selectedAggregation?.label}`}
        help={aggregationHelp}
        popup="menu"
      >
        {(close, id) => (
          <AggregationMenu
            id={id}
            value={aggregation}
            onSelect={value => {
              chart.updateAttribute("correlate.aggregation", value)
              close()
            }}
          />
        )}
      </ChipDrop>
      <ChipDrop
        name="threshold"
        label={`Correlation above ${minimum}`}
        ariaLabel={`Correlation above ${minimum}`}
        help={thresholdHelp}
        popup="dialog"
      >
        {(_, id) => (
          <ThresholdPanel
            id={id}
            minimum={minimum}
            threshold={threshold}
            onChange={weight => chart.updateAttribute("correlate.threshold", weight)}
          />
        )}
      </ChipDrop>
    </>
  )
}

export default Controls
