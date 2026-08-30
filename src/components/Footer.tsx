import { Link } from "react-router-dom";
import { Activity, Mail, Heart } from "lucide-react";
import { AnimatedSection } from "./AnimatedComponents";

const Footer = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="relative border-t border-border/20 bg-card/20 backdrop-blur-sm">
      <div className="grid-pattern absolute inset-0 opacity-20 pointer-events-none" />
      <div className="container relative py-16 px-4">
        <AnimatedSection>
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
            {/* Brand */}
            <div className="space-y-4">
              <Link to="/" className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary neon-glow">
                  <Activity className="h-5 w-5 text-primary-foreground" />
                </div>
                <div className="flex flex-col">
                  <span className="text-lg font-bold font-display text-foreground">Skipper Pipes</span>
                  <span className="text-[10px] text-muted-foreground -mt-0.5 tracking-widest uppercase font-mono">AI Meeting Intelligence</span>
                </div>
              </Link>
              <p className="text-sm text-muted-foreground leading-relaxed max-w-xs">
                AI-powered meeting and call analysis that turns conversations into clear notes and next steps.
              </p>
            </div>

            {/* Navigate */}
            <div>
              <h4 className="mb-4 text-sm font-semibold font-display text-foreground uppercase tracking-wider">Navigate</h4>
              <ul className="space-y-2.5">
                {[
                  { label: "Home", to: "/" },
                  { label: "Dashboard", to: "/dashboard" },
                  { label: "Teams", to: "/teams" },
                  { label: "Contact", to: "/contact" },
                ].map((link) => (
                  <li key={link.label}>
                    <Link to={link.to} className="text-sm text-muted-foreground transition-colors duration-200 hover:text-primary flex items-center gap-2 group">
                      <span className="h-1 w-1 rounded-full bg-muted-foreground/40 group-hover:bg-primary transition-colors" />
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Features */}
            <div>
              <h4 className="mb-4 text-sm font-semibold font-display text-foreground uppercase tracking-wider">Features</h4>
              <ul className="space-y-2.5">
                {["AI Summaries", "Action Items", "Decisions", "Transcripts", "Note Sharing", "Team Workspaces"].map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span className="h-1 w-1 rounded-full bg-primary/40" />
                    {f}
                  </li>
                ))}
              </ul>
            </div>

            {/* Contact */}
            <div>
              <h4 className="mb-4 text-sm font-semibold font-display text-foreground uppercase tracking-wider">Contact</h4>
              <ul className="space-y-2.5">
                <li className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Mail className="h-3.5 w-3.5 text-primary" />
                  skipperpipeswebsupport@gmail.com
                </li>
              </ul>
            </div>
          </div>
        </AnimatedSection>

        <div className="mt-12 pt-6 border-t border-border/20 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">© {currentYear} Skipper Pipes. All rights reserved.</p>
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            Made with <Heart className="h-3 w-3 text-destructive" /> for productive teams
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
