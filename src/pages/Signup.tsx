import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, Eye, EyeOff, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import HeroBlob from "@/components/HeroBlob";
import { signup } from "@/lib/api";
import { AnimatedSection } from "@/components/AnimatedComponents";
import { motion } from "framer-motion";

const Signup = () => {
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", password: "", confirmPassword: "" });
  const [agreed, setAgreed] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  const update = (key: string, val: string) => setForm((p) => ({ ...p, [key]: val }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.firstName || !form.lastName || !form.email || !form.password) {
      toast({ title: "Error", description: "Please fill in all fields", variant: "destructive" });
      return;
    }
    if (form.password !== form.confirmPassword) {
      toast({ title: "Error", description: "Passwords do not match", variant: "destructive" });
      return;
    }
    if (form.password.length < 8) {
      toast({ title: "Error", description: "Password must be at least 8 characters", variant: "destructive" });
      return;
    }
    if (!agreed) {
      toast({ title: "Error", description: "Please agree to the terms", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      await signup(form.firstName, form.lastName, form.email, form.password);
      toast({ title: "Welcome!", description: "Account created successfully" });
      navigate("/dashboard");
    } catch (err: any) {
      toast({ title: "Error", description: err.message || "Signup failed", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-8">
      <HeroBlob />
      <AnimatedSection className="relative z-10 w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <motion.div
            className="mb-5 flex h-16 w-16 items-center justify-center rounded-3xl bg-primary neon-glow"
            whileHover={{ scale: 1.1, rotate: -8 }}
            transition={{ type: "spring", stiffness: 300 }}
          >
            <Activity className="h-8 w-8 text-primary-foreground" />
          </motion.div>
          <h1 className="text-2xl font-bold font-display text-foreground">Join Skipper Pipes</h1>
          <p className="mt-1.5 text-muted-foreground text-sm">Create your account to capture clearer meeting notes</p>
        </div>

        <div className="glass-card p-6 md:p-8 neon-border">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="firstName" className="text-sm font-medium">First Name</Label>
                <Input id="firstName" placeholder="Jane" value={form.firstName} onChange={(e) => update("firstName", e.target.value)} className="h-12 rounded-xl bg-background/50 border-border/50" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastName" className="text-sm font-medium">Last Name</Label>
                <Input id="lastName" placeholder="Doe" value={form.lastName} onChange={(e) => update("lastName", e.target.value)} className="h-12 rounded-xl bg-background/50 border-border/50" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email" className="text-sm font-medium">Email</Label>
              <Input id="email" type="email" placeholder="jane@company.com" value={form.email} onChange={(e) => update("email", e.target.value)} className="h-12 rounded-xl bg-background/50 border-border/50" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm font-medium">Password</Label>
              <div className="relative">
                <Input id="password" type={showPw ? "text" : "password"} placeholder="At least 8 characters" value={form.password} onChange={(e) => update("password", e.target.value)} className="h-12 rounded-xl pr-11 bg-background/50 border-border/50" />
                <button type="button" className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors" onClick={() => setShowPw(!showPw)}>
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword" className="text-sm font-medium">Confirm Password</Label>
              <div className="relative">
                <Input id="confirmPassword" type={showConfirmPw ? "text" : "password"} placeholder="Confirm password" value={form.confirmPassword} onChange={(e) => update("confirmPassword", e.target.value)} className="h-12 rounded-xl pr-11 bg-background/50 border-border/50" />
                <button type="button" className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors" onClick={() => setShowConfirmPw(!showConfirmPw)}>
                  {showConfirmPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="flex items-start gap-2 pt-1">
              <Checkbox id="terms" checked={agreed} onCheckedChange={(c) => setAgreed(c === true)} className="mt-0.5" />
              <Label htmlFor="terms" className="text-xs text-muted-foreground leading-relaxed cursor-pointer">
                I agree to the Terms of Service and Privacy Policy
              </Label>
            </div>
            <Button type="submit" variant="hero" className="w-full h-12 text-base gap-2" disabled={loading}>
              {loading ? (
                <span className="flex items-center gap-2">
                  <span className="h-4 w-4 rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground animate-spin" />
                  Creating account...
                </span>
              ) : (
                <>Create Account <ArrowRight className="h-4 w-4" /></>
              )}
            </Button>
          </form>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link to="/login" className="font-semibold text-primary hover:text-primary/80 transition-colors">Sign in</Link>
          </p>
        </div>
      </AnimatedSection>
    </div>
  );
};

export default Signup;
