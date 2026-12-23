import styled from "styled-components"
import { Box, Flex, getReadableColor } from "@netdata/netdata-ui"
import { useAttributeValue, useChart, usePayload } from "@/components/provider"
import Tooltip from "@/components/tooltip"
import { numeralsFont, radius } from "@/components/modern/tokens"
import {
  formatAnomalyRate,
  getAnomalyColor,
  getAnomalySummary,
  getAnomalyWindow,
} from "@/components/modern/anomaly"

const Pill = styled(Flex).attrs({
  as: "span",
  alignItems: "center",
  flex: false,
  round: radius.pill,
})`
  display: inline-flex;
  padding: 2px 9px;
  font-family: ${numeralsFont};
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
  background: ${({ pillBackground }) => pillBackground};
  color: ${({ pillBackground, ...props }) => getReadableColor(pillBackground)(props)};
`

const Label = styled(Box).attrs({ as: "span" })`
  white-space: nowrap;
`

const AskTarget = styled(Flex).attrs({
  as: "span",
  alignItems: "center",
  gap: 1,
  flex: false,
  cursor: "pointer",
})`
  color: inherit;
  margin-left: 8px;
  padding: 0 4px 0 8px;
  margin-right: -4px;
  border-left: 1px solid currentColor;
`

const labels = {
  full: rate => `Anomalous, peak ${rate}%`,
  short: rate => `Anomaly ${rate}%`,
  rate: rate => `${rate}%`,
}

const AnomalyPill = ({ label = "full", askLabel = true }) => {
  const chart = useChart()
  usePayload()
  useAttributeValue("selectedLegendDimensions")
  useAttributeValue("theme")
  const showAnomalies = useAttributeValue("showAnomalies")
  const clickable = !!useAttributeValue("anomalyPillClick")
  const ask = useAttributeValue("anomalyPillAsk")

  if (!showAnomalies) return null

  const summary = getAnomalySummary(chart)
  const { peak, periods } = summary
  if (!periods) return null

  const rounded = formatAnomalyRate(chart, peak)
  const fullLabel = labels.full(rounded)
  const description = `${periods} anomalous ${periods === 1 ? "period" : "periods"} in this window, peak anomaly rate ${rounded}%`
  const isShortened = label !== "full"
  const askIconOnly = !askLabel && !!ask?.icon

  const activate = () => {
    chart.trigger("anomalyPillClick", summary)
    chart.sdk.trigger("anomalyPillClick", chart, summary)
  }

  const activateAsk = event => {
    event.stopPropagation()
    const askSummary = { ...summary, ...getAnomalyWindow(chart, summary) }
    chart.trigger("anomalyPillAskClick", askSummary)
    chart.sdk.trigger("anomalyPillAskClick", chart, askSummary)
  }

  return (
    <Pill
      pillBackground={getAnomalyColor(chart, peak)}
      title={isShortened ? undefined : description}
      data-testid="chartAnomalyPill"
      {...(clickable && {
        role: "button",
        tabIndex: 0,
        cursor: "pointer",
        "aria-label": "Show which part is anomalous",
        onClick: activate,
        onKeyDown: event => {
          if (event.key !== "Enter" && event.key !== " ") return
          event.preventDefault()
          activate()
        },
      })}
    >
      <Tooltip content={isShortened && { title: fullLabel, description }} align="bottom">
        <Label>{labels[label](rounded)}</Label>
      </Tooltip>
      {ask && (
        <Tooltip content={askIconOnly && ask.label} align="bottom">
          <AskTarget
            role="button"
            tabIndex={0}
            aria-label={askIconOnly ? ask.label : undefined}
            data-testid="chartAnomalyPillAsk"
            onClick={activateAsk}
            onKeyDown={event => {
              if (event.key !== "Enter" && event.key !== " ") return
              event.preventDefault()
              activateAsk(event)
            }}
          >
            {ask.icon}
            {!askIconOnly && ask.label}
          </AskTarget>
        </Tooltip>
      )}
    </Pill>
  )
}

export default AnomalyPill
