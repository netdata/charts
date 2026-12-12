import { memo } from "react"
import { Flex, TextNano } from "@netdata/netdata-ui"
import Correlation, { Period } from "./correlation"
import RangeBar from "./rangeBar"
import { StyledHighlight, Divider } from "./surface"
import { useAttributeValue } from "@/components/provider"

export { Divider }

const HighlightPeriod = memo(props => {
  return (
    <Flex column gap={[0.5]}>
      <TextNano strong textTransform="uppercase" color="textLite">
        Range
      </TextNano>
      <Period {...props} />
    </Flex>
  )
})

const FocusedHighlight = ({ id, correlationProps }) => {
  const hasCorrelation = useAttributeValue("hasCorrelation")
  const focused = useAttributeValue("focused")

  if (!focused) return null

  return (
    <StyledHighlight>
      <HighlightPeriod id={id} />
      {hasCorrelation ? (
        <>
          <Divider />
          <Correlation id={id} {...correlationProps} />
        </>
      ) : null}
    </StyledHighlight>
  )
}

const Highlight = ({ id, uiName, correlationProps }) => {
  const rangeActions = useAttributeValue("rangeActions")

  if (typeof rangeActions === "function")
    return <RangeBar id={id} uiName={uiName} rangeActions={rangeActions} />

  return <FocusedHighlight id={id} correlationProps={correlationProps} />
}

export default memo(Highlight)
