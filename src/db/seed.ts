// ---------------------------------------------------------------------------
// Re-export barrel — all consumers of src/db/seed can keep their imports
// unchanged. Domain logic lives in the individual modules below.
// ---------------------------------------------------------------------------

export { clearLocalReadCaches } from "./client";

export {
    buildNfcCheckinPendingWriteDedupKey, buildSyncHealthReport, clearPendingWritesDeadLetterCandidates, exportSyncHealthReportJson, flushPendingWrites, getPendingWritePayloadById, getPendingWritesCount,
    getPendingWritesDiagnostics,
    listPendingWriteFailures, listPendingWritesDeadLetter, queueNfcCheckinWrite, reprocessPendingWriteById,
    reprocessPendingWritesNetworkFailures, type NfcCheckinPendingPayload,
    type PendingWriteDeadRow, type PendingWriteFailureRow, type PendingWritesDiagnostics,
    type SyncHealthReport
} from "./nfc-sync";

export {
    deleteClass,
    deleteClassCascade, duplicateClass, getClassById, getClasses, saveClass, seedIfEmpty,
    seedStudentsIfEmpty, updateClass, updateClassAcwrLimits, updateClassColor
} from "./classes";

export {
    getLatestScoutingLog, getScoutingLogByDate, getSessionLogByDate, getSessionLogsByClass, getSessionLogsByRange, getStudentScoutingByDate, getStudentScoutingByRange, saveScoutingLog, saveSessionLog, saveStudentScoutingLog
} from "./session";

export {
    addScoutingAction,
    buildScoutingSessionTitle,
    completeScoutingSession,
    createScoutingSession,
    deleteLastScoutingAction,
    getLatestScoutingSessionDetailForPlanning,
    getScoutingSessionById,
    getScoutingSessionsByClass,
    type ScoutingSessionDetail
} from "./scouting-sessions";

export {
    buildTechnicalVisualId,
    ensureDefaultRotationVisual,
    ensureDefaultVisualPresets,
    getTechnicalVisualById,
    listTechnicalVisualsByClass,
    saveTechnicalVisual,
    technicalVisualRowToModel
} from "./technical-visuals";

export {
    buildTrainingSessionId,
    buildTrainingSessionWindow, deleteTrainingIntegrationRuleBySession, deleteTrainingSessionsByClass, getTrainingIntegrationRules, getTrainingSessionAttendanceBySessionId, getTrainingSessionByDate, getTrainingSessionEvidenceByClass,
    getTrainingSessionsByClass, resolveTrainingPlanForDate, syncTrainingIntegrationRuleFromSession, syncTrainingSessionFromAttendance,
    syncTrainingSessionFromReport, upsertTrainingSession
} from "./training-sessions";

export {
    deleteKnowledgeBaseVersion, deleteKnowledgeRule,
    deleteKnowledgeRuleCitation, deleteKnowledgeSource, getActiveKnowledgeBaseVersion,
    getKnowledgeBaseSnapshot, getKnowledgeBaseVersions, getKnowledgeRuleCitations, getKnowledgeRules, getKnowledgeSources, upsertKnowledgeBaseVersion, upsertKnowledgeRule, upsertKnowledgeRuleCitation, upsertKnowledgeSource
} from "./knowledge-base";

export {
    deleteExercise, deleteTrainingPlan,
    deleteTrainingPlansByClassAndDate, getExercises, getLatestTrainingPlanByClass, getTrainingPlans, saveExercise, saveTrainingPlan, saveTrainingPlans, updateExercise, updateTrainingPlan
} from "./training";

export {
    createClassPlan, deleteClassCalendarException, deleteClassCompetitiveProfile, deleteClassPlansByClass, getClassCalendarExceptions, getClassCompetitiveProfile, getClassPlansByClass, saveClassCalendarException, saveClassCompetitiveProfile, saveClassPlans, updateClassPlan
} from "./periodization";

export {
    getDailyLessonPlanByWeekAndDate,
    listDailyLessonPlansByWeekIds,
    listRecentDailyLessonPlansByClass,
    markDailyLessonPlansOutOfSyncByWeek,
    upsertDailyLessonPlan
} from "./planning";

export {
    convertStudentPreRegistration, createAbsenceNotice, deleteStudentPreRegistration, getAbsenceNotices, getAthleteIntakesByClass, getAttendanceAll, getAttendanceSignalRecords, type AttendanceSignalRecord, getAttendanceByClass,
    getActiveAttendanceMemberships, getAttendanceByDate, loadEmbeddedAttendance, type AttendanceEditorStudent,
    getAttendanceByStudent, getStudentBirthdayCandidates, getStudentById, getStudentDirectoryRecords, getClassStudentRecords, getStudentOperationalHistory, getStudentPreRegistrations, getStudents,
    getStudentClassIds, getClassContactRoster, getStudentsByClass, inactivateStudents, reactivateStudents, linkExistingStudentByIdentity, listWeeklyAutopilotProposals, moveStudentsToClass, revealStudentCpf, saveAttendanceRecords, saveStudent, saveStudentPreRegistration, saveWeeklyAutopilotProposal, setStudentClassIds, syncGoogleFormsAthleteIntakes, updateAbsenceNoticeStatus, updateStudent, updateStudentOperationalStatus, updateStudentPhoto, updateStudentPreRegistration, updateWeeklyAutopilotProposalStatus, type LinkExistingStudentByIdentityResult, type SyncGoogleFormsAthleteIntakesResult
} from "./students";

export {
    listActiveStudentContextsByClass, saveConfirmedStudentContexts,
    type ActiveStudentContext, type ConfirmedStudentContextInput
} from "./student-context-events";
