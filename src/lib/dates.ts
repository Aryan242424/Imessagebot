import { DateTime } from "luxon";

// Day boundaries ("today", "this week") for calorie queries.
// Meals are stored in UTC; we compute boundaries in the user's zone, then hand
// Prisma an absolute UTC instant. Luxon handles the EST/EDT DST flip correctly.
export const ZONE = "America/New_York";

/**
 * Start of *today* in ZONE, as a UTC instant for Prisma.
 * The manual algorithm, done correctly:
 *   now (UTC) → .setZone(ZONE)   view the same instant in EST/EDT
 *             → .startOf("day")  snap to 00:00 of that local day (DST-correct)
 *             → .toJSDate()      back to an absolute instant for Prisma
 */
export const startOfTodayUTC = (zone = ZONE): Date =>
  DateTime.now().setZone(zone).startOf("day").toJSDate();

/** Start of the current week (Mon 00:00 in ZONE) as a UTC instant. */
export const startOfWeekUTC = (zone = ZONE): Date =>
  DateTime.now().setZone(zone).startOf("week").toJSDate();

/** Start of N days ago (local midnight in ZONE) as a UTC instant. */
export const startOfDaysAgoUTC = (days: number, zone = ZONE): Date =>
  DateTime.now().setZone(zone).startOf("day").minus({ days }).toJSDate();
