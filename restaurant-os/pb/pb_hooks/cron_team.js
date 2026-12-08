/**
 * Team housekeeping (plain code, never a trigger): every five minutes an
 * open clock-in past its shift's end plus the outlet's grace writes one
 * missed_clock_out exception; every hour a person heading past the overtime
 * threshold this week writes one overtime_risk exception. Each exception
 * asks your AI agent once (exception_review) only when the owner switched
 * that on.
 */
module.exports = [
  { name: 'team_missed_clock_out', schedule: '*/5 * * * *', fn: 'lib_team_clock.missedScan' },
  { name: 'team_overtime_risk', schedule: '7 * * * *', fn: 'lib_team_clock.riskScan' },
];
