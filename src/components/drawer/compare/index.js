import { useState } from "react"
import { Flex, TextSmall, TextMicro, Button, IconButton, getSizeBy } from "@netdata/netdata-ui"
import styled from "styled-components"
import Tooltip from "@/components/tooltip"
import useData, { mixedUnitsNote } from "./useData"
import { formatRange } from "../format"
import { hasSharedVolume, getComparedUnits } from "@/helpers/statistics"
import { useChart, useAttributeValue, useVisibleDimensionIds } from "@/components/provider"
import ChangeIndicator from "./changeIndicator"
import CustomPeriodForm from "./customPeriodForm"
import StatValue from "./statValue"

const GridContainer = styled(Flex)`
  display: grid;
  gap: ${getSizeBy(1.5)};
  grid-template-columns: repeat(auto-fill, minmax(${getSizeBy(32.5)}, 1fr));
`

const StatRow = ({
  label,
  value,
  change,
  valueKey = "value",
  dimensionId,
  tab,
  tooltip,
  prominent,
}) => {
  if (prominent) {
    return (
      <Tooltip content={tooltip}>
        <Flex column gap={1} flex="1 1 0">
          <TextMicro color="textLite">{label}</TextMicro>
          <StatValue value={value} valueKey={valueKey} dimensionId={dimensionId} prominent />
          <ChangeIndicator change={change} tab={tab} />
        </Flex>
      </Tooltip>
    )
  }

  return (
    <Flex justifyContent="between" alignItems="center">
      <Tooltip content={tooltip}>
        <TextMicro color="textLite">{label}</TextMicro>
      </Tooltip>
      <Flex alignItems="center" gap={1} flex="1 1 auto" justifyContent="end">
        <StatValue
          value={value}
          valueKey={valueKey}
          dimensionId={dimensionId}
          justifyContent="end"
        />
        <ChangeIndicator change={change} tab={tab} />
      </Flex>
    </Flex>
  )
}

const basicStats = [
  { key: "min", label: "Min", tooltip: "Minimum value in the time period" },
  { key: "avg", label: "Avg", tooltip: "Average (mean) value in the time period" },
  { key: "max", label: "Max", tooltip: "Maximum value in the time period" },
]

const advancedStats = [
  { key: "median", label: "Median", tooltip: "Middle value when sorted (50th percentile)" },
  {
    key: "stddev",
    label: "StdDev",
    tooltip: "Standard deviation - measures data spread around the mean",
  },
  { key: "p95", label: "P95", tooltip: "95th percentile - 95% of values are below this" },
  { key: "range", label: "Range", tooltip: "Difference between maximum and minimum values" },
]

const volumeStat = {
  key: "volume",
  label: "Volume",
  tooltip: "Total accumulated value over the time period (rate integrated over time)",
}

const ComparisonCard = ({ period, dimensionId, loading, showAdvanced, showVolume, tab }) => {
  const chart = useChart()
  const dateRange = formatRange(chart, [period.interval.after, period.interval.before], {
    withDate: true,
  })
  const hasData = period.payload && period.stats && !period.error

  const [showEditForm, setShowEditForm] = useState(false)

  const updatePeriod = updated => {
    const currentCustomPeriods = chart.getAttribute("customPeriods", [])

    const updatedPeriods = currentCustomPeriods.map(p => (p.id === updated.id ? updated : p))
    chart.updateAttribute("customPeriods", updatedPeriods)
    setShowEditForm(false)
  }

  return (
    <Flex column gap={2} padding={[3]} border="all" round>
      <Flex alignItems="center" gap={1} justifyContent="between">
        <Tooltip content={dateRange}>
          <TextSmall strong>{period.label}</TextSmall>
        </Tooltip>
        {!period.isBase && (
          <IconButton
            icon="pencilOutline"
            width="12px"
            height="12px"
            tooltip="Edit comparison period"
            onClick={() => setShowEditForm(true)}
            data-testid="period-edit"
            data-track={chart.track("period-edit")}
          />
        )}
      </Flex>

      {showEditForm ? (
        <CustomPeriodForm
          initialValues={period}
          onSubmit={updatePeriod}
          onCancel={() => setShowEditForm(false)}
        />
      ) : !hasData ? (
        <Flex column gap={1}>
          <TextMicro color="textDescription">
            {period.error
              ? "Error loading data"
              : loading
                ? "Loading…"
                : "No data available for the selected time range"}
          </TextMicro>
        </Flex>
      ) : (
        <Flex column gap={2}>
          <Flex gap={2}>
            {basicStats.map(stat => (
              <StatRow
                key={stat.key}
                label={stat.label}
                value={period.stats[stat.key]}
                change={period.changes?.[stat.key]}
                valueKey={stat.key}
                dimensionId={dimensionId}
                tab={tab}
                tooltip={stat.tooltip}
                prominent
              />
            ))}
          </Flex>

          {showAdvanced && (
            <Flex column gap={1} padding={[2, 0, 0]} border={{ side: "top", color: "separator" }}>
              {advancedStats.map(stat => (
                <StatRow
                  key={stat.key}
                  label={stat.label}
                  value={period.stats[stat.key]}
                  change={period.changes?.[stat.key]}
                  valueKey={stat.key}
                  dimensionId={dimensionId}
                  tab={tab}
                  tooltip={stat.tooltip}
                />
              ))}
              {showVolume && (
                <StatRow
                  label={volumeStat.label}
                  value={period.stats.volume}
                  change={period.changes?.volume}
                  valueKey="volume"
                  dimensionId={dimensionId}
                  tab={tab}
                  tooltip={volumeStat.tooltip}
                />
              )}
            </Flex>
          )}
        </Flex>
      )}
    </Flex>
  )
}

const Compare = () => {
  const chart = useChart()
  const { periods, dimensionId, mixedUnits, loading, error } = useData()
  const [showCustomForm, setShowCustomForm] = useState(false)
  const showAllStats = useAttributeValue("drawer.showAdvancedStats", false)
  const tab = useAttributeValue("drawer.tab", "window")
  const showVolume = hasSharedVolume(getComparedUnits(chart, useVisibleDimensionIds()))

  const addCustomPeriod = customPeriod => {
    const currentCustomPeriods = chart.getAttribute("customPeriods", [])
    chart.updateAttribute("customPeriods", [...currentCustomPeriods, customPeriod])
    setShowCustomForm(false)
  }

  if (error) {
    return (
      <Flex column gap={3}>
        <TextMicro color="error">Error: {error}</TextMicro>
      </Flex>
    )
  }

  return (
    <Flex column gap={3}>
      {mixedUnits && <TextSmall color="textDescription">{mixedUnitsNote}</TextSmall>}
      <GridContainer data-testid="comparison-grid">
        {periods.map(period => (
          <ComparisonCard
            key={period.id}
            period={period}
            dimensionId={dimensionId}
            loading={loading}
            showAdvanced={showAllStats}
            showVolume={showVolume}
            tab={tab}
          />
        ))}

        {!showCustomForm ? (
          <Flex
            column
            gap={2}
            padding={[3]}
            border={{ side: "all", type: "dashed" }}
            round
            alignItems="center"
            justifyContent="center"
            height={{ min: 36 }}
            data-testid="custom-period-card"
          >
            <TextSmall>Custom</TextSmall>
            <Tooltip content="Add a custom time period for comparison - Choose any specific date range to compare with the current view">
              <Button label="Select a timeframe" onClick={() => setShowCustomForm(true)} />
            </Tooltip>
          </Flex>
        ) : (
          <CustomPeriodForm onSubmit={addCustomPeriod} onCancel={() => setShowCustomForm(false)} />
        )}
      </GridContainer>
    </Flex>
  )
}

export default Compare
