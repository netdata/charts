import { useEffect, useMemo, useState } from "react"
import { Box, Flex, Icon, TextMicro, TextSmall } from "@netdata/netdata-ui"
import { useAttributeValue, useChart } from "@/components/provider"
import { DeltaPill } from "@/components/modern/table/columns"
import { SmallNumeral } from "@/components/modern/numerals"
import dimensionColors from "@/sdk/makeChart/theme/dimensionColors"
import SparklineCanvas from "../../correlate/sparklineCanvas"
import {
  getSparklineBatchAttributes,
  getSparklineBatchDimensions,
  getSparklineDataFetcher,
  useSparklineRange,
} from "../../correlate/sparklineData"
import { Explain } from "../explain"
import { formatChange, notAvailable, plural } from "../../format"
import { formatScore } from "./format"
import { changePosition } from "./summary"

export const valueColumnSize = 144

export const noBaselineHelp =
  "No change to show: this metric's average was 0 in the period before the window, so a percentage cannot be computed."

const dotSize = 6

export const useColors = () => {
  const chart = useChart()
  const theme = useAttributeValue("theme")

  return useMemo(() => {
    const index = chart.getThemeIndex()

    return {
      rise: dimensionColors[1][index],
      fall: dimensionColors[2][index],
      lines: [dimensionColors[1][index], dimensionColors[3][index], dimensionColors[6][index]],
      line: dimensionColors[11][index],
    }
  }, [chart, theme])
}

export const ScoreCell = ({ weight, hint }) => {
  const chart = useChart()

  return (
    <Flex column gap={0.5}>
      <SmallNumeral color="text">{formatScore(chart, weight)}%</SmallNumeral>
      {hint && <TextMicro color="textLite">{hint}</TextMicro>}
    </Flex>
  )
}

export const ChangePill = ({ item, testId }) => {
  const chart = useChart()

  return item.baselineAvg === 0 ? (
    <Explain content={noBaselineHelp}>
      <DeltaPill data-testid={testId}>{notAvailable}</DeltaPill>
    </Explain>
  ) : (
    <DeltaPill data-testid={testId}>{formatChange(chart, item.percentChange)}</DeltaPill>
  )
}

const Distribution = ({ children }) => {
  const chart = useChart()
  const { rise, fall } = useColors()
  const changes = children.map(child => child.percentChange)

  return (
    <Box
      position="relative"
      width={{ base: "100%", max: 28 }}
      height={dotSize / 4 + 0.5}
      role="img"
      aria-label={`${plural(changes.length, "change")} from ${formatChange(
        chart,
        Math.min(...changes)
      )} to ${formatChange(chart, Math.max(...changes))}`}
    >
      <Box
        background="borderSecondary"
        position="absolute"
        top="50%"
        left={0}
        right={0}
        height={0.25}
      />
      <Box
        background="textLite"
        position="absolute"
        top={0}
        bottom={0}
        width={0.25}
        left={`${changePosition(0)}%`}
      />
      {children.map(child => (
        <Box
          key={child.rowId}
          round
          position="absolute"
          top="1px"
          width={dotSize / 4}
          height={dotSize / 4}
          margin={[0, 0, 0, -dotSize / 8]}
          left={`${changePosition(child.percentChange)}%`}
          opacity={0.85}
          sx={{ background: child.percentChange >= 0 ? rise : fall }}
        />
      ))}
    </Box>
  )
}

export const ContextName = ({ row, item, summary }) => (
  <Flex alignItems="center" gap={1} width="100%">
    {row.getCanExpand() && (
      <Icon
        name={row.getIsExpanded() ? "chevron_down" : "chevron_right"}
        color="textDescription"
        size="small"
      />
    )}
    <Flex column gap={1} width={{ min: "0px" }}>
      <TextSmall strong whiteSpace="normal" wordBreak="break-word">
        {item.contextName}
      </TextSmall>
      <TextMicro color="textDescription">
        {plural(item.count, "dimension")} · {plural(summary.nodeCount, "node")}
      </TextMicro>
    </Flex>
  </Flex>
)

export const ContextChange = ({ summary }) => (
  <Flex column gap={1.5} width="100%">
    <Flex alignItems="center" gap={1}>
      <ChangePill
        item={summary.strongest || { baselineAvg: 0 }}
        testId="drawer-correlate-context-change"
      />
    </Flex>
    {summary.measurable.length > 0 && <Distribution>{summary.measurable}</Distribution>}
  </Flex>
)

const useLeaderSeries = (leaders, siblings) => {
  const chart = useChart()
  const range = useSparklineRange()
  const after = useAttributeValue("after")
  const before = useAttributeValue("before")
  const points = useAttributeValue("points")
  const renderedAt = useAttributeValue("renderedAt")
  const liveAnchor = useAttributeValue("liveAnchor")
  const aggregationMethod = useAttributeValue("correlate.aggregation", "average")
  const getData = useMemo(() => getSparklineDataFetcher(chart), [chart])
  const requests = useMemo(
    () =>
      leaders.map(leader => ({
        leader,
        attrs: getSparklineBatchAttributes(chart, getSparklineBatchDimensions(leader, siblings), {
          after: range.after ?? after,
          before: range.before ?? before,
          points,
          renderedAt,
          liveAnchor,
          aggregationMethod,
        }),
      })),
    [
      after,
      aggregationMethod,
      before,
      chart,
      leaders,
      liveAnchor,
      points,
      range,
      renderedAt,
      siblings,
    ]
  )
  const [loaded, setLoaded] = useState({ requests: null, series: {} })

  useEffect(() => {
    const controller = new AbortController()

    requests.forEach(({ leader, attrs }) =>
      getData(attrs, { signal: controller.signal })
        .then(seriesByDimension => {
          const values = seriesByDimension.get(leader.dimension)?.values
          if (!values) return

          setLoaded(previous => ({
            requests,
            series: {
              ...(previous.requests === requests ? previous.series : {}),
              [leader.rowId]: values,
            },
          }))
        })
        .catch(() => {})
    )

    return () => controller.abort()
  }, [getData, requests])

  return loaded.requests === requests ? loaded.series : {}
}

const NormalisedLine = ({ values, color }) => {
  const range = useMemo(() => {
    const finite = values.filter(Number.isFinite)
    return finite.length ? { min: Math.min(...finite), max: Math.max(...finite) } : undefined
  }, [values])

  return (
    <Box position="absolute" top={0} right={0} bottom={0} left={0}>
      <SparklineCanvas values={values} color={color} range={range} height={32} />
    </Box>
  )
}

export const ContextTrend = ({ item, summary }) => {
  const { lines } = useColors()
  const series = useLeaderSeries(summary.leaders, summary.siblings)

  return (
    <Flex alignItems="center" gap={1} width={{ min: "0px", base: "100%" }}>
      <Flex
        flex={false}
        basis={`${valueColumnSize}px`}
        width={`${valueColumnSize}px`}
        column
        gap={1}
        justifyContent="center"
      >
        <TextMicro color="textLite" whiteSpace="nowrap">
          top {summary.leaders.length} of {item.count}, scaled
        </TextMicro>
        <Flex gap={1}>
          {summary.leaders.map((leader, index) => (
            <Box
              key={leader.rowId}
              title={`${leader.dimensionName} · ${leader.nodeName}`}
              round={0.5}
              width={3.5}
              height={0.75}
              sx={{ background: lines[index] }}
            />
          ))}
        </Flex>
      </Flex>
      <Flex position="relative" flex basis={0} height={8} width={{ min: "0px" }}>
        {summary.leaders.map(
          (leader, index) =>
            series[leader.rowId] && (
              <NormalisedLine
                key={leader.rowId}
                values={series[leader.rowId]}
                color={lines[index]}
              />
            )
        )}
      </Flex>
    </Flex>
  )
}
