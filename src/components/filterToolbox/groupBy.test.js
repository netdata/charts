import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import { filterDropdownsPayload } from "../../../fixtures/filterDropdowns"
import GroupBy from "./groupBy"

describe("group by options", () => {
  it("adds the percentage of instance option once post aggregations are enabled", async () => {
    const { chart } = makeTestChart({
      attributes: { designFlavour: "default", showPostAggregations: false },
      mockData: filterDropdownsPayload,
    })
    chart.doneFetch(filterDropdownsPayload)
    await waitFor(() => expect(chart.getAttribute("loaded")).toBe(true))
    renderWithChart(<GroupBy />, { chart })

    await act(async () => chart.updateAttribute("showPostAggregations", true))
    fireEvent.click(screen.getAllByRole("button")[0])

    expect(screen.getByText("percentage of instance")).toBeInTheDocument()
  })
})
