import { makeTestChart } from "@jest/testUtilities"

describe("highlight navigation", () => {
  it("preserves the chart's paused window when the dashboard is live", () => {
    const { sdk, chart } = makeTestChart({ attributes: { navigation: "highlight" } })
    const pausedWindow = { after: 1617946860, before: 1617947340 }
    const range = [1617946980, 1617947100]
    chart.updateAttributes(pausedWindow)

    sdk.trigger("highlightStart", chart)
    sdk.trigger("highlightEnd", chart, range)

    expect(chart.getAttributes()).toMatchObject(pausedWindow)
    expect(sdk.getRoot().getAttribute("after")).toBe(-900)
    expect(chart.getAttribute("overlays").highlight.range).toEqual(range)
    expect(sdk.getRoot().getAttribute("overlays").highlight.range).toEqual(range)
  })

  it("freezes a live chart at its current duration and preserves paused peer windows", () => {
    const { sdk, chart } = makeTestChart({ attributes: { navigation: "highlight" } })
    const liveAfter = -300
    const peer = sdk.makeChart()
    sdk.appendChild(peer)
    const peerWindow = { after: 1617946860, before: 1617947340 }
    peer.updateAttributes(peerWindow)
    chart.updateAttribute("after", liveAfter)
    const now = Math.floor(Date.now() / 1000)

    sdk.trigger("highlightStart", chart)
    sdk.trigger("highlightEnd", chart, [now - 90, now - 60])

    const { after, before } = chart.getAttributes()
    expect(before).toBeGreaterThanOrEqual(now)
    expect(before - after).toBe(-liveAfter)
    expect(peer.getAttributes()).toMatchObject(peerWindow)
  })

  it("declares the range marking attributes with inert defaults", () => {
    const { chart } = makeTestChart()

    expect(chart.getAttribute("markRange")).toBe(false)
    expect(chart.getAttribute("rangeActions")).toBe(null)
  })
})

describe("markRange", () => {
  it("applies the highlight to synced charts whatever the navigation is", () => {
    const { sdk, chart } = makeTestChart({ attributes: { navigation: "pan" } })
    const peer = sdk.makeChart()
    sdk.appendChild(peer)
    const unsynced = sdk.makeChart({ attributes: { syncHighlight: false } })
    sdk.appendChild(unsynced)
    const range = [100, 160]
    chart.updateAttributes({ after: 90, before: 200 })
    peer.updateAttributes({ after: 90, before: 200 })

    chart.markRange(range)

    const { after, before } = chart.getAttributes()
    const expected = { range, type: "highlight", moveX: { after, before } }
    expect(chart.getAttribute("overlays").highlight).toEqual(expected)
    expect(peer.getAttribute("overlays").highlight).toMatchObject({ range, type: "highlight" })
    expect(unsynced.getAttribute("overlays").highlight).toBeUndefined()
  })

  it("freezes a live chart to an absolute window", () => {
    const { chart } = makeTestChart()
    chart.updateAttribute("after", -900)
    const now = Math.floor(Date.now() / 1000)

    chart.markRange([now - 90, now - 60])

    const { after, before } = chart.getAttributes()
    expect(after).toBeGreaterThan(0)
    expect(before - after).toBe(900)
  })

  it("removes only the highlight overlay when cleared", () => {
    const { chart } = makeTestChart()
    chart.updateAttribute("overlays", { alarm: { type: "alarm" } })
    chart.markRange([100, 160])

    chart.markRange(null)

    expect(chart.getAttribute("overlays")).toEqual({ alarm: { type: "alarm" } })
  })
})
