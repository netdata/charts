import { screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import { Box } from "@netdata/netdata-ui"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import CorrelationTable from "./table"

const makeData = (reads, contextNames = {}) => {
  const dimension = (context, name, weight) => ({
    rowId: `node|${context}|${name}`,
    kind: "dimension",
    context,
    contextName: contextNames[context] || context,
    nodeId: "n1",
    nodeName: "node",
    dimensionName: name,
    baselineAvg: 5,
    percentChange: 10,
    get correlationWeight() {
      reads.count += 1
      return weight
    },
  })

  return ["app.switches", "mem.faults"].map(context => ({
    rowId: context,
    kind: "context",
    context,
    contextName: contextNames[context] || context,
    count: 2,
    children: [dimension(context, "used", 0.01), dimension(context, "free", 0.02)],
  }))
}

const rankingReads = async attributes => {
  const reads = { count: 0 }
  const { chart } = makeTestChart({ attributes: { designFlavour: "modern", ...attributes } })

  renderWithChart(
    <Box height="400px">
      <CorrelationTable data={makeData(reads)} />
    </Box>,
    { chart }
  )
  await screen.findByTestId("drawer-correlate-summary")

  return reads.count
}

describe("Modern correlate table", () => {
  it("builds no ranked rows while showing the context view", async () => {
    expect(await rankingReads({})).toBe(0)
  })

  it("builds the ranked rows when the ranked view is open", async () => {
    expect(await rankingReads({ correlate: { view: "ranked" } })).toBeGreaterThan(0)
  })

  it("builds no search rows until there is a search query", async () => {
    expect(await rankingReads({ correlate: { view: "context", search: "" } })).toBe(0)
  })

  it("builds the search rows once a query is typed", async () => {
    expect(await rankingReads({ correlate: { view: "context", search: "used" } })).toBeGreaterThan(
      0
    )
  })

  it("counts each dimension once when a context name matches the search", async () => {
    const { chart } = makeTestChart({
      attributes: { designFlavour: "modern", correlate: { view: "context", search: "mem.faults" } },
    })

    renderWithChart(
      <Box height="400px">
        <CorrelationTable data={makeData({ count: 0 })} />
      </Box>,
      { chart }
    )

    expect(await screen.findByTestId("drawer-correlate-summary")).toHaveTextContent(
      "2 dimensions across 1 context"
    )
  })

  it.each([
    ["context", "Context switches"],
    ["ranked", "Context switches"],
    ["context", "app.switches"],
    ["ranked", "app.switches"],
  ])("finds a context in the %s view by %s", async (view, search) => {
    const { chart } = makeTestChart({
      attributes: {
        designFlavour: "modern",
        correlate: { view, search },
      },
    })

    renderWithChart(
      <Box height="400px">
        <CorrelationTable data={makeData({ count: 0 }, { "app.switches": "Context switches" })} />
      </Box>,
      { chart }
    )

    expect(await screen.findByTestId("drawer-correlate-summary")).toHaveTextContent(
      "2 dimensions across 1 context"
    )
  })

  it("renders the summary as one text node", async () => {
    const { chart } = makeTestChart({ attributes: { designFlavour: "modern" } })

    renderWithChart(
      <Box height="400px">
        <CorrelationTable data={makeData({ count: 0 })} />
      </Box>,
      { chart }
    )

    const summary = await screen.findByTestId("drawer-correlate-summary")

    expect(summary).toHaveTextContent("4 dimensions across 2 contexts")
    expect(summary.childNodes).toHaveLength(1)
  })
})
