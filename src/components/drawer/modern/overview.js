import { useMemo } from "react"
import { useTheme } from "styled-components"
import { Button, Flex, TextSmall, getColor } from "@netdata/netdata-ui"
import {
  useAttributeValue,
  useChart,
  usePayload,
  useVisibleDimensionIds,
} from "@/components/provider"
import { formatReadout } from "@/components/modern/format"
import { SmallNumeral } from "@/components/modern/numerals"
import { DeltaPill } from "@/components/modern/table/columns"
import Meter from "@/components/modern/table/meter"
import useCompareData, { mixedUnitsNote } from "../compare/useData"
import useDrillDownData from "../drillDown/useData"
import useCorrelateData from "../correlate/useData"
import { actions, tabs } from "../constants"
import { Bones, Cell, Figure, Findings, Note, Row, actionProps } from "./parts"
import Explain, { definitions } from "./explain"
import {
  formatAnomalyRate,
  formatChange,
  formatClock,
  formatMagnitude,
  formatShare,
  isLevel,
  plural,
  pluralise,
} from "../format"
import { getWindowRange, selectRange } from "./selection"
import {
  getChanges,
  getPeakTarget,
  getRangeAround,
  getTopContributors,
  contributorsMixUnits,
  getTopRelated,
} from "./summary"

const useOpen = action => {
  const chart = useChart()
  return () => chart.updateAttribute("drawer.action", action)
}

const useChangeExplanation = dimensionId => {
  const chart = useChart()

  return ({ label, now, then }) => {
    const reading = value => formatReadout(chart, value, { dimensionId, withUnit: true })

    return `${definitions.change(label.toLowerCase())} Now ${reading(now)} vs ${reading(then)} then.`
  }
}

const getEmptyChangeNote = ({ mixedUnits, failed }) =>
  mixedUnits
    ? mixedUnitsNote
    : failed
      ? "Couldn't load earlier periods."
      : "No earlier data to compare this window with."

const ChangeCell = ({ changes, dimensionId, mixedUnits, failed, loading }) => {
  const chart = useChart()
  const open = useOpen(actions.compare)
  const explain = useChangeExplanation(dimensionId)
  const [latest, ...rest] = changes
  const reading = value => formatReadout(chart, value, { dimensionId, withUnit: true })

  return (
    <Cell
      title={
        <Explain
          content={definitions.change(latest ? latest.label.toLowerCase() : "an earlier period")}
        >
          Change in the total
        </Explain>
      }
      data-testid="drawer-overview-change"
      action={<Button {...actionProps} label="Compare periods" onClick={open} />}
    >
      {!latest && loading && <Bones />}
      {!latest && !loading && <Note>{getEmptyChangeNote({ mixedUnits, failed })}</Note>}
      {!!latest && (
        <>
          <Flex alignItems="baseline" gap={1.5} flexWrap>
            <Explain content={explain(latest)}>
              <Figure>{formatChange(chart, latest.percent)}</Figure>
            </Explain>
            <TextSmall color="textLite">{`vs ${latest.label.toLowerCase()}`}</TextSmall>
          </Flex>
          <Note>{`${reading(latest.now)} now · ${reading(latest.then)} then`}</Note>
        </>
      )}
      {rest.map(change => (
        <Row key={change.id} justifyContent="between">
          <TextSmall color="textDescription" truncate>
            {`vs ${change.label.toLowerCase()}`}
          </TextSmall>
          <Explain content={explain(change)}>
            <DeltaPill>{formatChange(chart, change.percent)}</DeltaPill>
          </Explain>
        </Row>
      ))}
    </Cell>
  )
}

const clampRange = (range, limit) =>
  limit ? [Math.max(range[0], limit[0]), Math.min(range[1], limit[1])] : range

export const PeakCell = ({ range, scope }) => {
  const chart = useChart()
  const payload = usePayload()
  const visibleDimensionIds = useVisibleDimensionIds()
  const abs = useAttributeValue("abs")

  const { anomaly, peak } = useMemo(
    () => getPeakTarget(chart, range),
    [chart, payload, range?.[0], range?.[1], visibleDimensionIds, abs]
  )
  const target = anomaly || peak

  const jump = () => selectRange(chart, clampRange(getRangeAround(chart, target.timestamp), range))
  const clock = timestamp => formatClock(chart, timestamp / 1000, range || getWindowRange(chart))

  return (
    <Cell
      title={
        anomaly ? (
          <Explain content={definitions.anomalyPeak}>Anomalies</Explain>
        ) : (
          <Explain content={definitions.peak}>Highest single dimension</Explain>
        )
      }
      data-testid="drawer-overview-peak"
      action={
        <Button {...actionProps} label="Jump to the peak" disabled={!target} onClick={jump} />
      }
    >
      {!target && <Note>{`No data in this ${scope} yet.`}</Note>}
      {!!anomaly && (
        <>
          <Flex alignItems="baseline" gap={1.5} flexWrap>
            <Explain content={definitions.anomalyPeak}>
              <Figure>{`${formatAnomalyRate(chart, anomaly.rate)}%`}</Figure>
            </Explain>
            <TextSmall color="textLite">{`peak at ${clock(anomaly.timestamp)}`}</TextSmall>
          </Flex>
          <Note>{`${plural(anomaly.periods, "anomalous period")} in this ${scope}`}</Note>
        </>
      )}
      {!anomaly && !!peak && (
        <>
          <Flex alignItems="baseline" gap={1.5} flexWrap>
            <Explain content={definitions.peak}>
              <Figure>
                {formatReadout(chart, peak.value, { dimensionId: peak.id, withUnit: true })}
              </Figure>
            </Explain>
            <TextSmall color="textLite">{`at ${clock(peak.timestamp)}`}</TextSmall>
          </Flex>
          <Note>{`Reached by ${chart.getDimensionName(peak.id)}. No anomalies in this ${scope}.`}</Note>
        </>
      )}
    </Cell>
  )
}

const mixedUnitContributorsNote =
  "These items have different units, so their shares can't be compared."

const getEmptyContributorsNote = ({ error, mixedUnits }) =>
  mixedUnits
    ? mixedUnitContributorsNote
    : error
      ? "The breakdown did not load."
      : "Nothing to break this window down by."

const ContributorsCell = ({ contributors, mixedUnits, loading, error }) => {
  const chart = useChart()
  const open = useOpen(actions.drillDown)
  const primary = getColor("primary")({ theme: useTheme() })

  return (
    <Cell
      title={
        <Explain content={definitions.share}>
          {contributors[0]?.level
            ? `Top contributors by ${contributors[0].level}`
            : "Top contributors"}
        </Explain>
      }
      data-testid="drawer-overview-contributors"
      action={<Button {...actionProps} label="Drill down" onClick={open} />}
    >
      {!contributors.length && loading && <Bones />}
      {!contributors.length && !loading && (
        <Note>{getEmptyContributorsNote({ error, mixedUnits })}</Note>
      )}
      {contributors.map(({ id, label, share }) => (
        <Row key={id} justifyContent="between">
          <TextSmall color="text" truncate>
            {label}
          </TextSmall>
          <Flex alignItems="center" gap={2} flex={false}>
            <Meter value={share} color={primary} />
            <Explain content={definitions.share}>
              <SmallNumeral color="textLite">{`${formatShare(chart, share)}%`}</SmallNumeral>
            </Explain>
          </Flex>
        </Row>
      ))}
    </Cell>
  )
}

const relatedTitle = <Explain content={definitions.changedMost}>Changed the most</Explain>

const RelatedRequest = () => {
  const chart = useChart()
  const request = () => chart.updateAttribute("correlate.requested", true)

  return (
    <Cell
      title={relatedTitle}
      data-testid="drawer-overview-related"
      action={<Button {...actionProps} label="Find metrics that changed" onClick={request} />}
    >
      <Note>Scan every metric for the ones that changed the most in this window.</Note>
    </Cell>
  )
}

export const RelatedResults = () => {
  const chart = useChart()
  const open = useOpen(actions.correlate)
  const { data, loading, error } = useCorrelateData()
  const related = getTopRelated(data)

  return (
    <Cell
      title={relatedTitle}
      data-testid="drawer-overview-related"
      action={<Button {...actionProps} label="See all" onClick={open} />}
    >
      {!related.length && loading && <Bones />}
      {!related.length && !loading && (
        <Note>
          {error ? "Correlations did not load." : "No metric changed noticeably in this window."}
        </Note>
      )}
      {related.map(({ context, label, percentChange }) => (
        <Row key={context} justifyContent="between">
          <TextSmall color="text" truncate>
            {label}
          </TextSmall>
          <Explain content={definitions.correlationChange}>
            <SmallNumeral color="textLite">{formatChange(chart, percentChange)}</SmallNumeral>
          </Explain>
        </Row>
      ))}
    </Cell>
  )
}

const ChangeSentence = ({ change, dimensionId }) => {
  const chart = useChart()
  const explain = useChangeExplanation(dimensionId)
  const label = change.label.toLowerCase()

  if (isLevel(chart, change.percent))
    return <span>{`The total across dimensions is level with ${label}. `}</span>

  return (
    <>
      <span>The total across dimensions averages </span>
      <Explain content={explain(change)}>
        {`${formatMagnitude(chart, change.percent)} ${change.percent > 0 ? "higher" : "lower"}`}
      </Explain>
      <span>{` than ${label}. `}</span>
    </>
  )
}

const ShareSentence = ({ contributor, scope }) => {
  const chart = useChart()

  return (
    <>
      <span>{`${contributor.label} is `}</span>
      <Explain content={definitions.share}>{`${formatShare(chart, contributor.share)}%`}</Explain>
      <span>
        {` of the total across ${pluralise(contributor.level || "item")} in this ${scope}.`}
      </span>
    </>
  )
}

const Headline = ({ changes: [change], dimensionId, contributors: [first, second], scope }) => {
  const showsChange = !!change && change.percent !== null
  const showsShare = !!first && !!second
  if (!showsChange && !showsShare) return null

  return (
    <Flex padding={[2, 4]} border={{ side: "bottom", color: "borderSecondary" }}>
      <TextSmall color="text">
        {showsChange && <ChangeSentence change={change} dimensionId={dimensionId} />}
        {showsShare && <ShareSentence contributor={first} scope={scope} />}
      </TextSmall>
    </Flex>
  )
}

const RelatedCell = () =>
  useAttributeValue("correlate.requested", false) ? <RelatedResults /> : <RelatedRequest />

const Overview = () => {
  const chart = useChart()
  const compare = useCompareData()
  const drillDown = useDrillDownData()

  const changes = getChanges(compare.periods)
  const contributors = getTopContributors(
    drillDown.hierarchicalData,
    undefined,
    drillDown.groupedBy,
    chart
  )
  const tab = useAttributeValue("drawer.tab")
  const selection = useAttributeValue("overlays")?.highlight?.range
  const onSelection = tab === tabs.selectedArea && !!selection
  const scope = onSelection ? "selection" : "window"

  return (
    <Flex column data-testid="drawer-overview">
      <Headline
        changes={changes}
        dimensionId={compare.dimensionId}
        contributors={contributors}
        scope={scope}
      />
      <Findings>
        <ChangeCell
          changes={changes}
          dimensionId={compare.dimensionId}
          mixedUnits={compare.mixedUnits}
          failed={!!compare.error || compare.periods.some(({ isBase, error }) => !isBase && error)}
          loading={compare.loading}
        />
        <PeakCell range={onSelection ? selection : null} scope={scope} />
        <ContributorsCell
          contributors={contributors}
          mixedUnits={contributorsMixUnits(drillDown.hierarchicalData, chart)}
          loading={drillDown.loading}
          error={drillDown.error}
        />
        <RelatedCell />
      </Findings>
    </Flex>
  )
}

export default Overview
