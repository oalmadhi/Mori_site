export * from './types.ts';
export * from './mechanics.ts';
export { tagText, deriveProfile } from './derive.ts';
export { buildEngineData, type EngineSources, type ProfileInput } from './data.ts';
export { MODES, MODE_LIST, TUNING, prepare, scoreTeam, explainTeam, bestCarry, fitOf, fitLabel, nominalKey, leadsByDefault, carryValue, supportValue, type ModeConfig, type Prepared } from './score.ts';
export { findTeams, findTeamsPrepared, rateTeam, planTeams, lockProblem, defaultLead, bestPossibleScore, type PlanOptions } from './recommend.ts';
export { assignGear, assignPlanGear, type GearPick, type MemberGear, type TeamGear, type Job, type GearOptions } from './gear.ts';
