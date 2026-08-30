import { useState, useRef, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MessageSquare, Send, Plus, Bot, User, X, Trash2, Sparkles, FileText, ListChecks, Brain, CheckCircle2 } from "lucide-react";
import { chatWithAssistant, getChatSessions, createChatSession, deleteChatSession, type ChatMessage, type ChatSession } from "@/lib/api";
import { ScrollArea } from "@/components/ui/scroll-area";
import { motion, AnimatePresence } from "framer-motion";

interface MeetingChatbotProps {
  meetingId: string;
  context: string;
}

const prebuiltPrompts = [
  { icon: FileText, label: "Summarize key points", prompt: "Summarize the key points of this meeting in concise bullet points." },
  { icon: ListChecks, label: "List action items", prompt: "What action items, owners, and due dates were agreed in this meeting?" },
  { icon: CheckCircle2, label: "Review decisions", prompt: "What decisions were made and what context supports each one?" },
  { icon: Brain, label: "Open questions", prompt: "What questions or risks remain unresolved after this meeting?" },
];

const LectureChatbot = ({ meetingId, context }: MeetingChatbotProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadSessions();
  }, [meetingId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const loadSessions = async () => {
    try {
      const s = await getChatSessions(meetingId);
      setSessions(s);
      if (s.length > 0) { setActiveSession(s[0].id); setMessages(s[0].messages || []); }
    } catch {}
  };

  const handleNewSession = async () => {
    try {
      const s = await createChatSession(meetingId, `Chat ${sessions.length + 1}`);
      setSessions(prev => [s, ...prev]);
      setActiveSession(s.id);
      setMessages([]);
    } catch {}
  };

  const handleDeleteSession = async (sessionId: string) => {
    try {
      await deleteChatSession(meetingId, sessionId);
      setSessions(prev => prev.filter(s => s.id !== sessionId));
      if (activeSession === sessionId) {
        const remaining = sessions.filter(s => s.id !== sessionId);
        if (remaining.length > 0) {
          setActiveSession(remaining[0].id);
          setMessages(remaining[0].messages || []);
        } else {
          setActiveSession("");
          setMessages([]);
        }
      }
    } catch {}
  };

  const handleSend = async (text?: string) => {
    const msg = text || input;
    if (!msg.trim() || loading) return;
    const userMsg: ChatMessage = { role: "user", content: msg };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setLoading(true);
    try {
      let sid = activeSession;
      if (!sid) {
        const s = await createChatSession(meetingId, "Chat 1");
        setSessions(prev => [s, ...prev]);
        sid = s.id;
        setActiveSession(sid);
      }
      const data = await chatWithAssistant(meetingId, sid, msg, context);
      setMessages(prev => [...prev, { role: "assistant", content: data.reply }]);
    } catch {
      setMessages(prev => [...prev, { role: "assistant", content: "Sorry, I couldn't process that. Please try again." }]);
    } finally { setLoading(false); }
  };

  return (
    <>
      {/* Floating Widget Button */}
      <AnimatePresence>
        {!isOpen && (
          <motion.button
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0 }}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setIsOpen(true)}
            className="fixed bottom-4 right-4 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-primary shadow-lg btn-glow"
          >
            <MessageSquare className="h-6 w-6 text-primary-foreground" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Chat Window */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="fixed bottom-4 right-4 z-50 w-[92vw] max-w-md"
          >
            <Card className="glass-card border-border/40 dark:border-border/50 flex flex-col overflow-hidden" style={{ height: "min(75vh, 580px)" }}>
              {/* Header with gradient accent */}
              <CardHeader className="pb-2 flex-shrink-0 bg-gradient-to-r from-primary/5 via-transparent to-accent/5 border-b border-border/20 dark:border-border/40">
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2.5 text-base">
                    <div className="h-8 w-8 rounded-xl bg-primary/10 flex items-center justify-center">
                      <Sparkles className="h-4 w-4 text-primary" />
                    </div>
                    <div>
                    <span className="font-display text-sm font-semibold text-foreground">AI Meeting Assistant</span>
                      <p className="text-[10px] text-muted-foreground font-normal">Powered by Skipper Pipes AI</p>
                    </div>
                  </CardTitle>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={handleNewSession} className="gap-1 text-xs h-7 px-2 rounded-lg">
                      <Plus className="h-3 w-3" /> New
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setIsOpen(false)} className="h-7 w-7 rounded-lg">
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                {sessions.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 mt-2">
                    {sessions.map(s => (
                      <div
                        key={s.id}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-all cursor-pointer border ${
                          activeSession === s.id
                            ? "bg-primary/10 text-primary border-primary/20 dark:border-primary/30"
                            : "bg-secondary/50 text-muted-foreground hover:text-foreground border-transparent hover:border-border/30"
                        }`}
                      >
                        <button
                          onClick={() => { setActiveSession(s.id); setMessages(s.messages || []); }}
                          className="truncate max-w-[80px]"
                        >
                          {s.title}
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDeleteSession(s.id); }}
                          className="text-muted-foreground hover:text-destructive transition-colors ml-0.5 flex-shrink-0"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </CardHeader>
              <CardContent className="flex-1 flex flex-col min-h-0 pb-3 px-3 pt-2">
                <ScrollArea className="flex-1 pr-2 mb-2">
                  <div ref={scrollRef} className="space-y-3">
                    {messages.length === 0 && (
                      <div className="py-4 space-y-4">
                        {/* Branded empty state */}
                        <div className="text-center">
                          <div className="mx-auto mb-3 h-12 w-12 rounded-2xl bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center">
                            <Bot className="h-6 w-6 text-primary" />
                          </div>
                          <p className="text-sm font-semibold text-foreground font-display">How can I help with this meeting?</p>
                          <p className="text-xs text-muted-foreground mt-1">Ask about decisions, action items, or discussion points</p>
                        </div>
                        {/* Prebuilt prompts */}
                        <div className="grid grid-cols-2 gap-2">
                          {prebuiltPrompts.map((p, i) => (
                            <button
                              key={i}
                              onClick={() => handleSend(p.prompt)}
                              className="flex items-start gap-2 p-2.5 rounded-xl bg-secondary/40 dark:bg-secondary/60 border border-border/20 dark:border-border/40 hover:bg-secondary/70 dark:hover:bg-secondary/80 hover:border-primary/20 transition-all text-left group"
                            >
                              <p.icon className="h-3.5 w-3.5 text-primary mt-0.5 shrink-0" />
                              <span className="text-[11px] text-muted-foreground group-hover:text-foreground leading-tight">{p.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {messages.map((m, i) => (
                      <div key={i} className={`flex gap-2 ${m.role === "user" ? "justify-end" : ""}`}>
                        {m.role === "assistant" && (
                          <div className="h-6 w-6 rounded-lg bg-gradient-to-br from-primary/15 to-accent/10 flex items-center justify-center shrink-0 mt-0.5">
                            <Bot className="h-3 w-3 text-primary" />
                          </div>
                        )}
                        <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${
                          m.role === "user"
                            ? "bg-primary text-primary-foreground rounded-br-md"
                            : "bg-secondary/50 dark:bg-secondary/70 text-foreground rounded-bl-md border border-border/20 dark:border-border/40"
                        }`}>
                          {m.content}
                        </div>
                        {m.role === "user" && (
                          <div className="h-6 w-6 rounded-lg bg-secondary dark:bg-secondary/80 flex items-center justify-center shrink-0 mt-0.5">
                            <User className="h-3 w-3 text-muted-foreground" />
                          </div>
                        )}
                      </div>
                    ))}
                    {loading && (
                      <div className="flex gap-2">
                        <div className="h-6 w-6 rounded-lg bg-gradient-to-br from-primary/15 to-accent/10 flex items-center justify-center shrink-0">
                          <Bot className="h-3 w-3 text-primary" />
                        </div>
                        <div className="bg-secondary/50 dark:bg-secondary/70 rounded-2xl rounded-bl-md px-4 py-3 border border-border/20 dark:border-border/40">
                          <div className="flex gap-1">
                            <span className="h-2 w-2 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: "0ms" }} />
                            <span className="h-2 w-2 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: "150ms" }} />
                            <span className="h-2 w-2 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: "300ms" }} />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </ScrollArea>
                <div className="flex gap-2 flex-shrink-0">
                  <Input
                    placeholder="Ask about this meeting..."
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && handleSend()}
                    className="rounded-xl bg-background/50 dark:bg-background/80 border-border/40 dark:border-border/50 h-9 text-sm"
                    disabled={loading}
                  />
                  <Button variant="hero" size="icon" onClick={() => handleSend()} disabled={loading || !input.trim()} className="shrink-0 rounded-xl h-9 w-9">
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default LectureChatbot;
