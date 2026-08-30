import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Share2, User, Clock, BookOpen } from "lucide-react";
import { isAuthenticated, getSharedMeetings, type SharedMeeting } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import HeroBlob from "@/components/HeroBlob";
import { AnimatedSection, StaggerContainer, StaggerItem, GlowCard } from "@/components/AnimatedComponents";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const SharedLectures = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [lectures, setLectures] = useState<SharedMeeting[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isAuthenticated()) { navigate("/login"); return; }
    fetchShared();
  }, []);

  const fetchShared = async () => {
    try { setLectures(await getSharedMeetings()); } catch (err: any) { toast({ title: "Error", description: err.message, variant: "destructive" }); }
    finally { setLoading(false); }
  };

  return (
    <div className="relative min-h-[calc(100vh-4rem)]">
      <HeroBlob />
      <div className="container py-6 md:py-8 px-4">
        <AnimatedSection>
          <div className="mb-6 md:mb-8">
            <h1 className="text-xl sm:text-2xl font-bold font-display text-foreground">Shared Meeting Notes</h1>
            <p className="text-sm text-muted-foreground mt-1">Meeting analyses shared with you by your team</p>
          </div>
        </AnimatedSection>

        {loading ? (
          <div className="text-center py-12 text-muted-foreground">Loading...</div>
        ) : lectures.length === 0 ? (
          <AnimatedSection className="text-center py-16">
            <div className="glass-card inline-block p-8 md:p-12 neon-border">
              <Share2 className="h-12 w-12 text-primary mx-auto mb-4" />
              <h3 className="text-lg font-semibold font-display text-foreground mb-2">No shared notes</h3>
              <p className="text-sm text-muted-foreground mb-4">When someone shares meeting notes with you, they will appear here.</p>
              <Link to="/dashboard">
                <Button variant="hero" className="gap-2"><BookOpen className="h-4 w-4" /> Go to Dashboard</Button>
              </Link>
            </div>
          </AnimatedSection>
        ) : (
          <StaggerContainer className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {lectures.map(l => (
              <StaggerItem key={l.id}>
                <div onClick={() => navigate(`/meeting/${l.meetingId}`)} className="cursor-pointer">
                <GlowCard className="p-5">
                  <Badge variant="secondary" className="text-[10px] font-mono mb-3">Shared</Badge>
                  <h3 className="font-semibold font-display text-foreground text-sm truncate">{l.meetingTitle}</h3>
                  <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><User className="h-3 w-3" />{l.shared_by_name}</span>
                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{new Date(l.shared_at).toLocaleDateString()}</span>
                  </div>
                </GlowCard>
                </div>
              </StaggerItem>
            ))}
          </StaggerContainer>
        )}
      </div>
    </div>
  );
};

export default SharedLectures;
