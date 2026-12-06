import { describe, expect, it } from "vitest";
import { can, createSlots } from "../packages/core/src/domain";

describe("tenant workspace policy", () => {
  it("permits reception to book and keeps clinical notes out of the reception role", () => {
    expect(can("receptionist", "appointment.write")).toBe(true);
    expect(can("receptionist", "clinical.read")).toBe(false);
    expect(can("patient", "patient.write")).toBe(false);
  });
});

describe("availability", () => {
  it("derives UTC slots in clinic time and removes overlapping intervals", () => {
    const slots = createSlots("2027-01-04", "Asia/Kolkata", "09:00", "10:30", 30, [
      { startsAt: new Date("2027-01-04T04:00:00Z"), endsAt: new Date("2027-01-04T04:30:00Z") },
    ], new Date("2027-01-01"));
    expect(slots.map((slot) => slot.startsAt.toISOString())).toEqual([
      "2027-01-04T03:30:00.000Z",
      "2027-01-04T04:30:00.000Z",
    ]);
  });
});
