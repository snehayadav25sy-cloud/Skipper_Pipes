import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Users2, Trash2, Edit2, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { isAuthenticated, getTeams, createTeam, updateTeam, deleteTeam, searchUsers, type Team } from "@/lib/api";
import HeroBlob from "@/components/HeroBlob";
import { AnimatedSection, StaggerContainer, StaggerItem, GlowCard } from "@/components/AnimatedComponents";
import { Badge } from "@/components/ui/badge";

const StudentGroups = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [groups, setGroups] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editGroup, setEditGroup] = useState<Team | null>(null);
  const [name, setName] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [emails, setEmails] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<{ email: string; name: string }[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isAuthenticated()) { navigate("/login"); return; }
    fetchGroups();
  }, []);

  const fetchGroups = async () => {
    try { setGroups(await getTeams()); } catch {}
    finally { setLoading(false); }
  };

  const addEmail = (email?: string) => {
    const e = (email || emailInput).trim();
    if (e && !emails.includes(e)) { setEmails(prev => [...prev, e]); setEmailInput(""); setSuggestions([]); setShowSuggestions(false); }
  };

  const handleEmailInputChange = useCallback((value: string) => {
    setEmailInput(value);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (value.trim().length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    setSuggestionsLoading(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await searchUsers(value.trim());
        const filtered = results.filter(r => !emails.includes(r.email));
        setSuggestions(filtered);
        setShowSuggestions(filtered.length > 0);
      } catch {
        setSuggestions([]);
        setShowSuggestions(false);
      } finally {
        setSuggestionsLoading(false);
      }
    }, 300);
  }, [emails]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (suggestionsRef.current && !suggestionsRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const removeEmail = (e: string) => setEmails(prev => prev.filter(x => x !== e));

  const handleSave = async () => {
    if (!name) { toast({ title: "Error", description: "Team name required", variant: "destructive" }); return; }
    try {
      if (editGroup) {
        await updateTeam(editGroup.id, name, emails);
        toast({ title: "Updated" });
      } else {
        await createTeam(name, emails);
        toast({ title: "Team created!" });
      }
      setDialogOpen(false); setName(""); setEmails([]); setEditGroup(null);
      fetchGroups();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  };

  const handleDelete = async (id: string) => {
    try { await deleteTeam(id); setGroups(p => p.filter(g => g.id !== id)); toast({ title: "Deleted" }); }
    catch (err: any) { toast({ title: "Error", description: err.message, variant: "destructive" }); }
  };

  const openEdit = (g: Team) => {
    setEditGroup(g); setName(g.name); setEmails(g.emails); setDialogOpen(true);
  };

  return (
    <div className="relative min-h-[calc(100vh-4rem)]">
      <HeroBlob />
      <div className="container py-6 md:py-8 px-4">
        <AnimatedSection>
          <div className="mb-6 md:mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold font-display text-foreground">Teams</h1>
              <p className="text-sm text-muted-foreground mt-1">Manage the people you share meeting notes with</p>
            </div>
            <Dialog open={dialogOpen} onOpenChange={(o) => { setDialogOpen(o); if (!o) { setEditGroup(null); setName(""); setEmails([]); } }}>
              <DialogTrigger asChild>
                <Button variant="hero" className="gap-2 w-full sm:w-auto"><Plus className="h-4 w-4" /> New Team</Button>
              </DialogTrigger>
              <DialogContent className="glass-card border-border/30 neon-border max-h-[90vh] overflow-y-auto">
                <DialogHeader><DialogTitle className="font-display">{editGroup ? "Edit Team" : "Create Team"}</DialogTitle></DialogHeader>
                <div className="space-y-4 pt-2">
                  <div className="space-y-2">
                    <Label>Team Name</Label>
                    <Input placeholder="e.g., Product Team" value={name} onChange={e => setName(e.target.value)} className="h-12 rounded-xl bg-background/50 border-border/50" />
                  </div>
                  <div className="space-y-2">
                    <Label>Add Members</Label>
                    <div className="relative" ref={suggestionsRef}>
                      <div className="flex gap-2">
                        <Input
                          placeholder="Type email or name to search..."
                          value={emailInput}
                          onChange={e => handleEmailInputChange(e.target.value)}
                          onKeyDown={e => e.key === "Enter" && (e.preventDefault(), addEmail())}
                          onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
                          className="h-12 rounded-xl bg-background/50 border-border/50"
                        />
                        <Button variant="outline" className="h-12 rounded-xl shrink-0" onClick={() => addEmail()}><UserPlus className="h-4 w-4" /></Button>
                      </div>
                      {showSuggestions && suggestions.length > 0 && (
                        <div className="absolute z-50 top-full left-0 right-12 mt-1 bg-popover border border-border/50 rounded-xl shadow-lg overflow-hidden max-h-48 overflow-y-auto">
                          {suggestions.map((s) => (
                            <button
                              key={s.email}
                              type="button"
                              className="w-full text-left px-4 py-2.5 hover:bg-accent/50 transition-colors flex items-center justify-between gap-2 border-b border-border/10 last:border-0"
                              onClick={() => addEmail(s.email)}
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-foreground truncate">{s.name}</p>
                                <p className="text-xs text-muted-foreground truncate font-mono">{s.email}</p>
                              </div>
                              <UserPlus className="h-3.5 w-3.5 text-primary shrink-0" />
                            </button>
                          ))}
                        </div>
                      )}
                      {suggestionsLoading && emailInput.trim().length >= 2 && (
                        <div className="absolute z-50 top-full left-0 right-12 mt-1 bg-popover border border-border/50 rounded-xl shadow-lg px-4 py-3">
                          <p className="text-xs text-muted-foreground">Searching...</p>
                        </div>
                      )}
                    </div>
                  </div>
                  {emails.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {emails.map(e => (
                        <Badge key={e} variant="secondary" className="gap-1 pr-1.5">
                          {e}
                          <button onClick={() => removeEmail(e)} className="hover:text-destructive"><X className="h-3 w-3" /></button>
                        </Badge>
                      ))}
                    </div>
                  )}
                  <Button variant="hero" className="w-full h-12" onClick={handleSave}>{editGroup ? "Update" : "Create"} Team</Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </AnimatedSection>

        {loading ? (
          <div className="text-center py-12 text-muted-foreground">Loading...</div>
        ) : groups.length === 0 ? (
          <AnimatedSection className="text-center py-16">
            <div className="glass-card inline-block p-8 md:p-12 neon-border">
              <Users2 className="h-12 w-12 text-primary mx-auto mb-4" />
              <h3 className="text-lg font-semibold font-display text-foreground mb-2">No teams yet</h3>
              <p className="text-sm text-muted-foreground mb-4">Create a team to share meeting notes and recordings.</p>
              <Button variant="hero" className="gap-2" onClick={() => setDialogOpen(true)}><Plus className="h-4 w-4" /> Create Team</Button>
            </div>
          </AnimatedSection>
        ) : (
          <StaggerContainer className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {groups.map(g => (
              <StaggerItem key={g.id}>
                <GlowCard className="p-5">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
                        <Users2 className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <h3 className="font-semibold font-display text-foreground text-sm">{g.name}</h3>
                        <p className="text-xs text-muted-foreground">{g.emails.length} member{g.emails.length !== 1 ? "s" : ""}</p>
                      </div>
                    </div>
                  </div>
                  {g.emails.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-4">
                      {g.emails.slice(0, 3).map(e => (
                        <Badge key={e} variant="secondary" className="text-[10px] font-mono">{e}</Badge>
                      ))}
                      {g.emails.length > 3 && <Badge variant="secondary" className="text-[10px]">+{g.emails.length - 3}</Badge>}
                    </div>
                  )}
                  <div className="flex gap-2 pt-3 border-t border-border/20">
                    <Button variant="ghost" size="sm" className="text-xs gap-1" onClick={() => openEdit(g)}><Edit2 className="h-3 w-3" /> Edit</Button>
                    <Button variant="ghost" size="sm" className="text-xs text-destructive gap-1" onClick={() => handleDelete(g.id)}><Trash2 className="h-3 w-3" /> Delete</Button>
                  </div>
                </GlowCard>
              </StaggerItem>
            ))}
          </StaggerContainer>
        )}
      </div>
    </div>
  );
};

export default StudentGroups;
