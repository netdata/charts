import { act, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import { Line } from "@/components/line"
import useGroupedChart from "@/components/headlessChart/useGroupedChart"

const start = 1697644200
const barWidth = 60

// The OpenTelemetry logs histogram and the NetFlow time series send no grouped_by.
const makeHistogram = (labels, groupedBy) => ({
  view: {
    title: "Events distribution by body",
    after: start,
    before: start + 2 * barWidth,
    update_every: barWidth,
    units: "events",
    chart_type: "stackedBar",
    dimensions: {
      ...(groupedBy && { grouped_by: groupedBy }),
      ids: labels,
      names: labels,
      units: labels.map(() => "events"),
    },
  },
  result: {
    labels: ["time", ...labels],
    point: { value: 0, arp: 1, pa: 2 },
    data: [0, 1].map(row => [
      (start + row * barWidth) * 1000,
      ...labels.map((_, index) => [row + index + 1, 0, 0]),
    ]),
  },
})

const Groups = () => {
  const { groups } = useGroupedChart()
  return <div data-testid="groups">{JSON.stringify(groups.map(({ label }) => label))}</div>
}

const load = async (payload, component) => {
  const { chart } = makeTestChart({ mockData: payload })
  renderWithChart(component(chart), { chart })

  await act(() => chart.fetch())
  await waitFor(() => expect(chart.getAttribute("loaded")).toBe(true))

  return chart
}

describe("labels of a payload that is not grouped", () => {
  const orders = [[["X", "X, Y"]], [["X, Y", "X"]], [["X, Y, Z", "X", "X, Y"]]]

  it.each(orders)("draws %j without an error", async labels => {
    const chart = await load(makeHistogram(labels), chart => (
      <Line chart={chart} width="800px" height="300px" />
    ))

    expect(screen.queryByTestId("chartHeaderStatus-error")).not.toBeInTheDocument()
    expect(chart.getAttribute("error")).toBeNull()
    expect(chart.getPayload().data).toHaveLength(2)
    expect([...chart.getVisibleDimensionIds()].sort()).toEqual([...labels].sort())
  })

  it.each(orders)("keeps every label of %j whole in the tree", async labels => {
    const chart = await load(makeHistogram(labels), () => <Groups />)

    expect(chart.getPayload().tree).toEqual(Object.fromEntries(labels.map(id => [id, id])))
    expect(screen.getByTestId("groups")).toHaveTextContent(JSON.stringify(labels))
  })

  it("reads an empty grouped_by like a missing one", async () => {
    const chart = await load(makeHistogram(["X", "X, Y"], []), () => <Groups />)

    expect(chart.getAttribute("error")).toBeNull()
    expect(chart.getPayload().tree).toEqual({ X: "X", "X, Y": "X, Y" })
  })

  it("still splits the labels of a payload grouped by several fields", async () => {
    const labels = ["user,n1", "user,n2", "system,n1"]
    const chart = await load(makeHistogram(labels, ["dimension", "node"]), () => <Groups />)

    expect(chart.getPayload().tree).toEqual({
      user: { n1: "user,n1", n2: "user,n2" },
      system: { n1: "system,n1" },
    })
  })
})
