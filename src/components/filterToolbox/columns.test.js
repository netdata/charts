import { render } from "@testing-library/react"
import { ThemeProvider } from "styled-components"
import { DefaultTheme } from "@netdata/netdata-ui"
import { instancesColumn } from "./columns"

describe("query counts cell", () => {
  it("does not render a NaN width when the totals are zero", () => {
    const Cell = instancesColumn().cell

    const { container } = render(
      <ThemeProvider theme={DefaultTheme}>
        <Cell
          getValue={() => 0}
          row={{ original: { info: { is: { qr: 0, sl: 0, ex: 0 } } } }}
          column={{}}
        />
      </ThemeProvider>
    )

    expect(container.innerHTML).not.toMatch(/NaN|Infinity/)
  })
})
