import { createContext, useContext, useMemo } from "react"
import { Button, ButtonGroup } from "@netdata/netdata-ui"
import isInXRange from "@/helpers/isInXRange"
import clearClickedPoint from "@/helpers/clearClickedPoint"
import { unregister } from "@/helpers/makeListeners"
import { useAttributeValue, useChart } from "@/components/provider"
import { useForceUpdate, useImmediateListener } from "@/components/provider/selectors"
import { valuePoints } from "../../constants"
import { formatClock } from "../../format"
import { actionProps, pickerProps } from "../parts"
import { getWindowRange } from "../selection"

const options = [
  {
    label: "Latest",
    value: valuePoints.latest,
    title: "The most recent point in the loaded data.",
  },
  {
    label: "Clicked",
    value: valuePoints.clicked,
    title: "The point you clicked on the chart.",
  },
  {
    label: "Hovered",
    value: valuePoints.hovered,
    title: "The point under the mouse while it is over the chart.",
  },
]

const emptyLabels = {
  [valuePoints.hovered]: "Value · not hovering",
  [valuePoints.clicked]: "Value · nothing clicked",
}

const noRow = { index: -1, timestamp: null }

const rowAt = (chart, index) =>
  index === -1 ? noRow : { index, timestamp: chart.getPayload().all[index]?.[0] ?? null }

export const getValuePointRow = (chart, point) => {
  const { all } = chart.getPayload()
  if (!all?.length) return noRow

  if (point === valuePoints.hovered) {
    const hover = chart.getAttribute("hoverX")
    return rowAt(chart, hover ? chart.getClosestRow(hover[0]) : -1)
  }

  if (point === valuePoints.clicked) {
    const click = chart.getAttribute("clickX")?.[0]
    const range = [all[0][0], all[all.length - 1][0]]
    const inRange = click != null && isInXRange(click, range, chart.getAttribute("viewUpdateEvery"))
    return rowAt(chart, inRange ? chart.getClosestRow(click) : -1)
  }

  return rowAt(chart, all.length - 1)
}

export const getCurrentValuePoint = chart => {
  const point = chart.getAttribute("drawer.valuePoint", valuePoints.latest)

  return { point, ...getValuePointRow(chart, point) }
}

const pointAttributes = {
  [valuePoints.hovered]: "hoverX",
  [valuePoints.clicked]: "clickX",
}

export const useResolvedValuePoint = () => {
  const chart = useChart()
  const forceUpdate = useForceUpdate()
  const point = useAttributeValue("drawer.valuePoint", valuePoints.latest)

  useImmediateListener(() => {
    const attribute = pointAttributes[point]

    return unregister(
      chart.on("payloadChanged", forceUpdate),
      attribute && chart.onAttributeChange(attribute, forceUpdate)
    )
  }, [chart, point])

  const { index, timestamp } = getValuePointRow(chart, point)

  return useMemo(() => ({ point, index, timestamp }), [point, index, timestamp])
}

const ValuePointContext = createContext({ point: valuePoints.latest, ...noRow })

export const ValuePointProvider = ValuePointContext.Provider

export const useValuePoint = () => useContext(ValuePointContext)

export const getValueHeaderLabel = (chart, { point, timestamp }) => {
  if (timestamp !== null) {
    return point === valuePoints.latest
      ? "Value · latest"
      : `Value at ${formatClock(chart, timestamp / 1000, getWindowRange(chart))}`
  }

  return emptyLabels[point] || "Value · latest"
}

export const useValueHeaderLabel = () => {
  const chart = useChart()
  const { point, timestamp } = useValuePoint()

  return getValueHeaderLabel(chart, { point, timestamp })
}

const ValuePointControl = ({ point, index }) => {
  const chart = useChart()

  const clear = () => clearClickedPoint(chart)

  return (
    <>
      <ButtonGroup
        {...pickerProps}
        aria-label="Value point"
        items={options}
        value={point}
        onChange={value => chart.updateAttribute("drawer.valuePoint", value)}
      />
      {index !== -1 && point === valuePoints.clicked && (
        <Button
          {...actionProps}
          compact
          label="Clear"
          aria-label="Clear the clicked value point"
          onClick={clear}
        />
      )}
    </>
  )
}

export default ValuePointControl
