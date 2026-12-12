import rangeAroundPoint from "./rangeAroundPoint"

describe("rangeAroundPoint", () => {
  it("spans a twelfth of the window each side of the point", () => {
    expect(rangeAroundPoint({ at: 1000, after: 400, before: 1600 })).toEqual([900, 1100])
  })

  it("clamps to the start of the window", () => {
    expect(rangeAroundPoint({ at: 420, after: 400, before: 1600 })).toEqual([400, 520])
  })

  it("clamps to the end of the window", () => {
    expect(rangeAroundPoint({ at: 1580, after: 400, before: 1600 })).toEqual([1480, 1600])
  })

  it("returns null for a window shorter than 6 seconds", () => {
    expect(rangeAroundPoint({ at: 102, after: 100, before: 105 })).toBeNull()
  })
})
