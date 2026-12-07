import { Flex, Text, TextMicro, TextSmall } from "@netdata/netdata-ui"
import useStatReading from "./useStatReading"
import TruncatedText from "@/components/tooltip/truncatedText"

const StatValue = ({ value, valueKey, dimensionId, prominent, justifyContent }) => {
  const { convertedValue, displayUnit } = useStatReading(value, valueKey, { dimensionId })
  const Value = prominent ? Text : TextSmall

  return (
    <Flex
      alignItems="end"
      gap={1}
      justifyContent={justifyContent}
      width={{ min: "0px" }}
      data-testid="comparison-stat-value"
    >
      <Value strong textAlign={justifyContent === "end" ? "right" : undefined} whiteSpace="nowrap">
        {convertedValue}
      </Value>
      {value != null && !!displayUnit && (
        <TruncatedText
          Component={TextMicro}
          color="textDescription"
          data-testid="comparison-stat-unit"
        >
          {displayUnit}
        </TruncatedText>
      )}
    </Flex>
  )
}

export default StatValue
