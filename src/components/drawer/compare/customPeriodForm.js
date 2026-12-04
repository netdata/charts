import styled from "styled-components"
import { Flex, TextSmall, TextMicro, Button, getColor } from "@netdata/netdata-ui"
import useCustomPeriodForm from "./useCustomPeriodForm"

const Field = styled.input`
  padding: 4px;
  font-size: 12px;
  border: 1px solid ${getColor("inputBorder")};
  border-radius: 4px;
  background-color: ${getColor("inputBg")};
  color: ${getColor("text")};
`

const CustomPeriodForm = ({ onSubmit, onCancel, initialValues }) => {
  const {
    label,
    setLabel,
    offsetDays,
    setOffsetDays,
    offsetHours,
    setOffsetHours,
    hasOffset,
    handleAdd,
  } = useCustomPeriodForm({ onSubmit, initialValues })

  return (
    <Flex
      column
      gap={2}
      padding={[3]}
      border="all"
      round
      width={{ min: "200px" }}
      background="dropdown"
    >
      <TextSmall strong>Add Custom Period</TextSmall>

      <Flex column gap={1}>
        <TextMicro>Label</TextMicro>
        <Field
          type="text"
          value={label}
          onChange={e => setLabel(e.target.value)}
          placeholder="e.g. 3 days ago"
        />
      </Flex>

      <Flex gap={2}>
        <Flex column gap={1} flex={1}>
          <TextMicro>Days</TextMicro>
          <Field
            type="number"
            value={offsetDays}
            onChange={e => setOffsetDays(e.target.value)}
            min="0"
          />
        </Flex>
        <Flex column gap={1} flex={1}>
          <TextMicro>Hours</TextMicro>
          <Field
            type="number"
            value={offsetHours}
            onChange={e => setOffsetHours(e.target.value)}
            min="0"
            max="23"
          />
        </Flex>
      </Flex>

      <Flex gap={2} alignItems="center">
        <Button
          tiny
          label={initialValues ? "Update" : "Add"}
          onClick={handleAdd}
          disabled={!hasOffset}
        />
        <Button tiny label="Cancel" onClick={onCancel} />
        {!hasOffset && (
          <TextMicro color="textDescription" data-testid="customPeriod-hint">
            Set an offset of at least 1 hour
          </TextMicro>
        )}
      </Flex>
    </Flex>
  )
}

export default CustomPeriodForm
