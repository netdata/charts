import { act, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart } from "@jest/testUtilities"
import HostLabelsFilter from "./hostLabelsFilter"

const nodesById = {
  a: { labels: { os: "linux" } },
  b: { labels: { os: "windows" } },
}

describe("host labels filter", () => {
  it("lists labels of nodes added after the first render", async () => {
    const { chart } = renderWithChart(<HostLabelsFilter nodesById={nodesById} />, {
      attributes: { nodes: { a: {} }, selectedNodeLabelsFilter: [] },
    })

    expect(screen.queryByText("windows")).not.toBeInTheDocument()

    await act(async () => chart.updateAttribute("nodes", { a: {}, b: {} }))

    expect(screen.getByText("windows")).toBeInTheDocument()
  })
})
