/**
 * Reconciliation engine — applies Eurokids JMD Enclave HR policy to raw PetPooja
 * attendance rows, producing per-day status, late strikes, anomalies, and
 * per-month per-employee cuts.
 *
 * Pure function: no I/O. Caller hands in the raw rows + reference data, gets
 * back a structured plan to persist.
 */

import { timeToMinutes } from "@/lib/utils";

export type RawRow = {
  raw_name: string;
  attendance_date: string; // YYYY-MM-DD
  first_punch: string | null;
  last_punch: string | null;
  petpooja_status: string | null;
  petpooja_emp_code?: string | null;
};

export type Employee = {
  id: string;
  name_petpooja: string;
  display_name: string;
  reporting_minutes: number;
  is_active: boolean;
};

export type Holiday = {
  id: string;
  date: string;
  name: string;
  is_mandatory: boolean;
};

export type Vacation = {
  id: string;
  start_date: string;
  end_date: string;
  name: string;
};

export type LeaveApplication = {
  id: string;
  employee_id: string;
  leave_type: "CL" | "EL" | "LWP" | "Maternity" | "Bereavement" | "Other";
  start_date: string;
  end_date: string;
  // 0.5 marks a half-day. A half-day approved for a morning is the difference
  // between "came in at 11:34 with permission" and "199 minutes late".
  total_days?: number | string | null;
  status: "Pending" | "Approved" | "Rejected" | "Cancelled";
};

export type DayStatus =
  | "FullDay" | "HalfDay" | "Late" | "HalfLWP" | "LWP"
  | "CasualLeave" | "EarnedLeave" | "Holiday" | "OptionalHoliday"
  | "Vacation" | "WeekOff" | "ForgotPunch";

export type ReconciledDay = {
  raw_row_index: number;        // index back into the input array
  employee_id: string | null;   // null when name unmatched
  attendance_date: string;
  day_of_week: number;
  scheduled_minutes: number | null;
  punch_in_minutes: number | null;
  punch_out_minutes: number | null;
  late_minutes: number | null;
  is_late_strike: boolean;
  status: DayStatus;
  matched_leave_id?: string;
  matched_holiday_id?: string;
  matched_vacation_id?: string;
  notes?: string;
};

export type AnomalyKind =
  | "missing_schedule" | "zero_punches" | "name_mismatch"
  | "punch_on_holiday" | "forgot_punch" | "excess_late_strikes"
  | "unmatched_leave_application" | "sandwich_violation";

export type Anomaly = {
  kind: AnomalyKind;
  employee_id: string | null;
  raw_row_index: number | null;
  description: string;
};

export type EmployeeMonthSummary = {
  employee_id: string;
  full_days: number;
  late_strikes: number;
  half_lwp: number;
  lwp_days: number;
  cl_days: number;
  el_days: number;
  week_offs: number;
  holidays: number;
  vacation_days: number;
  saturday_absences: number;
  saturday_refunds: number;
  saturday_excess: number;
  strike_half_days: number;          // floor(late_strikes / 3)
  total_cut_days: number;            // lwp_days + 0.5*(strike_half_days + half_lwp)
};

export type ReconcileInput = {
  rawRows: RawRow[];
  employees: Employee[];
  holidays: Holiday[];
  vacations: Vacation[];
  leaveApplications: LeaveApplication[]; // only Approved are honoured
};

export type ReconcileOutput = {
  reconciledDays: ReconciledDay[];
  anomalies: Anomaly[];
  summaries: EmployeeMonthSummary[];
};

const SATURDAY_REPORTING_MINUTES = 540; // 9:00 AM uniform
// Only used if an employee record somehow has no reporting time of its own;
// 8:00 AM, matching the fallback the teacher's own attendance screen uses.
const DEFAULT_REPORTING_MINUTES = 480;

const LATE_GRACE_MINUTES = 10;
const HALF_LWP_LATE_THRESHOLD = 90;     // > 1.5 hr late = ½ day LWP
const STRIKE_TO_HALF_DAY = 3;
const SATURDAYS_FREE_PER_MONTH = 2;

export function reconcile(input: ReconcileInput): ReconcileOutput {
  const { rawRows, employees, holidays, vacations, leaveApplications } = input;

  // ----- Build lookup maps -----
  const empByPetpoojaName = new Map<string, Employee>();
  for (const e of employees) empByPetpoojaName.set(e.name_petpooja, e);

  // Fuzzy lookup fallback
  function lookupEmployee(rawName: string): Employee | null {
    const exact = empByPetpoojaName.get(rawName);
    if (exact) return exact;
    const trimmed = rawName.trim();
    for (const e of employees) {
      if (e.name_petpooja.trim().toLowerCase() === trimmed.toLowerCase()) return e;
    }
    return null;
  }

  const holidayByDate = new Map<string, Holiday>();
  for (const h of holidays) holidayByDate.set(h.date, h);

  function dateInVacation(d: string): Vacation | null {
    for (const v of vacations) {
      if (d >= v.start_date && d <= v.end_date) return v;
    }
    return null;
  }

  const leavesByEmployee = new Map<string, LeaveApplication[]>();
  for (const l of leaveApplications) {
    if (l.status !== "Approved") continue;
    const arr = leavesByEmployee.get(l.employee_id) || [];
    arr.push(l);
    leavesByEmployee.set(l.employee_id, arr);
  }

  // ----- Pass 1: classify each row -----
  const reconciledDays: ReconciledDay[] = [];
  const anomalies: Anomaly[] = [];

  rawRows.forEach((row, idx) => {
    const emp = lookupEmployee(row.raw_name);
    if (!emp) {
      anomalies.push({
        kind: "name_mismatch",
        employee_id: null,
        raw_row_index: idx,
        description: `PetPooja name "${row.raw_name}" doesn't match any employee on file. Add them under Employees, or correct the spelling.`,
      });
      return;
    }
    if (!emp.is_active) {
      // skip inactive — they shouldn't be in payroll
      return;
    }

    const date = row.attendance_date;
    const d = new Date(date + "T00:00:00Z");
    const dow = d.getUTCDay(); // 0 = Sun

    // Vacation block check FIRST — these dates are non-working
    const vac = dateInVacation(date);
    if (vac) {
      reconciledDays.push({
        raw_row_index: idx, employee_id: emp.id, attendance_date: date, day_of_week: dow,
        scheduled_minutes: null, punch_in_minutes: null, punch_out_minutes: null,
        late_minutes: null, is_late_strike: false,
        status: "Vacation", matched_vacation_id: vac.id,
      });
      return;
    }

    // Mandatory holiday — paid, no LWP regardless of attendance
    const holiday = holidayByDate.get(date);
    if (holiday?.is_mandatory) {
      reconciledDays.push({
        raw_row_index: idx, employee_id: emp.id, attendance_date: date, day_of_week: dow,
        scheduled_minutes: null, punch_in_minutes: null, punch_out_minutes: null,
        late_minutes: null, is_late_strike: false,
        status: "Holiday", matched_holiday_id: holiday.id,
      });
      return;
    }

    // Approved leave on this date?
    const leaves = leavesByEmployee.get(emp.id) || [];
    const matchedLeave = leaves.find(L => date >= L.start_date && date <= L.end_date);

    const inMin = timeToMinutes(row.first_punch);
    const outMin = timeToMinutes(row.last_punch);
    // PetPooja is trusted for the clock and nothing else. Its status labels are
    // guesses from a till system that has never seen our leave applications,
    // holidays, vacations or free Saturdays. Two punches, one punch, or none —
    // that is the whole of what it tells us.
    const isSaturday = dow === 6;
    const isSunday = dow === 0;
    // Coerced, with a fallback. All 42 staff currently carry
    // reporting_minutes, so this is not reachable today — but if one were
    // ever added without it, `inMin - undefined` is NaN, every late
    // comparison against NaN is false, and that person would record as
    // FullDay for ever with late_minutes stored as null: impossible to mark
    // late, impossible to dock, and nothing on screen to say why.
    // The Saturday 9:00 is a concession for people who normally start
    // earlier, never an earlier start for someone who normally comes later.
    const own = Number(emp.reporting_minutes) || DEFAULT_REPORTING_MINUTES;
    const sched = isSaturday ? Math.max(SATURDAY_REPORTING_MINUTES, own) : own;

    // One punch and not the other: she was here, the machine caught half of it.
    const forgotPunch = (inMin != null) !== (outMin != null);
    if (forgotPunch) {
      anomalies.push({
        kind: "forgot_punch",
        employee_id: emp.id,
        raw_row_index: idx,
        description: `${emp.display_name} on ${date}: punched ${inMin ? "in" : "out"} only — likely forgot the other punch. Treating as Present.`,
      });
      reconciledDays.push({
        raw_row_index: idx, employee_id: emp.id, attendance_date: date, day_of_week: dow,
        scheduled_minutes: sched, punch_in_minutes: inMin, punch_out_minutes: outMin,
        late_minutes: null, is_late_strike: false,
        status: "ForgotPunch",
      });
      return;
    }

    // Sunday is the week off, by the calendar rather than by a label.
    if (isSunday && inMin == null && outMin == null) {
      reconciledDays.push({
        raw_row_index: idx, employee_id: emp.id, attendance_date: date, day_of_week: dow,
        scheduled_minutes: null, punch_in_minutes: null, punch_out_minutes: null,
        late_minutes: null, is_late_strike: false,
        status: "WeekOff",
      });
      return;
    }

    // No punch in and no punch out: she was not here, and why is a question our
    // own records answer.
    if (inMin == null && outMin == null) {
      if (matchedLeave) {
        const dayStatus: DayStatus =
          matchedLeave.leave_type === "EL" ? "EarnedLeave" :
          matchedLeave.leave_type === "CL" ? "CasualLeave" : "LWP";
        reconciledDays.push({
          raw_row_index: idx, employee_id: emp.id, attendance_date: date, day_of_week: dow,
          scheduled_minutes: null, punch_in_minutes: null, punch_out_minutes: null,
          late_minutes: null, is_late_strike: false,
          status: dayStatus, matched_leave_id: matchedLeave.id,
        });
      } else {
        // Unmatched absence -> LWP (pending Saturday-cap refund applied later)
        reconciledDays.push({
          raw_row_index: idx, employee_id: emp.id, attendance_date: date, day_of_week: dow,
          scheduled_minutes: null, punch_in_minutes: null, punch_out_minutes: null,
          late_minutes: null, is_late_strike: false,
          status: "LWP",
        });
      }
      return;
    }

    // Has punch in (and out, presumably)
    if (inMin != null) {
      // An approved leave used to be consulted only when PetPooja said "Absent".
      // So a teacher with a half-day approved, who then came in for the second
      // half, was judged against her normal reporting time — marked hours late
      // and docked half a day for taking the leave she had been granted.
      if (matchedLeave && matchedLeave.leave_type !== "LWP") {
        const half = Number(matchedLeave.total_days) === 0.5;
        const leaveStatus: DayStatus = matchedLeave.leave_type === "EL" ? "EarnedLeave" : "CasualLeave";
        reconciledDays.push({
          raw_row_index: idx, employee_id: emp.id, attendance_date: date, day_of_week: dow,
          scheduled_minutes: sched, punch_in_minutes: inMin, punch_out_minutes: outMin,
          late_minutes: null, is_late_strike: false,
          status: half ? leaveStatus : "FullDay",
          matched_leave_id: half ? matchedLeave.id : undefined,
          notes: half
            ? `Half-day ${matchedLeave.leave_type} approved; present for the other half.`
            : `${matchedLeave.leave_type} approved but present — leave not deducted.`,
        });
        return;
      }

      const lateMin = inMin - sched;
      let dayStatus: DayStatus = "FullDay";
      let isStrike = false;

      if (lateMin > HALF_LWP_LATE_THRESHOLD) {
        dayStatus = "HalfLWP";
      } else if (lateMin > LATE_GRACE_MINUTES) {
        dayStatus = "Late";
        isStrike = true;
      }

      reconciledDays.push({
        raw_row_index: idx, employee_id: emp.id, attendance_date: date, day_of_week: dow,
        scheduled_minutes: sched, punch_in_minutes: inMin, punch_out_minutes: outMin,
        late_minutes: lateMin, is_late_strike: isStrike,
        status: dayStatus,
      });
    } else {
      // Unreachable: every remaining case has at least one punch, and both the
      // no-punch and single-punch paths return above. Kept as a guard.
      reconciledDays.push({
        raw_row_index: idx, employee_id: emp.id, attendance_date: date, day_of_week: dow,
        scheduled_minutes: sched, punch_in_minutes: null, punch_out_minutes: null,
        late_minutes: null, is_late_strike: false,
        status: "LWP",
        notes: `No punch recorded`,
      });
    }
  });

  // ----- Pass 2: aggregate per employee with Saturday-cap refund -----
  const summaryByEmp = new Map<string, EmployeeMonthSummary>();
  function ensure(empId: string): EmployeeMonthSummary {
    let s = summaryByEmp.get(empId);
    if (!s) {
      s = {
        employee_id: empId,
        full_days: 0, late_strikes: 0, half_lwp: 0, lwp_days: 0,
        cl_days: 0, el_days: 0, week_offs: 0, holidays: 0, vacation_days: 0,
        saturday_absences: 0, saturday_refunds: 0, saturday_excess: 0,
        strike_half_days: 0, total_cut_days: 0,
      };
      summaryByEmp.set(empId, s);
    }
    return s;
  }

  for (const d of reconciledDays) {
    if (!d.employee_id) continue;
    const s = ensure(d.employee_id);
    switch (d.status) {
      case "FullDay": case "Late": case "ForgotPunch": s.full_days++; break;
      case "HalfDay": s.full_days += 0.5; break;
      case "HalfLWP": s.half_lwp++; s.full_days += 0.5; break;
      case "LWP":
        s.lwp_days++;
        if (d.day_of_week === 6) s.saturday_absences++;
        break;
      // A leave day she also punched in on is a half-day taken and a half
      // worked — half the leave spent, half the day paid as attendance.
      case "CasualLeave":
        if (d.punch_in_minutes != null) { s.cl_days += 0.5; s.full_days += 0.5; }
        else s.cl_days++;
        break;
      case "EarnedLeave":
        if (d.punch_in_minutes != null) { s.el_days += 0.5; s.full_days += 0.5; }
        else s.el_days++;
        break;
      case "WeekOff": s.week_offs++; break;
      case "Holiday": case "OptionalHoliday": s.holidays++; break;
      case "Vacation": s.vacation_days++; break;
    }
    if (d.is_late_strike) s.late_strikes++;
  }

  // Apply Saturday-cap refund + strike-to-half-day rule
  for (const s of summaryByEmp.values()) {
    s.saturday_refunds = Math.min(SATURDAYS_FREE_PER_MONTH, s.saturday_absences);
    s.saturday_excess = Math.max(0, s.saturday_absences - SATURDAYS_FREE_PER_MONTH);
    s.lwp_days -= s.saturday_refunds;
    s.strike_half_days = Math.floor(s.late_strikes / STRIKE_TO_HALF_DAY);
    s.total_cut_days = s.lwp_days + 0.5 * (s.strike_half_days + s.half_lwp);
  }

  // ----- Pass 3: cross-cutting anomalies -----
  for (const s of summaryByEmp.values()) {
    if (s.full_days === 0 && s.cl_days === 0 && s.el_days === 0) {
      anomalies.push({
        kind: "zero_punches",
        employee_id: s.employee_id,
        raw_row_index: null,
        description: "No punches the entire month. Verify whether this employee is still active and if their biometric ID is correctly mapped in PetPooja.",
      });
    }
    if (s.late_strikes >= 6) {
      anomalies.push({
        kind: "excess_late_strikes",
        employee_id: s.employee_id,
        raw_row_index: null,
        description: `${s.late_strikes} late strikes — chronic tardiness. Consider a conversation.`,
      });
    }
  }

  return {
    reconciledDays,
    anomalies,
    summaries: Array.from(summaryByEmp.values()),
  };
}
