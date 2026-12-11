import styled from "styled-components"
import { downloadCsvAction } from "@netdata/netdata-ui"
import { ModernTable, modernTableProps } from "@/components/modern/table"
import { numerals } from "@/components/modern/numerals"

const DrawerTable = styled(ModernTable).attrs({ ...modernTableProps, bordered: false })`
  [data-testid^="netdata-table-row"] {
    ${numerals}
  }
`

export const getCsvName = (chart, suffix) => {
  const name =
    chart.getAttribute("name") || chart.getAttribute("contextScope").join("-").replace(/\./g, "_")

  return suffix ? `${name}-${suffix}` : name
}

export const makeCsvBulkActions = (
  chart,
  { suffix, prepare, downloadCsv = downloadCsvAction } = {}
) => {
  const download = downloadCsv(getCsvName(chart, suffix))

  return {
    download: {
      handleAction: prepare
        ? async (...args) => {
            await prepare(...args)
            return download(...args)
          }
        : download,
      tooltipText: "Download as CSV",
      alwaysEnabled: true,
    },
  }
}

export default DrawerTable
