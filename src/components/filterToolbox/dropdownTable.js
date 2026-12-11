import { useEffect, useState, useMemo, useRef } from "react"
import styled from "styled-components"
import { Flex, TextSmall, Menu, Table, Button, getColor } from "@netdata/netdata-ui"
import { useAttributeValue, useIsModern } from "@/components/provider"
import deepEqual from "@/helpers/deepEqual"
import Label from "./label"
import { matchesRowLabel } from "./utils"
import Totals from "./totals"
import ModernDropdown, { getSelectedIds } from "./modern/dropdown"
import usePrefersReducedMotion from "@/components/helpers/usePrefersReducedMotion"

const Container = styled(Flex)`
  box-shadow: 0 18px 28px ${getColor("dropdownShadow")};
  list-style-type: none;
  border-radius: 2px;
  border: 1px solid ${getColor("borderSecondary")};
  * {
    box-sizing: border-box;
  }
`

export const meta = (row, cell, index) => ({
  cellStyles: {
    ...(row.depth > 0 && { backgroundOpacity: 0.4 }),
    ...(row.depth > 0 && index === 0 && { border: { side: "left", size: "4px" } }),
  },
  searchStyles: {
    autoFocus: true,
  },
})

const noop = () => {}

const defaultSortBy = [{ id: "contribution", desc: true }]

const defaultExpanded = {}
const defaultFilterSelectedCount = arr => arr

const Dropdown = ({
  getOptions,
  onItemClick,
  columns,
  sortBy,
  onSortByChange,
  expanded,
  onExpandedChange,
  tableMeta = meta,
  enableSubRowSelection,
  value,
  newValues,
  totals,
  emptyMessage,
  title,
  filterSelectedCount = defaultFilterSelectedCount,
  sidebar,
  totalSelected,
  ...rest
}) => {
  const items = useMemo(getOptions, [getOptions])
  const [rowSelection, setRowSelection] = useState(() => buildSelections(items, {}))

  useEffect(() => {
    const newSelections = buildSelections(items, {})
    setRowSelection(prev => (deepEqual(prev, newSelections) ? prev : newSelections))
  }, [])

  const hasChanges = useMemo(
    () => !!newValues && !deepEqual(getSelectedIds(value), getSelectedIds(newValues)),
    [value, newValues]
  )
  const newValuesCount = useMemo(
    () => (!newValues?.length ? 0 : filterSelectedCount(newValues).length),
    [newValues]
  )

  return (
    <Container
      role="listbox"
      background="modalTabsBackground"
      padding={[0]}
      margin={[1, 0]}
      column
      tabindex="-1"
      flex
      {...rest}
    >
      <Flex overflow="hidden">
        <Table
          title={title}
          enableResizing
          enableSorting
          enableSelection
          dataColumns={columns}
          data={items}
          onRowSelected={onItemClick}
          onSearch={noop}
          globalFilterFn={matchesRowLabel}
          meta={tableMeta}
          sortBy={sortBy}
          rowSelection={rowSelection}
          onSortingChange={onSortByChange}
          expanded={expanded}
          onExpandedChange={onExpandedChange}
          enableSubRowSelection={enableSubRowSelection}
          width={{ base: 250, max: "80vw" }}
          // bulkActions={bulkActions}
          // rowActions={rowActions}
        />
        {sidebar}
      </Flex>

      <Flex
        padding={[2]}
        justifyContent="between"
        alignItems="center"
        border={{ side: "top", color: "borderSecondary" }}
      >
        <Flex gap={1} alignItems="center">
          <TextSmall color="textLite">
            Selected <TextSmall strong>{newValuesCount}</TextSmall> of{" "}
            <TextSmall strong>{(totals?.sl || 0) + (totals?.ex || 0) || items.length}</TextSmall>
          </TextSmall>
          <Button
            padding={[0]}
            flavour="borderless"
            width="auto"
            height="auto"
            cursor="pointer"
            color="primary"
            onClick={() => {
              setRowSelection({})
              onItemClick([])
            }}
            disabled={!newValues?.length && !value.length}
            label="clear"
            small
          />
          <Button
            padding={[0]}
            flavour="borderless"
            width="auto"
            height="auto"
            cursor="pointer"
            color="primary"
            onClick={() => {
              setRowSelection({ ...rowSelection })
              onItemClick(value)
            }}
            disabled={!hasChanges}
            label="reset"
            small
          />
          {!newValues?.length && !!emptyMessage && (
            <TextSmall color="warningText">{emptyMessage}</TextSmall>
          )}
        </Flex>
        {totals && <Totals selected={value} totalSelected={totalSelected} {...totals} />}
      </Flex>
    </Container>
  )
}

const buildSelections = (options, result, parentIndex) =>
  options.reduce((h, dim, index) => {
    if (typeof parentIndex !== "undefined") index = `${parentIndex}.${index}`

    if (dim.selected) h[index] = true

    if (dim.children) buildSelections(dim.children, h, index)

    return h
  }, result)

const DropdownTable = ({
  label,
  labelProps,
  onChange,
  getOptions,
  secondaryLabel,
  tooltipProps,
  value,
  columns,
  sortBy = defaultSortBy,
  onSortByChange,
  expanded = defaultExpanded,
  onExpandedChange,
  tableMeta,
  enableSubRowSelection,
  totals,
  emptyMessage,
  resourceName,
  title,
  filterSelectedCount,
  sidebar,
  totalSelected,
  onOpen,
  tableWidth,
  ...rest
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [newValues, setNewValues] = useState()
  const newValuesRef = useRef()

  useEffect(() => {
    if (isOpen || !newValues) return

    newValuesRef.current = null
    onChange(newValues)
  }, [isOpen])

  useEffect(() => {
    return () => newValuesRef.current && onChange(newValuesRef.current)
  }, [])

  const id = useAttributeValue("id")
  const isModern = useIsModern()
  const reducedMotion = usePrefersReducedMotion()

  return (
    <Menu
      animation={isModern && !reducedMotion}
      onChange={values => {
        newValuesRef.current = values
        setNewValues(values)
      }}
      hasSearch={false}
      closeOnClick={false}
      Dropdown={isModern ? ModernDropdown : Dropdown}
      dropProps={{
        align: { top: "bottom", left: "left" },
        "data-toolbox": id,
        keepHorizontal: true,
        stretch: null,
        zIndex: 100,
      }}
      dropdownProps={{
        height: { max: "60vh" },
        width: "100%",
        overflow: "auto",
        columns,
        getOptions,
        sortBy,
        onSortByChange,
        expanded,
        onExpandedChange,
        tableMeta,
        enableSubRowSelection,
        value,
        totals,
        newValues,
        emptyMessage,
        title,
        filterSelectedCount,
        sidebar,
        totalSelected,
        ...(isModern && { resourceName, defaultMeta: meta, tableWidth }),
      }}
      value={value}
      onOpen={() => {
        setIsOpen(true)
        onOpen?.()
      }}
      onClose={() => setIsOpen(false)}
      {...rest}
    >
      <Label
        data-value={value.join("|") || `${resourceName} all-selected`}
        secondaryLabel={secondaryLabel}
        label={
          label || (
            <Totals
              selected={value}
              totalSelected={totalSelected}
              {...totals}
              resourceName={resourceName}
              teaser
            />
          )
        }
        title={tooltipProps.heading}
        tooltipProps={tooltipProps}
        {...labelProps}
      />
    </Menu>
  )
}

export default DropdownTable
