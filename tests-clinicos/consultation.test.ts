import { describe, expect, it } from "vitest";
import { clinicalDocument, signingDocument, vitalMeasurements } from "../packages/core/src/clinical-schema";

const draft = {chiefComplaint: "Training complaint", primaryDiagnosis: "Training diagnosis"};

describe("consultation input", () => {
  it("keeps draft entries and rejects incomplete signed medication directions", () => {
    const entry = clinicalDocument.parse({...draft, medications: [{medicine: "Training item"}]});
    expect(entry.medications).toHaveLength(1);
    expect(signingDocument.safeParse(entry).success).toBe(false);
    expect(signingDocument.safeParse({...draft, medications: []}).success).toBe(true);
    expect(signingDocument.safeParse({...draft, primaryDiagnosis: ""}).success).toBe(false);
  });

  it("retains unrecorded vitals as missing and rejects nonnumeric input", () => {
    expect(vitalMeasurements.parse({systolic: "118", temperature: "36.8", oxygen: ""}))
      .toMatchObject({systolic: 118, temperature: 36.8, oxygen: null});
    expect(vitalMeasurements.safeParse({pulse: "unknown"}).success).toBe(false);
    expect(vitalMeasurements.safeParse({oxygen: 110}).success).toBe(false);
  });
});

