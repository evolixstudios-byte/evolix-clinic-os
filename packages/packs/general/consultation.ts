export const generalConsultation = {
  version: 1,
  fields: [
    {key: "history", label: "History", maxLength: 2000},
    {key: "examination", label: "Examination", maxLength: 2000},
  ],
} as const;
