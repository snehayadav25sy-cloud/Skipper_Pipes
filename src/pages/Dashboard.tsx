import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useBestMicrophone } from "@/hooks/useBestMicrophone";
import { Plus, Upload, Mic, Calendar, User, Users, FileAudio, Trash2, StopCircle, Share2, Search, BookOpen, LayoutGrid, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { getMeetings, createMeeting, deleteMeeting, getStoredUser, isAuthenticated, type Meeting, getTeams, shareMeeting, type Team } from "@/lib/api";
import { DashboardSkeleton } from "@/components/LoadingSkeleton";
import { AnimatedSection, StaggerContainer, StaggerItem, GlowCard } from "@/components/AnimatedComponents";
import { motion, AnimatePresence } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";

const Dashboard = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [lectures, setLectures] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [newTitle, setNewTitle] = useState("");
  const [newInstructor, setNewInstructor] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [selectedLecture, setSelectedLecture] = useState<Meeting | null>(null);
  const [groups, setGroups] = useState<Team[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  const user = getStoredUser() || { name: "Teammate" };
  const { bestMic, getMicLabel, refresh } = useBestMicrophone();

  useEffect(() => {
    if (!isAuthenticated()) { navigate("/login"); return; }
    fetchLectures();
    loadGroups();
  }, []);

  const fetchLectures = async () => {
    try { setLectures(await getMeetings()); }
    catch (err: any) { toast({ title: "Error", description: err.message, variant: "destructive" }); }
    finally { setLoading(false); }
  };

  const loadGroups = async () => {
    try { setGroups(await getTeams()); } catch {}
  };

  const handleUpload = async () => {
    if (!newTitle) { toast({ title: "Error", description: "Please enter a title", variant: "destructive" }); return; }
    setUploading(true);
    try {
      const lecture = await createMeeting(newTitle, newInstructor, uploadedFile || undefined);
      toast({ title: "Recording added!", description: "Your meeting analysis will begin shortly." });
      setNewTitle(""); setNewInstructor(""); setUploadedFile(null); setDialogOpen(false);
      navigate(`/meeting/${lecture.id}`);
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally { setUploading(false); }
  };

  const startRecording = async () => {
    try {
      // Re-detect mics right before recording to get fresh device list
      await refresh();
      
      // Get fresh device list and pick best mic at recording time
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = devices.filter(
        (d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications"
      );
      
      // Classify and pick best mic fresh
      const btKeywords = ["bluetooth", "airpods", "galaxy buds", "jabra", "bose", "sony wh", "sony wf", "beats", "jbl", "sennheiser momentum"];
      const defaultKeywords = ["built-in", "internal", "default", "integrated", "laptop", "realtek", "hd audio"];
      
      let selectedDeviceId: string | null = null;
      
      // Priority: bluetooth > external > null
      for (const d of audioInputs) {
        const label = d.label.toLowerCase();
        if (btKeywords.some(kw => label.includes(kw))) {
          selectedDeviceId = d.deviceId;
          break;
        }
      }
      if (!selectedDeviceId) {
        for (const d of audioInputs) {
          const label = d.label.toLowerCase();
          if (!defaultKeywords.some(kw => label.includes(kw))) {
            selectedDeviceId = d.deviceId;
            break;
          }
        }
      }

      const constraints: MediaStreamConstraints = selectedDeviceId
        ? { audio: { deviceId: { exact: selectedDeviceId } } }
        : { audio: true };
      
      console.log("[Recording] Requesting mic with deviceId:", selectedDeviceId);
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      
      // Verify which device is actually being used
      const track = stream.getAudioTracks()[0];
      const settings = track.getSettings();
      console.log("[Recording] Actually using device:", settings.deviceId, "label:", track.label);
      
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: "audio/webm" });
        setUploadedFile(new File([blob], "recording.webm", { type: "audio/webm" }));
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.start();
      setMediaRecorder(recorder);
      setRecording(true);
      
      toast({ title: "Recording started", description: `Using: ${track.label || "Default microphone"}` });
    } catch (err) {
      console.error("[Recording] Mic error:", err);
      toast({ title: "Error", description: "Microphone access denied", variant: "destructive" });
    }
  };

  const stopRecording = () => {
    mediaRecorder?.stop();
    setRecording(false); setMediaRecorder(null);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteMeeting(id);
      setLectures((prev) => prev.filter((l) => l.id !== id));
      toast({ title: "Deleted", description: "Meeting removed" });
    } catch (err: any) { toast({ title: "Error", description: err.message, variant: "destructive" }); }
  };

  const handleShareToGroup = async (groupId: string) => {
    if (!selectedLecture) return;
    try {
      await shareMeeting(selectedLecture.id, groupId);
      toast({ title: "Shared!", description: "Meeting notes shared with the team." });
      setShareDialogOpen(false);
    } catch (err: any) { toast({ title: "Error", description: err.message, variant: "destructive" }); }
  };

  const formatUploadDate = (lecture: Meeting) => {
    const dateStr = lecture.recordedAt || lecture.date;
    if (!dateStr) return "N/A";
    return dateStr;
  };

  const filteredLectures = lectures.filter(l => {
    const q = searchQuery.toLowerCase();
    const dateStr = formatUploadDate(l).toLowerCase();
    return (
      l.title.toLowerCase().includes(q) ||
      l.host.toLowerCase().includes(q) ||
      dateStr.includes(q)
    );
  });

  const truncateFilename = (name: string, maxLen = 30) => {
    if (name.length <= maxLen) return name;
    const ext = name.lastIndexOf(".") > 0 ? name.slice(name.lastIndexOf(".")) : "";
    const base = name.slice(0, name.lastIndexOf(".") > 0 ? name.lastIndexOf(".") : name.length);
    const keep = maxLen - ext.length - 3;
    return base.slice(0, Math.max(keep, 8)) + "..." + ext;
  };

  if (loading) return <DashboardSkeleton />;

  return (
    <div className="container py-6 md:py-8 px-4">
      <AnimatedSection>
        <div className="mb-6 md:mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-display text-foreground">
              Welcome back, <span className="text-gradient">{user.name?.split(" ")[0] || "Teammate"}</span> 👋
            </h1>
            <p className="text-sm text-muted-foreground mt-1">Your meeting recordings and call notes</p>
          </div>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="hero" className="gap-2 w-full sm:w-auto">
                <Plus className="h-4 w-4" /> New Meeting
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md glass-card border-border/30 max-h-[90vh] overflow-y-auto neon-border">
              <DialogHeader>
                <DialogTitle className="font-display text-lg">Add a Meeting Recording</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 pt-2">
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Meeting Title *</Label>
                  <Input placeholder="e.g., Weekly Project Sync" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} className="h-12 rounded-xl bg-background/50 border-border/50" />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Meeting Host</Label>
                  <Input placeholder="e.g., Priya Sharma" value={newInstructor} onChange={(e) => setNewInstructor(e.target.value)} className="h-12 rounded-xl bg-background/50 border-border/50" />
                </div>
                <div className="flex gap-3">
                  <Button variant="outline" className="flex-1 gap-2 h-12 rounded-xl" onClick={() => fileRef.current?.click()}>
                    <Upload className="h-4 w-4" /> Upload
                  </Button>
                  <input ref={fileRef} type="file" accept="audio/*" className="hidden" onChange={(e) => { if (e.target.files?.[0]) setUploadedFile(e.target.files[0]); }} />
                  {!recording ? (
                    <Button variant="outline" className="flex-1 gap-2 h-12 rounded-xl" onClick={startRecording}>
                      <Mic className="h-4 w-4" /> Record
                    </Button>
                  ) : (
                    <Button variant="destructive" className="flex-1 gap-2 h-12 rounded-xl" onClick={stopRecording}>
                      <StopCircle className="h-4 w-4" /> Stop
                    </Button>
                  )}
                </div>
                <div className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-all ${
                  bestMic?.type === "bluetooth"
                    ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20"
                    : bestMic?.type === "external"
                    ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20"
                    : "bg-muted/50 text-muted-foreground border border-border/50"
                }`}>
                  <span className={`inline-block h-2 w-2 rounded-full ${
                    bestMic?.type === "bluetooth" || bestMic?.type === "external"
                      ? "bg-emerald-500 animate-pulse"
                      : "bg-muted-foreground"
                  }`} />
                  {getMicLabel()}
                </div>
                {uploadedFile && (
                  <div className="flex items-center gap-3 rounded-xl bg-primary/5 border border-primary/10 px-4 py-3 min-w-0 overflow-hidden neon-border">
                    <FileAudio className="h-4 w-4 text-primary shrink-0" />
                    <span className="text-sm text-foreground truncate flex-1 min-w-0" title={uploadedFile.name}>
                      {truncateFilename(uploadedFile.name)}
                    </span>
                    <button onClick={() => setUploadedFile(null)} className="text-muted-foreground hover:text-destructive transition-colors shrink-0">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <Button onClick={handleUpload} variant="hero" className="w-full h-12" disabled={uploading}>
                  {uploading ? (
                    <span className="flex items-center gap-2">
                      <span className="h-4 w-4 rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground animate-spin" />
                      Uploading...
                    </span>
                  ) : "Analyze Meeting"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </AnimatedSection>

      {/* Search + View */}
      {lectures.length > 0 && (
        <AnimatedSection delay={0.1}>
          <div className="mb-6 flex gap-3 items-center">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input placeholder="Search by title, host, or date..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="pl-11 h-11 rounded-xl bg-card/80 dark:bg-card/60 border-border/40 dark:border-border/50" />
            </div>
            <div className="flex rounded-xl border border-border/30 overflow-hidden bg-secondary/30">
              <button onClick={() => setViewMode("grid")} className={`p-2.5 transition-colors ${viewMode === "grid" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}>
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button onClick={() => setViewMode("list")} className={`p-2.5 transition-colors ${viewMode === "list" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}>
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </AnimatedSection>
      )}

      {lectures.length === 0 ? (
        <AnimatedSection delay={0.15}>
          <div className="glass-card p-8 md:p-12 text-center neon-border">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
              <BookOpen className="h-8 w-8 text-primary" />
            </div>
            <h3 className="text-lg font-semibold font-display text-foreground mb-2">No meetings yet</h3>
            <p className="text-sm text-muted-foreground mb-4">Upload a call recording or record your first meeting to get started.</p>
            <Button variant="hero" onClick={() => setDialogOpen(true)} className="gap-2">
              <Plus className="h-4 w-4" /> Add Meeting
            </Button>
          </div>
        </AnimatedSection>
      ) : (
        <StaggerContainer className={viewMode === "grid" ? "grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" : "space-y-3"}>
          <AnimatePresence>
            {filteredLectures.map((l) => (
              <StaggerItem key={l.id}>
                <GlowCard className={`p-4 md:p-5 cursor-pointer group ${viewMode === "list" ? "flex items-center gap-4" : ""}`}>
                  <div className={`${viewMode === "list" ? "flex-1 min-w-0" : ""}`} onClick={() => navigate(`/meeting/${l.id}`)}>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h3 className="font-semibold text-foreground text-sm truncate flex-1">{l.title}</h3>
                      <Badge variant={l.status === "ready" ? "default" : "secondary"} className="text-[10px] font-mono shrink-0">
                        {l.status}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1"><User className="h-3 w-3" />{l.host}</span>
                      <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{formatUploadDate(l)}</span>
                    </div>
                  </div>
                  <div className={`flex gap-1.5 ${viewMode === "list" ? "" : "mt-3"}`}>
                    <Button variant="ghost" size="sm" className="text-xs gap-1 h-7" onClick={(e) => { e.stopPropagation(); setSelectedLecture(l); setShareDialogOpen(true); }}>
                      <Share2 className="h-3 w-3" />
                    </Button>
                    <Button variant="ghost" size="sm" className="text-xs gap-1 h-7 text-destructive hover:text-destructive" onClick={(e) => { e.stopPropagation(); handleDelete(l.id); }}>
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </GlowCard>
              </StaggerItem>
            ))}
          </AnimatePresence>
        </StaggerContainer>
      )}

      {/* Share Dialog */}
      <Dialog open={shareDialogOpen} onOpenChange={setShareDialogOpen}>
        <DialogContent className="sm:max-w-md glass-card border-border/30 neon-border">
          <DialogHeader>
            <DialogTitle className="font-display">Share Meeting Notes</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            {groups.length === 0 ? (
              <p className="text-sm text-muted-foreground">No groups yet. Create a group first.</p>
            ) : (
              groups.map(g => (
                <button
                  key={g.id}
                  onClick={() => handleShareToGroup(g.id)}
                  className="w-full text-left p-3 rounded-xl bg-secondary/30 hover:bg-secondary/50 border border-border/20 transition-colors"
                >
                  <p className="text-sm font-medium text-foreground">{g.name}</p>
                  <p className="text-xs text-muted-foreground">{g.emails.length} members</p>
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Dashboard;
