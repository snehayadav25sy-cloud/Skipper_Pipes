import { Link } from "react-router-dom";
import { Activity, FileText, ListChecks, CheckCircle2, Share2, ScrollText, ArrowRight, Users, Sparkles, Zap, Star, Brain, Shield, TrendingUp, Play, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import HeroBlob from "@/components/HeroBlob";
import Footer from "@/components/Footer";
import { AnimatedSection, StaggerContainer, StaggerItem, HoverCard, FloatingElement, ScaleOnHover, GlowCard } from "@/components/AnimatedComponents";
import { motion } from "framer-motion";
import { isAuthenticated } from "@/lib/api";

const stats = [
  { value: "90%", label: "Less time on follow-ups", icon: TrendingUp },
  { value: "10+", label: "Action items per meeting", icon: CheckCircle2 },
  { value: "500+", label: "Teams stay aligned", icon: Users },
];

const features = [
  { icon: FileText, title: "Clear Summaries", desc: "Capture the purpose, highlights, and outcomes of every conversation.", color: "from-primary/20 to-neon-blue/20" },
  { icon: ListChecks, title: "Action Items", desc: "Turn discussion into assigned, trackable next steps in seconds.", color: "from-success/20 to-primary/20" },
  { icon: Brain, title: "Decision Tracking", desc: "Surface decisions, open questions, and the context behind them.", color: "from-accent/20 to-warning/20" },
  { icon: ScrollText, title: "Accurate Transcripts", desc: "Searchable, speaker-labelled transcripts keep every detail available.", color: "from-info/20 to-primary/20" },
  { icon: Share2, title: "Team Sharing", desc: "Share a meeting analysis with the people who need it.", color: "from-warning/20 to-accent/20" },
  { icon: Sparkles, title: "AI Meeting Assistant", desc: "Ask focused questions about what was agreed, assigned, or discussed.", color: "from-destructive/20 to-accent/20" },
];

const steps = [
  { num: "01", title: "Upload or Record", desc: "Add a call recording or capture a live meeting directly in your browser.", icon: Play },
  { num: "02", title: "AI Organizes", desc: "Skipper Pipes identifies discussion points, decisions, and action items.", icon: Brain },
  { num: "03", title: "Align & Share", desc: "Review the meeting notes and share a single source of truth with your team.", icon: Share2 },
];

const testimonials = [
  { name: "Aarav S.", role: "Project Manager", quote: "Skipper Pipes turns our calls into a reliable action plan before the next meeting starts.", avatar: "AS" },
  { name: "Maya R.", role: "Operations Lead", quote: "Sharing a clear meeting summary has made cross-team handoffs much smoother.", avatar: "MR" },
  { name: "Rohan K.", role: "Sales Director", quote: "The decision and follow-up capture keeps everyone focused on what happens next.", avatar: "RK" },
];

const Index = () => {
  const loggedIn = isAuthenticated();

  return (
    <div className="relative min-h-screen overflow-hidden">
      <HeroBlob />
      <section className="relative px-4 pt-16 pb-20 md:pt-24 md:pb-32 lg:pt-28 lg:pb-36">
        <div className="container max-w-6xl mx-auto"><div className="flex flex-col items-center text-center">
          <AnimatedSection variant="scaleIn"><FloatingElement><div className="mb-6 flex h-16 w-16 md:h-20 md:w-20 items-center justify-center rounded-3xl bg-primary neon-glow"><Activity className="h-8 w-8 md:h-10 md:w-10 text-primary-foreground" /></div></FloatingElement></AnimatedSection>
          <AnimatedSection delay={0.1}><div className="inline-flex items-center gap-2 rounded-full bg-primary/10 border border-primary/20 px-4 py-1.5 mb-6 neon-border"><Sparkles className="h-3.5 w-3.5 text-primary" /><span className="text-xs font-semibold text-primary tracking-wide uppercase font-mono">AI-Powered Meeting Intelligence</span></div></AnimatedSection>
          <AnimatedSection delay={0.15}><h1 className="mb-5 text-3xl sm:text-4xl md:text-5xl lg:text-7xl font-extrabold font-display tracking-tight text-foreground leading-[1.1]">Turn Every Conversation<span className="block text-gradient mt-1">Into Clear Next Steps</span></h1></AnimatedSection>
          <AnimatedSection delay={0.25}><p className="mx-auto mb-8 md:mb-10 max-w-xl text-sm sm:text-base text-muted-foreground leading-relaxed md:text-lg px-4">Skipper Pipes turns meeting and call recordings into concise notes, decisions, action items, and searchable transcripts.</p></AnimatedSection>
          <AnimatedSection delay={0.35}><div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full px-4 sm:px-0">{loggedIn ? <Link to="/dashboard" className="w-full sm:w-auto"><Button variant="hero" size="xl" className="gap-2 text-base w-full sm:w-auto"><CheckCircle2 className="h-5 w-5" /> Open Meetings <ArrowRight className="h-5 w-5" /></Button></Link> : <><Link to="/signup" className="w-full sm:w-auto"><Button variant="hero" size="xl" className="gap-2 text-base w-full sm:w-auto"><CheckCircle2 className="h-5 w-5" /> Get Started <ArrowRight className="h-5 w-5" /></Button></Link><Link to="/login" className="w-full sm:w-auto"><Button size="xl" variant="glass" className="gap-2 text-base w-full sm:w-auto">Sign In <ChevronRight className="h-4 w-4" /></Button></Link></>}</div></AnimatedSection>
          <StaggerContainer className="mt-16 md:mt-20 grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4 w-full max-w-2xl px-4 sm:px-0">{stats.map((stat) => <StaggerItem key={stat.label}><ScaleOnHover><div className="glass-card p-4 md:p-5 text-center card-hover-lift neon-border"><div className="mx-auto mb-2 md:mb-3 flex h-10 w-10 md:h-11 md:w-11 items-center justify-center rounded-xl bg-primary/10"><stat.icon className="h-5 w-5 text-primary" /></div><div className="text-xl md:text-2xl lg:text-3xl font-extrabold font-display text-foreground neon-text">{stat.value}</div><div className="mt-1 text-xs text-muted-foreground font-medium">{stat.label}</div></div></ScaleOnHover></StaggerItem>)}</StaggerContainer>
        </div></div>
      </section>

      <section className="relative px-4 py-16 md:py-24"><div className="grid-pattern absolute inset-0 opacity-30 pointer-events-none" /><div className="container relative max-w-6xl"><AnimatedSection className="text-center mb-12 md:mb-16"><div className="inline-flex items-center gap-2 rounded-full bg-secondary border border-border/50 px-4 py-1.5 mb-5"><Zap className="h-3.5 w-3.5 text-accent" /><span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide font-mono">Built for better follow-through</span></div><h2 className="text-2xl sm:text-3xl md:text-5xl font-bold font-display text-foreground">Meeting Intelligence</h2><p className="mt-3 text-muted-foreground max-w-md mx-auto text-sm md:text-base">Everything your team needs after the call ends.</p></AnimatedSection><StaggerContainer className="grid gap-3 md:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">{features.map((feature) => <StaggerItem key={feature.title}><HoverCard className="h-full"><GlowCard className="p-5 md:p-6 h-full"><div className={`mb-4 flex h-11 w-11 md:h-12 md:w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${feature.color}`}><feature.icon className="h-5 w-5 md:h-6 md:w-6 text-foreground" /></div><h3 className="mb-2 text-base md:text-lg font-semibold font-display text-foreground">{feature.title}</h3><p className="text-sm leading-relaxed text-muted-foreground">{feature.desc}</p></GlowCard></HoverCard></StaggerItem>)}</StaggerContainer></div></section>

      <section className="relative px-4 py-16 md:py-24"><div className="container max-w-5xl"><AnimatedSection className="text-center mb-12 md:mb-16"><h2 className="text-2xl sm:text-3xl md:text-5xl font-bold font-display text-foreground">How It Works</h2><p className="mt-3 text-muted-foreground text-sm md:text-base">Three steps to more productive meetings</p></AnimatedSection><div className="grid gap-6 md:gap-8 grid-cols-1 md:grid-cols-3">{steps.map((item, index) => <AnimatedSection key={item.num} delay={index * 0.15}><div className="relative text-center group"><motion.div className="mx-auto mb-5 flex h-16 w-16 md:h-20 md:w-20 items-center justify-center rounded-3xl bg-primary text-primary-foreground neon-glow" whileHover={{ scale: 1.1, rotate: 5 }} transition={{ type: "spring", stiffness: 300 }}><item.icon className="h-7 w-7 md:h-8 md:w-8" /></motion.div><span className="absolute -top-2 right-4 md:-right-2 md:right-auto md:-left-2 text-4xl md:text-5xl font-extrabold font-display text-primary/10">{item.num}</span><h3 className="text-base md:text-lg font-semibold font-display text-foreground mb-2">{item.title}</h3><p className="text-sm text-muted-foreground leading-relaxed">{item.desc}</p></div></AnimatedSection>)}</div></div></section>

      <section className="relative px-4 py-16 md:py-24"><div className="container max-w-5xl"><AnimatedSection className="text-center mb-12"><div className="inline-flex items-center gap-2 rounded-full bg-primary/10 border border-primary/20 px-4 py-1.5 mb-5"><Star className="h-3.5 w-3.5 text-primary" /><span className="text-xs font-semibold text-primary uppercase tracking-wide font-mono">Team stories</span></div><h2 className="text-2xl sm:text-3xl md:text-5xl font-bold font-display text-foreground">Built for teams that follow through</h2></AnimatedSection><StaggerContainer className="grid gap-4 grid-cols-1 md:grid-cols-3">{testimonials.map((testimonial) => <StaggerItem key={testimonial.name}><GlowCard className="p-6"><div className="flex items-center gap-3 mb-4"><div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-sm font-bold text-primary">{testimonial.avatar}</div><div><p className="font-semibold text-foreground text-sm">{testimonial.name}</p><p className="text-xs text-muted-foreground">{testimonial.role}</p></div></div><div className="flex gap-0.5 mb-3">{[...Array(5)].map((_, index) => <Star key={index} className="h-3.5 w-3.5 text-warning fill-warning" />)}</div><p className="text-sm text-muted-foreground leading-relaxed italic">&quot;{testimonial.quote}&quot;</p></GlowCard></StaggerItem>)}</StaggerContainer></div></section>

      <section className="relative px-4 py-16 md:py-24"><div className="container max-w-3xl"><AnimatedSection><div className="glass-card p-8 md:p-12 text-center neon-border"><div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary neon-glow"><Shield className="h-7 w-7 text-primary-foreground" /></div><h2 className="text-2xl md:text-4xl font-bold font-display text-foreground mb-4">Ready for meetings that move work forward?</h2><p className="text-muted-foreground mb-8 max-w-md mx-auto text-sm md:text-base">Capture every decision and next step with Skipper Pipes.</p><Link to={loggedIn ? "/dashboard" : "/signup"}><Button variant="hero" size="xl" className="gap-2 text-base">{loggedIn ? "Open Meetings" : "Get Started"} <ArrowRight className="h-5 w-5" /></Button></Link></div></AnimatedSection></div></section>
      <Footer />
    </div>
  );
};

export default Index;
