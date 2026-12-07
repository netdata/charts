import { Flex, TextMicro } from "@netdata/netdata-ui"
import { SmallNumeral } from "@/components/modern/numerals"
import useStatReading from "../../compare/useStatReading"
import TruncatedText from "@/components/tooltip/truncatedText"

const StatValue = ({ value, valueKey, dimensionId, prominent, justifyContent }) => {
  const { convertedValue, displayUnit } = useStatReading(value, valueKey, { dimensionId })
  return (
    <Flex
      alignItems="baseline"
      gap={1}
      justifyContent={justifyContent}
      width={{ min: "0px" }}
      data-testid="comparison-stat-value"
    >
      <SmallNumeral
        strong
        color="text"
        fontSize={prominent ? "14px" : undefined}
        textAlign={justifyContent === "end" ? "right" : undefined}
        whiteSpace="nowrap"
      >
        {convertedValue}
      </SmallNumeral>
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
