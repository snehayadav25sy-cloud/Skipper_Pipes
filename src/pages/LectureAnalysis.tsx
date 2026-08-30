import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { ArrowLeft, FileText, ListChecks, CheckCircle2, MessageCircleQuestion, ScrollText, Calendar, User, Share2, Download, RefreshCw, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import { triggerMeetingAnalysis, getMeetingAnalysis, getMeetingStatus, regenerateMeetingAnalysis, isAuthenticated, getStoredUser } from "@/lib/api";
import { normalizeMeetingAnalysis, type MeetingAnalysis } from "@/lib/mock-analysis";
import LectureChatbot from "@/components/LectureChatbot";

type MeetingRecording = {
  user_id?: string;
  title?: string;
  host?: string;
  recordedAt?: string;
  date?: string;
};

const MeetingAnalysisPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [analysis, setAnalysis] = useState<MeetingAnalysis | null>(null);
  const [recording, setRecording] = useState<MeetingRecording | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("summary");
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const currentUser = getStoredUser();
  const isOwner = recording?.user_id === currentUser?.id;

  const loadMeeting = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = await getMeetingAnalysis(id);
      if (data.analysis) {
        setRecording({ user_id: data.lecture.user_id, title: data.lecture.title, host: data.lecture.instructor, recordedAt: data.lecture.uploaded_at, date: data.lecture.date });
        setAnalysis(normalizeMeetingAnalysis(data.analysis, data.lecture?.title));
        setLoading(false);
        return;
      }
    } catch {
      // The recording may still be processing; polling below will refresh it.
    }
    toast({ title: "Analyzing meeting", description: "Skipper Pipes is preparing your notes and next steps." });
    triggerMeetingAnalysis(id).catch(() => undefined);
  }, [id, toast]);

  const startPolling = useCallback(() => {
    if (!id) return;
    if (pollingRef.current) clearInterval(pollingRef.current);
    pollingRef.current = setInterval(async () => {
      try {
        const status = await getMeetingStatus(id);
        if (status.status !== "ready") return;
        const data = await getMeetingAnalysis(id);
        if (!data.analysis) return;
        setRecording({ user_id: data.lecture.user_id, title: data.lecture.title, host: data.lecture.instructor, recordedAt: data.lecture.uploaded_at, date: data.lecture.date });
        setAnalysis(normalizeMeetingAnalysis(data.analysis, data.lecture?.title));
        setLoading(false);
        if (pollingRef.current) clearInterval(pollingRef.current);
      } catch {
        // Keep polling until the recording is ready or the user navigates away.
      }
    }, 5000);
  }, [id]);

  useEffect(() => {
    if (!isAuthenticated()) { navigate("/login"); return; }
    loadMeeting().then(startPolling);
    return () => { if (pollingRef.current) clearInterval(pollingRef.current); };
  }, [loadMeeting, navigate, startPolling]);

  const handleRegenerate = async () => {
    if (!id) return;
    setLoading(true);
    try {
      await regenerateMeetingAnalysis(id);
      toast({ title: "Refreshing analysis", description: "Skipper Pipes is creating a new meeting analysis." });
      startPolling();
    } catch (error: unknown) {
      toast({ title: "Error", description: error instanceof Error ? error.message : "Could not refresh the meeting analysis.", variant: "destructive" });
      setLoading(false);
    }
  };

  const handleShare = async () => {
    await navigator.clipboard.writeText(window.location.href);
    toast({ title: "Link copied", description: "Share this meeting analysis with your team." });
  };

  const handleExport = () => {
    if (!analysis) return;
    const lines = [
      "SKIPPER PIPES — MEETING ANALYSIS",
      "=================================",
      `Title: ${analysis.summary.title}`,
      `Type: ${analysis.summary.meetingType || "Meeting"}`,
      `Duration: ${analysis.summary.duration || "Not specified"}`,
      `\nOVERVIEW\n${analysis.summary.overview}`,
      `\nKEY TAKEAWAYS\n${analysis.summary.keyTakeaways.map((item, index) => `${index + 1}. ${item}`).join("\n")}`,
      `\nDECISIONS\n${analysis.decisions.map((item, index) => `${index + 1}. ${item.decision}${item.context ? ` — ${item.context}` : ""}`).join("\n")}`,
      `\nACTION ITEMS\n${analysis.actionItems.map((item, index) => `${index + 1}. ${item.task} | Owner: ${item.owner} | Due: ${item.dueDate}`).join("\n")}`,
      `\nNEXT STEPS\n${analysis.nextSteps.map((item, index) => `${index + 1}. ${item}`).join("\n")}`,
      `\nTRANSCRIPT\n${analysis.transcript.map((item) => `[${item.time}] ${item.speaker}: ${item.text}`).join("\n")}`,
    ];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${analysis.summary.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "meeting"}-analysis.txt`;
    link.click();
    URL.revokeObjectURL(url);
    toast({ title: "Exported", description: "Your meeting analysis was saved as a text file." });
  };

  if (loading) return <div className="flex min-h-[60vh] items-center justify-center px-4"><div className="text-center space-y-4"><div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 neon-glow"><RefreshCw className="h-8 w-8 animate-spin text-primary" /></div><p className="text-lg font-semibold font-display text-foreground">Analyzing your meeting with AI…</p><p className="text-sm text-muted-foreground">We are organizing the discussion, decisions, and follow-ups.</p><div className="mx-auto w-48 h-1.5 rounded-full bg-secondary overflow-hidden"><div className="h-full rounded-full bg-primary animate-pulse" style={{ width: "60%" }} /></div><Link to="/dashboard" className="text-sm text-muted-foreground hover:text-primary inline-flex items-center gap-1"><ArrowLeft className="h-3 w-3" /> Back to Meetings</Link></div></div>;
  if (!analysis) return <div className="flex min-h-[60vh] items-center justify-center"><div className="text-center"><p className="text-lg font-medium text-foreground">Meeting analysis is not available</p><Link to="/dashboard" className="text-sm text-primary hover:underline">Back to Meetings</Link></div></div>;

  const title = recording?.title || analysis.summary.title;
  const host = recording?.host || "Not specified";
  const date = recording?.recordedAt || recording?.date || "Not specified";
  const tabs = [
    { id: "summary", label: "Summary", icon: FileText }, { id: "discussion", label: "Discussion", icon: Users },
    { id: "actions", label: "Action Items", icon: ListChecks }, { id: "decisions", label: "Decisions", icon: CheckCircle2 },
    { id: "next", label: "Next Steps", icon: MessageCircleQuestion }, { id: "transcript", label: "Transcript", icon: ScrollText },
  ];

  return <div className="container py-4 md:py-6 px-4 pb-24">
    <Link to="/dashboard" className="mb-4 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"><ArrowLeft className="h-4 w-4" /> Back to Meetings</Link>
    <div className="mb-6 flex flex-col sm:flex-row items-start justify-between gap-4"><div className="min-w-0 flex-1"><h1 className="text-lg sm:text-xl md:text-2xl font-bold font-display text-gradient truncate">{title}</h1><div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground"><span className="flex items-center gap-1"><User className="h-3 w-3" /> Host: {host}</span><span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {date}</span></div></div><div className="flex gap-2 flex-wrap items-center"><Button variant="outline" size="sm" className="gap-2 text-xs" onClick={handleExport}><Download className="h-3.5 w-3.5" /> Export</Button><Button variant="outline" size="sm" className="gap-2 text-xs" onClick={handleShare}><Share2 className="h-3.5 w-3.5" /> Share</Button>{isOwner && <Button variant="outline" size="sm" className="text-xs" onClick={handleRegenerate}>Refresh analysis</Button>}</div></div>
    <Tabs value={activeTab} onValueChange={setActiveTab}><div className="mb-6 -mx-4 px-4 md:mx-0 md:px-0"><TabsList className="w-full flex overflow-x-auto gap-1 bg-secondary/30 dark:bg-secondary/50 backdrop-blur-sm border border-border/30 dark:border-border/50 rounded-xl p-1.5 h-auto flex-nowrap scrollbar-hide">{tabs.map((tab) => <Tooltip key={tab.id} delayDuration={0}><TooltipTrigger asChild><TabsTrigger value={tab.id} className={`gap-1.5 text-[10px] sm:text-xs px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg whitespace-nowrap flex-shrink-0 transition-all ${activeTab === tab.id ? "bg-primary/15 text-primary shadow-[0_0_12px_hsl(var(--primary)/0.15)] border border-primary/25 font-semibold" : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"}`}><tab.icon className="h-3.5 w-3.5" /><span className="hidden sm:inline">{tab.label}</span></TabsTrigger></TooltipTrigger><TooltipContent side="bottom" className="sm:hidden"><p className="text-xs font-medium">{tab.label}</p></TooltipContent></Tooltip>)}</TabsList></div>
      <TabsContent value="summary"><Card className="glass-card border-border/30 neon-border"><CardHeader><CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-primary" />Meeting Summary</CardTitle></CardHeader><CardContent className="space-y-6"><div className="flex flex-wrap gap-3"><Badge variant="secondary" className="text-sm font-mono">{analysis.summary.meetingType}</Badge><Badge variant="secondary" className="text-sm font-mono">{analysis.summary.duration}</Badge></div><div><h3 className="mb-2 font-semibold text-foreground">Overview</h3><p className="text-sm leading-relaxed text-muted-foreground">{analysis.summary.overview}</p></div>{analysis.summary.participants.length > 0 && <div><h3 className="mb-3 font-semibold text-foreground">Participants</h3><div className="flex flex-wrap gap-2">{analysis.summary.participants.map((person) => <Badge key={person} variant="secondary">{person}</Badge>)}</div></div>}{analysis.summary.topics.length > 0 && <div><h3 className="mb-3 font-semibold text-foreground">Topics Covered</h3><div className="flex flex-wrap gap-2">{analysis.summary.topics.map((topic) => <Badge key={topic} variant="outline">{topic}</Badge>)}</div></div>}<div><h3 className="mb-3 font-semibold text-foreground">Key Takeaways</h3><div className="space-y-2">{analysis.summary.keyTakeaways.map((item, index) => <div key={item} className="flex gap-3 text-sm"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground font-mono">{index + 1}</span><span className="text-muted-foreground">{item}</span></div>)}</div></div></CardContent></Card></TabsContent>
      <TabsContent value="discussion"><div className="grid gap-4 md:grid-cols-2">{analysis.discussionPoints.length ? analysis.discussionPoints.map((point) => <Card key={point.topic} className="glass-card border-border/30"><CardHeader className="pb-3"><CardTitle className="text-base">{point.topic}</CardTitle></CardHeader><CardContent><p className="text-sm text-muted-foreground leading-relaxed">{point.summary}</p>{point.highlights.length > 0 && <ul className="mt-3 space-y-2">{point.highlights.map((highlight) => <li key={highlight} className="flex gap-2 text-sm text-muted-foreground"><span className="text-primary">•</span>{highlight}</li>)}</ul>}</CardContent></Card>) : <EmptyState message="No discussion points were identified." />}</div></TabsContent>
      <TabsContent value="actions"><Card className="glass-card border-border/30 neon-border"><CardHeader><CardTitle className="flex items-center gap-2"><ListChecks className="h-5 w-5 text-primary" />Action Items</CardTitle></CardHeader><CardContent>{analysis.actionItems.length ? <div className="space-y-3">{analysis.actionItems.map((item, index) => <div key={`${item.task}-${index}`} className="rounded-xl bg-secondary/30 p-4 border border-border/20"><div className="flex flex-col sm:flex-row gap-2 justify-between"><h3 className="font-semibold text-sm text-foreground">{item.task}</h3><div className="flex gap-2"><Badge variant="secondary">{item.owner}</Badge><Badge variant="outline">{item.dueDate}</Badge></div></div>{item.context && <p className="mt-2 text-sm text-muted-foreground">{item.context}</p>}</div>)}</div> : <EmptyState message="No action items were identified." />}</CardContent></Card></TabsContent>
      <TabsContent value="decisions"><div className="space-y-3">{analysis.decisions.length ? analysis.decisions.map((item, index) => <Card key={`${item.decision}-${index}`} className="glass-card border-border/30"><CardContent className="p-4"><div className="flex gap-3"><CheckCircle2 className="h-5 w-5 text-primary shrink-0 mt-0.5" /><div><h3 className="font-semibold text-sm text-foreground">{item.decision}</h3>{item.context && <p className="mt-1 text-sm text-muted-foreground">{item.context}</p>}</div></div></CardContent></Card>) : <EmptyState message="No decisions were identified." />}</div></TabsContent>
      <TabsContent value="next"><div className="grid gap-4 md:grid-cols-2"><Card className="glass-card border-border/30"><CardHeader><CardTitle className="text-base">Next Steps</CardTitle></CardHeader><CardContent>{analysis.nextSteps.length ? <ul className="space-y-3">{analysis.nextSteps.map((item) => <li key={item} className="flex gap-2 text-sm text-muted-foreground"><span className="text-primary">•</span>{item}</li>)}</ul> : <EmptyState message="No next steps were identified." />}</CardContent></Card><Card className="glass-card border-border/30"><CardHeader><CardTitle className="text-base">Open Questions</CardTitle></CardHeader><CardContent>{analysis.openQuestions.length ? <ul className="space-y-3">{analysis.openQuestions.map((item) => <li key={item} className="flex gap-2 text-sm text-muted-foreground"><span className="text-accent">?</span>{item}</li>)}</ul> : <EmptyState message="No open questions were identified." />}</CardContent></Card></div></TabsContent>
      <TabsContent value="transcript"><Card className="glass-card border-border/30 neon-border"><CardHeader><CardTitle className="flex items-center gap-2"><ScrollText className="h-5 w-5 text-primary" />Call Transcript</CardTitle></CardHeader><CardContent>{analysis.transcript.length ? <div className="space-y-4">{analysis.transcript.map((segment, index) => <div key={`${segment.time}-${index}`} className="flex gap-3"><Badge variant="outline" className="h-fit font-mono text-[10px] shrink-0">{segment.time || "—"}</Badge><div><p className="text-sm font-semibold text-foreground">{segment.speaker}</p><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{segment.text}</p></div></div>)}</div> : <EmptyState message="No transcript is available for this recording." />}</CardContent></Card></TabsContent>
    </Tabs>
    {id && <LectureChatbot meetingId={id} context={JSON.stringify(analysis)} />}
  </div>;
};

const EmptyState = ({ message }: { message: string }) => <p className="text-sm text-muted-foreground">{message}</p>;

export default MeetingAnalysisPage;
