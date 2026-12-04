import { Button, Flex, TextInput } from "@netdata/netdata-ui"
import { Cell, Note, actionProps } from "../parts"
import useCustomPeriodForm from "../../compare/useCustomPeriodForm"

const fieldColumn = { flex: true, basis: 0, width: { min: "0px" } }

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
    <Cell
      title={initialValues ? "Edit period" : "Add a period"}
      data-testid="comparison-period-form"
      action={
        <Flex gap={2} alignItems="center" flexWrap>
          <Button
            {...actionProps}
            compact
            label={initialValues ? "Update" : "Add"}
            disabled={!hasOffset}
            onClick={handleAdd}
          />
          <Button {...actionProps} compact label="Cancel" onClick={onCancel} />
        </Flex>
      }
    >
      <TextInput
        label="Label"
        size="small"
        value={label}
        onChange={e => setLabel(e.target.value)}
        placeholder="e.g. 3 days ago"
      />

      <Flex gap={2}>
        <TextInput
          label="Days"
          size="small"
          type="number"
          value={offsetDays}
          onChange={e => setOffsetDays(e.target.value)}
          min="0"
          containerStyles={fieldColumn}
        />
        <TextInput
          label="Hours"
          size="small"
          type="number"
          value={offsetHours}
          onChange={e => setOffsetHours(e.target.value)}
          min="0"
          max="23"
          containerStyles={fieldColumn}
        />
      </Flex>

      {!hasOffset && <Note data-testid="customPeriod-hint">Set an offset of at least 1 hour.</Note>}
    </Cell>
  )
}

export default CustomPeriodForm
