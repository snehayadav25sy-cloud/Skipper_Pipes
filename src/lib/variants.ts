import { Variants } from "framer-motion";

export const buttonVariants = {
  hero: "bg-primary text-primary-foreground font-semibold btn-glow hover:brightness-110 transition-all duration-300",
  glass: "bg-card/50 backdrop-blur-xl border border-border/40 text-foreground hover:bg-card/80 hover:border-primary/20 transition-all duration-300",
  neon: "bg-transparent border border-primary/40 text-primary neon-border hover:bg-primary/10 transition-all duration-300",
};

export const sectionVariants: Record<string, Variants> = {
  fadeUp: {
    hidden: { opacity: 0, y: 30 },
    visible: { opacity: 1, y: 0 },
  },
  fadeIn: {
    hidden: { opacity: 0 },
    visible: { opacity: 1 },
  },
  scaleIn: {
    hidden: { opacity: 0, scale: 0.9 },
    visible: { opacity: 1, scale: 1 },
  },
  slideLeft: {
    hidden: { opacity: 0, x: -40 },
    visible: { opacity: 1, x: 0 },
  },
  slideRight: {
    hidden: { opacity: 0, x: 40 },
    visible: { opacity: 1, x: 0 },
  },
};
