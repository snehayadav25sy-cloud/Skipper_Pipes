import { useState } from "react";
import { Mail, Send, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import HeroBlob from "@/components/HeroBlob";
import Footer from "@/components/Footer";
import { submitContact } from "@/lib/api";
import { AnimatedSection, GlowCard } from "@/components/AnimatedComponents";

const Contact = () => {
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "" });
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const update = (key: string, val: string) => setForm(p => ({ ...p, [key]: val }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.email || !form.subject || !form.message) {
      toast({ title: "Error", description: "All fields are required", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      await submitContact(form.name, form.email, form.subject, form.message);
      toast({ title: "Message sent!", description: "We'll get back to you soon." });
      setForm({ name: "", email: "", subject: "", message: "" });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const contactInfo = [
    { icon: Mail, label: "Email", value: "skipperpipeswebsupport@gmail.com" },
  ];

  return (
    <div className="relative min-h-screen">
      <HeroBlob />
      <div className="container max-w-5xl py-12 md:py-20 px-4">
        <AnimatedSection className="text-center mb-10 md:mb-14">
          <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 border border-primary/20 px-4 py-1.5 mb-5 neon-border">
            <MessageSquare className="h-3.5 w-3.5 text-primary" />
            <span className="text-xs font-semibold text-primary uppercase tracking-wide font-mono">Get in Touch</span>
          </div>
          <h1 className="text-2xl sm:text-3xl md:text-5xl font-bold font-display text-foreground">Contact Us</h1>
          <p className="mt-3 text-muted-foreground max-w-md mx-auto text-sm md:text-base">
            Have questions? We'd love to hear from you.
          </p>
        </AnimatedSection>

        <div className="grid gap-6 md:gap-8 grid-cols-1 lg:grid-cols-5">
          {/* Info */}
          <div className="lg:col-span-2 space-y-4">
            {contactInfo.map(c => (
              <AnimatedSection key={c.label}>
                <GlowCard className="p-5">
                  <div className="flex items-center gap-4">
                    <div className="h-11 w-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                      <c.icon className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground font-mono uppercase">{c.label}</p>
                      <p className="text-sm font-medium text-foreground">{c.value}</p>
                    </div>
                  </div>
                </GlowCard>
              </AnimatedSection>
            ))}
          </div>

          {/* Form */}
          <AnimatedSection className="lg:col-span-3" delay={0.1}>
            <div className="glass-card p-6 md:p-8 neon-border">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">Name</Label>
                    <Input placeholder="Your name" value={form.name} onChange={e => update("name", e.target.value)} className="h-12 rounded-xl bg-background/50 border-border/50" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">Email</Label>
                    <Input type="email" placeholder="you@email.com" value={form.email} onChange={e => update("email", e.target.value)} className="h-12 rounded-xl bg-background/50 border-border/50" />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Subject</Label>
                  <Input placeholder="How can we help?" value={form.subject} onChange={e => update("subject", e.target.value)} className="h-12 rounded-xl bg-background/50 border-border/50" />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Message</Label>
                  <Textarea placeholder="Tell us more..." value={form.message} onChange={e => update("message", e.target.value)} className="min-h-[120px] rounded-xl bg-background/50 border-border/50 resize-none" />
                </div>
                <Button type="submit" variant="hero" className="w-full h-12 gap-2" disabled={loading}>
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <span className="h-4 w-4 rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground animate-spin" />
                      Sending...
                    </span>
                  ) : (
                    <>Send Message <Send className="h-4 w-4" /></>
                  )}
                </Button>
              </form>
            </div>
          </AnimatedSection>
        </div>
      </div>
      <Footer />
    </div>
  );
};

export default Contact;
