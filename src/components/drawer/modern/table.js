import styled from "styled-components"
import { downloadCsvAction } from "@netdata/netdata-ui"
import { ModernTable, modernTableProps } from "@/components/modern/table"
import { numerals } from "@/components/modern/numerals"

const DrawerTable = styled(ModernTable).attrs({ ...modernTableProps, bordered: false })`
  [data-testid^="netdata-table-row"] {
    ${numerals}
  }
`

export const makeCsvBulkActions = (chart, { suffix, prepare } = {}) => {
  const name =
    chart.getAttribute("name") || chart.getAttribute("contextScope").join("-").replace(".", "_")
  const download = downloadCsvAction(suffix ? `${name}-${suffix}` : name)

  return {
    download: {
      handleAction: prepare
        ? async (...args) => {
            await prepare(...args)
            download(...args)
          }
        : download,
      tooltipText: "Download as CSV",
      alwaysEnabled: true,
    },
  }
}

export default DrawerTable
