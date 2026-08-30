export interface MeetingAnalysis {
  summary: {
    title: string;
    duration?: string;
    meetingType?: string;
    overview: string;
    participants: string[];
    keyTakeaways: string[];
    topics: string[];
  };
  discussionPoints: { topic: string; summary: string; highlights: string[] }[];
  decisions: { decision: string; context: string }[];
  actionItems: { task: string; owner: string; dueDate: string; context: string }[];
  nextSteps: string[];
  openQuestions: string[];
  transcript: { speaker: string; time: string; text: string }[];
}

type RawRecord = Record<string, unknown>;

const asRecord = (value: unknown): RawRecord => value !== null && typeof value === "object" && !Array.isArray(value) ? value as RawRecord : {};
const asString = (value: unknown, fallback = ""): string => typeof value === "string" ? value : fallback;
const asStringArray = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
const asRecordArray = (value: unknown): RawRecord[] => Array.isArray(value) ? value.map(asRecord) : [];

export function normalizeMeetingAnalysis(raw: unknown, fallbackTitle = "Meeting"): MeetingAnalysis {
  const source = asRecord(raw);
  const summary = asRecord(source.summary);

  if ("clinicalConcepts" in source || "studyGuide" in source) {
    return {
      summary: {
        title: asString(summary.title, fallbackTitle),
        duration: "Not specified",
        meetingType: "Meeting",
        overview: "This recording was analyzed with a retired format. Refresh the analysis to create Skipper Pipes meeting notes, decisions, and action items.",
        participants: [], keyTakeaways: [], topics: [],
      },
      discussionPoints: [], decisions: [], actionItems: [], nextSteps: [], openQuestions: [], transcript: [],
    };
  }

  return {
    summary: {
      title: asString(summary.title, fallbackTitle),
      duration: asString(summary.duration, "Not specified"),
      meetingType: asString(summary.meetingType, "Meeting"),
      overview: asString(summary.overview, "This meeting recording is ready for review."),
      participants: asStringArray(summary.participants),
      keyTakeaways: asStringArray(summary.keyTakeaways),
      topics: asStringArray(summary.topics),
    },
    discussionPoints: asRecordArray(source.discussionPoints).map((item) => ({ topic: asString(item.topic, "Discussion point"), summary: asString(item.summary), highlights: asStringArray(item.highlights) })),
    decisions: asRecordArray(source.decisions).map((item) => ({ decision: asString(item.decision, "Decision recorded"), context: asString(item.context) })),
    actionItems: asRecordArray(source.actionItems).map((item) => ({ task: asString(item.task, "Follow up"), owner: asString(item.owner, "Unassigned"), dueDate: asString(item.dueDate, "No due date"), context: asString(item.context) })),
    nextSteps: asStringArray(source.nextSteps),
    openQuestions: asStringArray(source.openQuestions),
    transcript: asRecordArray(source.transcript).map((item) => ({ speaker: asString(item.speaker, "Speaker"), time: asString(item.time), text: asString(item.text) })),
  };
}

export function generateMockAnalysis(title: string): MeetingAnalysis {
  return {
    summary: {
      title, duration: "45 minutes", meetingType: "Project sync",
      overview: `The team aligned on priorities for ${title}, reviewed current progress, and agreed on the work needed before the next check-in.`,
      participants: ["Project lead", "Operations", "Engineering", "Commercial team"],
      topics: ["Current progress", "Risks and dependencies", "Upcoming deliverables"],
      keyTakeaways: ["The team confirmed the immediate priority.", "Owners were identified for the remaining follow-ups.", "The next review will focus on progress against the agreed plan."],
    },
    discussionPoints: [
      { topic: "Current progress", summary: "Participants reviewed completed work and identified the items that need attention next.", highlights: ["Progress is on track for the current milestone.", "One dependency needs confirmation before work can continue."] },
      { topic: "Risks and dependencies", summary: "The group discussed timing, ownership, and the information needed to remove blockers.", highlights: ["Owners will confirm outstanding inputs.", "The team will revisit delivery timing at the next check-in."] },
    ],
    decisions: [
      { decision: "Prioritize the current milestone before starting additional work.", context: "This keeps the team focused on the agreed delivery date." },
      { decision: "Use a shared update for all follow-up progress.", context: "A single update will keep every participant aligned." },
    ],
    actionItems: [
      { task: "Confirm the outstanding dependency", owner: "Project lead", dueDate: "Before the next meeting", context: "Needed to keep the planned work moving." },
      { task: "Share the updated delivery plan", owner: "Operations", dueDate: "This week", context: "Include owners and target dates." },
    ],
    nextSteps: ["Complete assigned follow-ups.", "Share progress in the team workspace.", "Review updates in the next meeting."],
    openQuestions: ["Is any additional approval needed for the dependency?", "Are the proposed dates still achievable?"],
    transcript: [
      { speaker: "Host", time: "00:00", text: `Welcome everyone. Today we will align on ${title} and confirm the next steps.` },
      { speaker: "Participant", time: "04:20", text: "The current milestone is progressing well, with one remaining dependency to resolve." },
      { speaker: "Host", time: "18:45", text: "Let us confirm owners and deadlines so everyone leaves with a clear follow-up." },
    ],
  };
}
