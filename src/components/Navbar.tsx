import { Link, useLocation, useNavigate } from "react-router-dom";
import { Activity, LogOut, Menu, X, LayoutDashboard, Users2, Share2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isAuthenticated, logout, getStoredUser } from "@/lib/api";
import ThemeToggle from "./ThemeToggle";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

const Navbar = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const isAuth = location.pathname === "/login" || location.pathname === "/signup";
  const loggedIn = isAuthenticated();
  const user = getStoredUser();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  const isActive = (path: string) => location.pathname === path;

  const navLink = (to: string, label: string, Icon: any) => (
    <Link to={to} onClick={() => setMobileOpen(false)}>
      <button className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium transition-all duration-300 ${
        isActive(to) 
          ? "bg-primary/10 text-primary neon-border" 
          : "text-muted-foreground hover:text-foreground hover:bg-secondary"
      }`}>
        <Icon className="h-4 w-4" />
        {label}
      </button>
    </Link>
  );

  return (
    <nav className="sticky top-0 z-50 glass-nav">
      <div className="container flex h-16 items-center justify-between">
        <Link to="/" className="flex items-center gap-3 group">
          <motion.div
            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary neon-glow"
            whileHover={{ rotate: 10, scale: 1.1 }}
            transition={{ type: "spring", stiffness: 400, damping: 15 }}
          >
            <Activity className="h-5 w-5 text-primary-foreground" />
          </motion.div>
          <div className="flex flex-col">
            <span className="text-lg font-bold font-display text-foreground tracking-tight">Skipper Pipes</span>
            <span className="text-[10px] text-muted-foreground -mt-0.5 tracking-widest uppercase font-mono">AI Meeting Intelligence</span>
          </div>
        </Link>

        {/* Desktop */}
        <div className="hidden md:flex items-center gap-1.5">
          {loggedIn ? (
            <>
              {navLink("/dashboard", "Dashboard", LayoutDashboard)}
              {navLink("/teams", "Teams", Users2)}
              {navLink("/shared-meetings", "Shared Notes", Share2)}
              <div className="mx-2 h-6 w-px bg-border" />
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-secondary/50 border border-border/30">
                <div className="h-7 w-7 rounded-lg bg-primary/10 flex items-center justify-center text-xs font-bold text-primary">
                  {user?.name?.charAt(0)?.toUpperCase() || "S"}
                </div>
                <span className="text-sm font-medium text-foreground max-w-[100px] truncate">{user?.name?.split(" ")[0]}</span>
              </div>
              <ThemeToggle />
              <Button variant="ghost" size="sm" onClick={handleLogout} className="gap-1.5 text-muted-foreground hover:text-destructive">
                <LogOut className="h-3.5 w-3.5" /> 
              </Button>
            </>
          ) : !isAuth ? (
            <>
              {navLink("/contact", "Contact", Mail)}
              <ThemeToggle />
              <div className="ml-2 flex gap-2">
                {!loggedIn && (
                  <>
                    <Link to="/login"><Button variant="glass" size="sm">Sign In</Button></Link>
                    <Link to="/signup"><Button variant="hero" size="sm">Get Started</Button></Link>
                  </>
                )}
              </div>
            </>
          ) : (
            <ThemeToggle />
          )}
        </div>

        {/* Mobile */}
        <div className="flex md:hidden items-center gap-1">
          <ThemeToggle />
          <Button variant="ghost" size="icon" onClick={() => setMobileOpen(!mobileOpen)} className="rounded-xl">
            <AnimatePresence mode="wait">
              {mobileOpen ? (
                <motion.div key="x" initial={{ rotate: -90, scale: 0 }} animate={{ rotate: 0, scale: 1 }} exit={{ rotate: 90, scale: 0 }}>
                  <X className="h-5 w-5" />
                </motion.div>
              ) : (
                <motion.div key="menu" initial={{ rotate: 90, scale: 0 }} animate={{ rotate: 0, scale: 1 }} exit={{ rotate: -90, scale: 0 }}>
                  <Menu className="h-5 w-5" />
                </motion.div>
              )}
            </AnimatePresence>
          </Button>
        </div>
      </div>

      {/* Mobile menu */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="md:hidden border-t border-border/20 overflow-hidden bg-background/95 backdrop-blur-2xl"
          >
            <div className="container py-4 flex flex-col gap-1">
              {loggedIn ? (
                <>
                  <div className="flex items-center gap-3 px-3 py-3 mb-2 rounded-xl bg-secondary/50 border border-border/30">
                    <div className="h-9 w-9 rounded-xl bg-primary/10 flex items-center justify-center text-sm font-bold text-primary">
                      {user?.name?.charAt(0)?.toUpperCase() || "S"}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">{user?.name}</p>
                      <p className="text-xs text-muted-foreground">{user?.email}</p>
                    </div>
                  </div>
                  {navLink("/dashboard", "Dashboard", LayoutDashboard)}
                  {navLink("/teams", "Teams", Users2)}
                  {navLink("/shared-meetings", "Shared Notes", Share2)}
                  <div className="my-2 h-px bg-border/30" />
                  <button onClick={() => { handleLogout(); setMobileOpen(false); }} className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors">
                    <LogOut className="h-4 w-4" /> Sign Out
                  </button>
                </>
              ) : (
                <>
                  {navLink("/contact", "Contact", Mail)}
                  <div className="mt-2 flex flex-col gap-2">
                    <Link to="/login" onClick={() => setMobileOpen(false)}><Button variant="glass" className="w-full">Sign In</Button></Link>
                    <Link to="/signup" onClick={() => setMobileOpen(false)}><Button variant="hero" className="w-full">Get Started</Button></Link>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
};

export default Navbar;
