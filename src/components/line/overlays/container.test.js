import { getSideRight, getInsideRight } from "./container"

describe("getSideRight", () => {
  it("places the element to the right of the line when it fits", () => {
    expect(getSideRight({ from: 100, chartWidth: 600, elementWidth: 200, gap: 8 })).toBe(308)
  })

  it("flips the element to the left of the line near the right edge", () => {
    expect(getSideRight({ from: 500, chartWidth: 600, elementWidth: 200, gap: 8 })).toBe(492)
  })

  it("keeps the element inside the chart when neither side fits", () => {
    expect(getSideRight({ from: 120, chartWidth: 334, elementWidth: 216, gap: 8 })).toBe(334)
  })
})

describe("getInsideRight", () => {
  it("keeps the requested right edge when the element fits there", () => {
    expect(getInsideRight({ right: 400, chartWidth: 600, elementWidth: 200 })).toBe(400)
  })

  it("pushes the element right so it does not overflow the left edge", () => {
    expect(getInsideRight({ right: 120, chartWidth: 600, elementWidth: 200 })).toBe(200)
  })

  it("pulls the element left so it does not overflow the right edge", () => {
    expect(getInsideRight({ right: 750, chartWidth: 600, elementWidth: 200 })).toBe(600)
  })
})
