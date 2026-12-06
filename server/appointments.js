import { today } from "./validation.js";

export function clinicians(settings) {
  const base = {
    ...settings,
    name: settings.doctor,
    username: settings.primaryUsername || "",
  };
  return [base, ...(settings.clinicians || [])];
}
export function availableSlots(state, day, doctor = state.settings.doctor) {
  const schedule = clinicians(state.settings).find((c) => c.name === doctor);
  if (!schedule || schedule.leave?.includes(day)) return [];
  const [oh, om] = (schedule.opens || "09:00").split(":").map(Number);
  const [ch, cm] = (schedule.closes || "18:00").split(":").map(Number);
  const interval = schedule.slotMinutes || 30,
    slots = [];
  const now = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
  const booked = new Set(
    state.visits
      .filter(
        (v) =>
          v.date === day &&
          v.doctor === doctor &&
          !["cancelled", "no-show"].includes(v.status),
      )
      .map((v) => v.time),
  );
  const last = new Date(today() + "T12:00:00Z");
  last.setUTCDate(last.getUTCDate() + 90);
  if (day < today() || day > last.toISOString().slice(0, 10)) return [];
  for (
    let minute = oh * 60 + om;
    minute + interval <= ch * 60 + cm;
    minute += interval
  ) {
    const time =
      String(Math.floor(minute / 60)).padStart(2, "0") +
      ":" +
      String(minute % 60).padStart(2, "0");
    const breakMinutes = schedule.breakStart
      ?.split(":")
      .reduce((h, m) => Number(h) * 60 + Number(m));
    if (
      schedule.breakEnd &&
      time < schedule.breakEnd &&
      minute + interval > breakMinutes
    )
      continue;
    if (!booked.has(time) && (day !== today() || time > now)) slots.push(time);
  }
  return slots;
}
