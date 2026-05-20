import { Link, useLocation } from "wouter";
import { LayoutDashboard, Users, Map, MessageSquare, Settings, Camera, CalendarClock } from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/", label: "Daily List", icon: CalendarClock },
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/prospects", label: "Prospects", icon: Users },
  { href: "/territories", label: "Territories", icon: Map },
  { href: "/messages", label: "Messages", icon: MessageSquare },
  { href: "/settings", label: "Settings", icon: Settings },
];

interface LayoutProps {
  children: React.ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const [location] = useLocation();

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Sidebar */}
      <aside className="flex flex-col w-56 bg-sidebar text-sidebar-foreground flex-shrink-0">
        {/* Logo */}
        <div className="flex items-center gap-3 px-5 h-16 border-b border-sidebar-border">
          <div className="w-8 h-8 rounded-lg bg-[#F15A28] flex items-center justify-center flex-shrink-0">
            <Camera className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="font-bold text-[14px] tracking-tight text-white leading-tight">Sales Scout</div>
            <div className="text-[10px] text-sidebar-foreground/60 tracking-wide leading-tight">Nextdoor Photos</div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 py-4 px-2 space-y-0.5">
          {navItems.map(({ href, label, icon: Icon }) => {
            const isActive = href === "/" ? location === "/" : location.startsWith(href);
            return (
              <Link key={href} href={href}>
                <div
                  className={cn(
                    "flex items-center gap-3 pl-[10px] pr-3 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer border-l-2",
                    isActive
                      ? "border-[#5BB6BC] bg-white/10 text-white"
                      : "border-transparent text-sidebar-foreground hover:bg-white/5 hover:text-white"
                  )}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" />
                  {label}
                </div>
              </Link>
            );
          })}
        </nav>

        <div className="px-5 py-4 border-t border-sidebar-border">
          <p className="text-[11px] text-sidebar-foreground/40 font-medium tracking-wider uppercase">v2.0</p>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-auto">
        {children}
      </main>
    </div>
  );
}
