const HeroBlob = () => (
  <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10">
    <div className="gradient-mesh absolute inset-0" />
    <div className="grid-pattern absolute inset-0 opacity-40" />
    <div className="absolute -top-40 -right-40 h-[600px] w-[600px] rounded-full bg-primary/[0.04] blur-[100px] animate-float" />
    <div className="absolute -bottom-40 -left-40 h-[500px] w-[500px] rounded-full bg-accent/[0.03] blur-[100px] animate-float-delayed" />
    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[800px] w-[800px] rounded-full bg-neon-blue/[0.02] blur-[120px] animate-pulse-slow" />
  </div>
);

export default HeroBlob;
