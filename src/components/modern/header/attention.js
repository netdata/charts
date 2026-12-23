import { useMemo } from "react"
import styled from "styled-components"
import { Box, Flex, TextMicro, getColor } from "@netdata/netdata-ui"
import { useAttribute, useAttributeValue, useChart, useUnitSign } from "@/components/provider"
import { numeralsFont } from "@/components/modern/tokens"
import { numerals } from "@/components/modern/numerals"
import StatusIndicator, { getClearDescription, summarizeAlerts } from "@/components/modern/status"
import { getAttention } from "./getAttention"
import { useMenuItems } from "./moreMenu"

const toneColor = { critical: "error", warning: "warning" }

const Value = styled(Box).attrs({ as: "span" })`
  ${numerals}
  font-size: 22px;
  font-weight: 600;
  line-height: 1;
  color: ${({ tone, theme }) => getColor(tone)({ theme })};
`

const Units = styled(Box).attrs({ as: "span" })`
  font-family: ${numeralsFont};
  font-size: 13px;
  color: ${getColor("textLite")};
`

const formatValue = (value, locale) =>
  typeof value === "number"
    ? value.toLocaleString(locale || undefined, { maximumFractionDigits: 2 })
    : String(value)

const hoursMinutes = text => text.replace(/(\d{1,2}[:.]\d{2})[:.]\d{2}/, "$1")

const useDetail = ({ names, when }) => {
  const chart = useChart()
  useAttributeValue("timezone")

  const [first, ...rest] = names
  const since = when ? ` since ${hoursMinutes(chart.formatTime(new Date(when * 1000)))}` : ""

  if (!first) return `Alert triggered${since}`

  const more = rest.length ? ` and ${rest.length} more` : ""
  return `${first}${more} raised${since}`
}

const useStatusAction = () => {
  const chart = useChart()
  const hasToolbox = useAttributeValue("hasToolbox")
  const attentionClick = useAttributeValue("attentionClick")
  const items = useMenuItems()
  const [, setMoreMenu] = useAttribute("moreMenu")
  const target = hasToolbox ? items.find(item => item.statusTarget) : null

  if (attentionClick)
    return {
      onActivate: () => {
        const summary = summarizeAlerts(chart.getAttribute("alerts"))
        chart.trigger("attentionClick", summary)
        chart.sdk.trigger("attentionClick", chart, summary)
      },
    }

  return target ? { onActivate: () => setMoreMenu({ drill: [target.id] }) } : {}
}

const Raised = ({ status, count, value, names, when, detailLevel }) => {
  const units = useUnitSign({ withoutConversion: true })
  const locale = useAttributeValue("locale")
  const tone = toneColor[status]
  const detail = useDetail({ names, when })
  const statusAction = useStatusAction()
  const hasValue = value !== null && value !== undefined

  if (detailLevel !== "full")
    return (
      <Flex alignItems="center" height="24px" data-testid="chartAttention" data-status={status}>
        <StatusIndicator
          status={status}
          count={count}
          names={names}
          description={[
            hasValue && [formatValue(value, locale), units].filter(Boolean).join(" "),
            detail,
          ]}
          hideLabel={detailLevel === "dot"}
          data-testid="chartAttention-status"
          {...statusAction}
        />
      </Flex>
    )

  return (
    <Flex column alignItems="end" gap={0.5} data-testid="chartAttention" data-status={status}>
      <Flex alignItems="center" gap={2}>
        <StatusIndicator
          status={status}
          count={count}
          names={names}
          data-testid="chartAttention-status"
          {...statusAction}
        />
        {hasValue && (
          <Flex alignItems="baseline" gap={1}>
            <Value tone={tone} data-testid="chartAttention-value">
              {formatValue(value, locale)}
            </Value>
            {!!units && <Units>{units}</Units>}
          </Flex>
        )}
      </Flex>
      <TextMicro color="textLite" whiteSpace="nowrap" title={names.join(", ")}>
        {detail}
      </TextMicro>
    </Flex>
  )
}

const Attention = ({ detail = "full" }) => {
  const overlays = useAttributeValue("overlays")
  const alerts = useAttributeValue("alerts")
  const statusAction = useStatusAction()

  const attention = useMemo(() => getAttention({ overlays, alerts }), [overlays, alerts])

  if (!attention) return null

  const summary = summarizeAlerts(alerts)

  if (attention.status === "clear")
    return (
      <Flex alignItems="center" height="24px" data-testid="chartAttention" data-status="clear">
        <StatusIndicator
          status="clear"
          description={getClearDescription(summary.watching)}
          data-testid="chartAttention-status"
          {...statusAction}
        />
      </Flex>
    )

  const count = summary[attention.status].count || null

  return <Raised {...attention} count={count} detailLevel={detail} />
}

export default Attention
