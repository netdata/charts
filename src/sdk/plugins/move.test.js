import { makeTestChart } from "@jest/testUtilities"
import movePlugin from "./move"

describe("move plugin", () => {
  let sdk, chart, mockNode

  beforeEach(() => {
    const { sdk: testSdk, chart: testChart } = makeTestChart({
      attributes: { autoPlay: false },
    })

    chart = testChart
    sdk = testSdk

    mockNode = {
      updateAttributes: jest.fn(),
      updateAttribute: jest.fn(),
      getAttribute: jest.fn(() => true),
      setAttributes: jest.fn(),
      getAttributes: jest.fn(() => ({
        after: 0,
        hovering: false,
        active: true,
        loaded: true,
        fetchStartedAt: null,
      })),
      getRoot: jest.fn(() => ({
        getAttribute: jest.fn(() => false),
      })),
      lastFetch: [0, 0],
      getDateWindow: jest.fn(() => [0, 0]),
    }

    chart.getApplicableNodes = jest.fn(() => [mockNode])
    chart.updateStaticValueRange = jest.fn()
    chart.resetStaticValueRange = jest.fn()
    chart.moveX = jest.fn()
    chart.onAttributeChange = jest.fn(() => jest.fn())

    jest.spyOn(Date, "now").mockReturnValue(2000000)
  })

  afterEach(() => {
    Date.now.mockRestore()
  })

  it("handles moveX events", () => {
    movePlugin(sdk)

    sdk.trigger("moveX", chart, 1000, 2000)

    expect(mockNode.updateAttributes).toHaveBeenCalledWith({
      after: 1000,
      before: 2000,
    })
  })

  it("handles negative after values in moveX", () => {
    movePlugin(sdk)

    sdk.trigger("moveX", chart, -300, 0)

    expect(mockNode.updateAttributes).toHaveBeenCalledWith({
      after: -300,
      before: 0,
      liveAfter: -300,
    })
  })

  it("adjusts for autoPlay when before is in future", () => {
    chart.getAttribute = jest.fn(() => true)
    movePlugin(sdk)

    sdk.trigger("moveX", chart, 1000, 3000)

    expect(mockNode.updateAttributes).toHaveBeenCalledWith({
      after: -1999,
      before: 0,
      liveAfter: -1999,
    })
  })

  it("handles moveY events", () => {
    movePlugin(sdk)

    sdk.trigger("moveY", chart, 10, 100)

    expect(chart.updateStaticValueRange).toHaveBeenCalledWith([10, 100])
  })

  it("handles moveY with negative after value", () => {
    chart.getAttribute = jest.fn(() => -300)
    movePlugin(sdk)

    sdk.trigger("moveY", chart, 10, 100)

    expect(chart.moveX).toHaveBeenCalled()
  })

  it("sets up after attribute listener on moveY", () => {
    movePlugin(sdk)

    sdk.trigger("moveY", chart, 10, 100)

    expect(chart.onAttributeChange).toHaveBeenCalledWith("after", expect.any(Function))
  })

  it("updates inactive nodes as not loaded", () => {
    mockNode.getAttribute = jest.fn(() => false)
    movePlugin(sdk)

    sdk.trigger("moveX", chart, 1000, 2000)

    expect(mockNode.updateAttribute).toHaveBeenCalledWith("loaded", false)
  })
})

describe("reset zoom", () => {
  it("returns to the last live window", () => {
    const { sdk, chart } = makeTestChart({ attributes: { autoPlay: false } })
    const now = Math.floor(Date.now() / 1000)

    sdk.getRoot().moveX(-3600)
    chart.moveX(now - 600, now - 300)
    expect(chart.getAttribute("after")).toBeGreaterThan(0)

    chart.resetNavigation()

    expect(chart.getAttribute("after")).toBe(-3600)
    expect(chart.getAttribute("before")).toBe(0)
  })

  it("falls back to the last 15 minutes when no live window was set", () => {
    const { chart } = makeTestChart({ attributes: { autoPlay: false } })
    const now = Math.floor(Date.now() / 1000)

    chart.moveX(now - 600, now - 300)
    chart.resetNavigation()

    expect(chart.getAttribute("after")).toBe(-900)
  })
})

describe("move plugin with several charts", () => {
  it("resets each chart's value range when it returns to live", () => {
    const { sdk, chart: a } = makeTestChart({ attributes: { autoPlay: false, after: -900 } })
    const b = sdk.makeChart()
    sdk.appendChild(b)

    a.moveY(1, 2)
    b.moveY(3, 4)
    a.updateAttribute("after", -900)
    b.updateAttribute("after", -900)

    expect(a.getAttribute("staticValueRange")).not.toEqual([1, 2])
    expect(b.getAttribute("staticValueRange")).not.toEqual([3, 4])
  })
})

describe("move plugin with a group under a container that does not sync panning", () => {
  const setup = () => {
    const { sdk, chart: pageChart } = makeTestChart({
      attributes: { autoPlay: false, after: -900 },
    })
    const boundary = sdk.makeContainer({ attributes: { syncPanning: false } })
    sdk.appendChild(boundary)
    const group = sdk.makeContainer({ attributes: { syncPanning: true, after: -300 } })
    boundary.appendChild(group)
    const first = sdk.makeChart({ attributes: { syncPanning: true, after: -300 } })
    const second = sdk.makeChart({ attributes: { syncPanning: true, after: -300 } })
    group.appendChild(first)
    group.appendChild(second)

    return { sdk, pageChart, group, first, second }
  }

  it("moves the charts of the group together and leaves the page alone", () => {
    const { sdk, pageChart, group, first, second } = setup()

    first.moveX(-7200, 0)

    expect(second.getAttribute("after")).toBe(-7200)
    expect(group.getAttribute("after")).toBe(-7200)
    expect(pageChart.getAttribute("after")).toBe(-900)
    expect(sdk.getRoot().getAttribute("after")).not.toBe(-7200)
  })

  it("leaves the group alone when the page moves", () => {
    const { sdk, pageChart, group, first, second } = setup()

    sdk.getRoot().moveX(-3600, 0)

    expect(pageChart.getAttribute("after")).toBe(-3600)
    expect(group.getAttribute("after")).toBe(-300)
    expect(first.getAttribute("after")).toBe(-300)
    expect(second.getAttribute("after")).toBe(-300)
  })

  it("leaves the group alone when a page chart moves", () => {
    const { pageChart, first } = setup()

    pageChart.moveX(-1800, 0)

    expect(first.getAttribute("after")).toBe(-300)
  })
})
