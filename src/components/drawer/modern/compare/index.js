import { useState } from "react"
import { Button, CopyToClipboard, Flex, TextMicro } from "@netdata/netdata-ui"
import useData, { mixedUnitsNote } from "../../compare/useData"
import { formatRange } from "../../format"
import { hasSharedVolume, getComparedUnits } from "@/helpers/statistics"
import { useChart, useAttributeValue, useVisibleDimensionIds } from "@/components/provider"
import { Cell, Findings, Note, actionProps } from "../parts"
import Explain, { definitions } from "../explain"
import { getChange } from "../summary"
import ChangeIndicator from "./changeIndicator"
import { getCompareText } from "./copyText"
import CustomPeriodForm from "./customPeriodForm"
import StatValue from "./statValue"

const StatRow = ({ label, value, change, valueKey, dimensionId, tooltip, prominent }) => {
  if (prominent) {
    return (
      <Flex column gap={1} flex="1 1 0">
        <Explain content={tooltip} alignSelf="start">
          <TextMicro color="textLite">{label}</TextMicro>
        </Explain>
        <StatValue value={value} valueKey={valueKey} dimensionId={dimensionId} prominent />
        <ChangeIndicator change={change} valueKey={valueKey} dimensionId={dimensionId} />
      </Flex>
    )
  }

  return (
    <Flex justifyContent="between" alignItems="center">
      <Explain content={tooltip}>
        <TextMicro color="textLite">{label}</TextMicro>
      </Explain>
      <Flex alignItems="center" gap={1} flex="1 1 auto" justifyContent="end">
        <StatValue
          value={value}
          valueKey={valueKey}
          dimensionId={dimensionId}
          justifyContent="end"
        />
        <ChangeIndicator change={change} valueKey={valueKey} dimensionId={dimensionId} />
      </Flex>
    </Flex>
  )
}

const basicStats = [
  { key: "min", label: "Min total", tooltip: definitions.minTotal },
  { key: "avg", label: "Avg total", tooltip: definitions.total },
  { key: "max", label: "Max total", tooltip: definitions.maxTotal },
]

const advancedStats = [
  {
    key: "median",
    label: "Median",
    tooltip: "Middle of the totals across dimensions when sorted (50th percentile).",
  },
  {
    key: "stddev",
    label: "StdDev",
    tooltip: "How far the totals across dimensions spread around their average.",
  },
  { key: "p95", label: "P95", tooltip: "95% of the totals across dimensions are below this." },
  { key: "range", label: "Range", tooltip: "Highest total minus lowest total across dimensions." },
]

const volumeStat = {
  key: "volume",
  label: "Volume",
  tooltip: "Total accumulated over the period: the average total times the period length.",
}

const getEmptyNote = ({ error }, loading) =>
  error ? "This period did not load." : loading ? "Loading…" : "No data for this period."

const PeriodCell = ({ period, periods, base, dimensionId, loading, showAdvanced, showVolume }) => {
  const chart = useChart()
  const [editing, setEditing] = useState(false)
  const interval = formatRange(chart, [period.interval.after, period.interval.before], {
    withDate: true,
  })
  const hasData = period.payload && period.stats && !period.error
  const getStatChange = key =>
    period.isBase || !base?.stats ? null : getChange(base.stats[key], period.stats[key])

  const updatePeriod = updated => {
    const customPeriods = chart.getAttribute("customPeriods", [])

    chart.updateAttribute(
      "customPeriods",
      customPeriods.map(current => (current.id === updated.id ? updated : current))
    )
    setEditing(false)
  }

  if (editing)
    return (
      <CustomPeriodForm
        initialValues={period}
        onSubmit={updatePeriod}
        onCancel={() => setEditing(false)}
      />
    )

  return (
    <Cell
      title={
        <Explain
          content={
            period.isBase
              ? `The reference. Every other period is compared with it. ${interval}`
              : interval
          }
        >
          {period.isBase ? `${period.label} · reference` : period.label}
        </Explain>
      }
      data-testid="comparison-period"
      action={
        period.isBase ? (
          <CopyToClipboard text={getCompareText(chart, periods, dimensionId)}>
            <Button
              {...actionProps}
              compact
              label="Copy comparison"
              data-track={chart.track("compare-copy")}
            />
          </CopyToClipboard>
        ) : (
          <Button
            {...actionProps}
            compact
            label="Edit"
            onClick={() => setEditing(true)}
            data-testid="period-edit"
            data-track={chart.track("period-edit")}
          />
        )
      }
    >
      {!hasData && <Note>{getEmptyNote(period, loading)}</Note>}
      {hasData && (
        <Flex gap={3}>
          {basicStats.map(stat => (
            <StatRow
              key={stat.key}
              label={stat.label}
              value={period.stats[stat.key]}
              change={getStatChange(stat.key)}
              valueKey={stat.key}
              dimensionId={dimensionId}
              tooltip={stat.tooltip}
              prominent
            />
          ))}
        </Flex>
      )}
      {hasData && showAdvanced && (
        <Flex column gap={1} padding={[2, 0, 0]} border={{ side: "top", color: "borderSecondary" }}>
          {[...advancedStats, ...(showVolume ? [volumeStat] : [])].map(stat => (
            <StatRow
              key={stat.key}
              label={stat.label}
              value={period.stats[stat.key]}
              change={getStatChange(stat.key)}
              valueKey={stat.key}
              dimensionId={dimensionId}
              tooltip={stat.tooltip}
            />
          ))}
        </Flex>
      )}
    </Cell>
  )
}

const Compare = () => {
  const chart = useChart()
  const { periods, dimensionId, mixedUnits, loading, error } = useData()
  const [adding, setAdding] = useState(false)
  const showAllStats = useAttributeValue("drawer.showAdvancedStats", false)
  const showVolume = hasSharedVolume(getComparedUnits(chart, useVisibleDimensionIds()))

  const addCustomPeriod = customPeriod => {
    chart.updateAttribute("customPeriods", [
      ...chart.getAttribute("customPeriods", []),
      customPeriod,
    ])
    setAdding(false)
  }

  if (error)
    return (
      <Flex padding={[3, 4]}>
        <TextMicro color="error">Error: {error}</TextMicro>
      </Flex>
    )

  return (
    <Flex column>
      {mixedUnits && (
        <Flex padding={[3, 4]} background="cardBackground">
          <Note>{mixedUnitsNote}</Note>
        </Flex>
      )}
      <Findings data-testid="comparison-grid">
        {periods.map(period => (
          <PeriodCell
            key={period.id}
            period={period}
            periods={periods}
            base={periods.find(({ isBase }) => isBase)}
            dimensionId={dimensionId}
            loading={loading}
            showAdvanced={showAllStats}
            showVolume={showVolume}
          />
        ))}
        {adding ? (
          <CustomPeriodForm onSubmit={addCustomPeriod} onCancel={() => setAdding(false)} />
        ) : (
          <Cell
            title="Custom"
            data-testid="custom-period-card"
            action={
              <Button {...actionProps} label="Add a period" onClick={() => setAdding(true)} />
            }
          >
            <Note>Compare with any earlier period you choose.</Note>
          </Cell>
        )}
      </Findings>
    </Flex>
  )
}

export default Compare
