import {
  normalizeInitialValues,
  generateLabel,
  getOffsetSeconds,
  makeCustomPeriod,
} from "./useCustomPeriodForm"

describe("useCustomPeriodForm helpers", () => {
  it("splits an offset into days and hours", () => {
    expect(normalizeInitialValues({ label: "x", offsetSeconds: 2 * 86400 + 3 * 3600 })).toEqual({
      label: "x",
      days: "2",
      hours: "3",
    })
    expect(normalizeInitialValues(undefined)).toEqual({ label: "", days: "", hours: "" })
  })

  it("generates a relative label", () => {
    expect(generateLabel(2, 0)).toBe("2 days ago")
    expect(generateLabel(0, 1)).toBe("1 hour ago")
    expect(generateLabel(1, 3)).toBe("1 day ago and 3 hours ago")
    expect(generateLabel(0, 0)).toBe("")
  })

  it("sums the offset and ignores invalid input", () => {
    expect(getOffsetSeconds("1", "2")).toEqual({ days: 1, hours: 2, offsetSeconds: 93600 })
    expect(getOffsetSeconds("", "abc")).toEqual({ days: 0, hours: 0, offsetSeconds: 0 })
  })

  it("builds a period with a trimmed label or a generated one", () => {
    expect(
      makeCustomPeriod({
        label: " Mine ",
        offsetDays: "1",
        offsetHours: "",
        initialValues: { id: "a" },
      })
    ).toEqual({ id: "a", label: "Mine", offsetSeconds: 86400 })
    expect(makeCustomPeriod({ label: "", offsetDays: "", offsetHours: "2" })).toMatchObject({
      label: "2 hours ago",
      offsetSeconds: 7200,
    })
  })

  it("rejects an empty offset", () => {
    expect(makeCustomPeriod({ label: "x", offsetDays: "0", offsetHours: "" })).toBeNull()
  })
})
