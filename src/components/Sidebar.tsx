import {
  BookOpenText,
  Boxes,
  Compass,
  FlaskConical,
  Home,
  Inbox,
  ListTree,
  MoreHorizontal,
  Settings,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import type { ViewName } from "../types";

const navigation = [
  { id: "home" as const, label: "首页", icon: Home },
  { id: "capture" as const, label: "收集", icon: Inbox },
  { id: "library" as const, label: "资料库", icon: BookOpenText },
  { id: "index" as const, label: "学习索引", icon: ListTree },
  { id: "graph" as const, label: "关系图", icon: Boxes },
  { id: "research" as const, label: "研究", icon: FlaskConical },
  { id: "discover" as const, label: "推荐", icon: Compass },
];

interface SidebarProps {
  active: ViewName;
  onChange: (view: ViewName) => void;
  syncLabel: string;
}

export function Sidebar({ active, onChange, syncLabel }: SidebarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const mobilePrimary = navigation.filter((item) => ["home", "capture", "index", "graph"].includes(item.id));
  const mobileMore = [navigation.find((item) => item.id === "library")!, navigation.find((item) => item.id === "research")!, navigation.find((item) => item.id === "discover")!];
  const hiddenActive = ["library", "research", "discover", "settings"].includes(active);
  function change(view: ViewName) {
    setMoreOpen(false);
    onChange(view);
  }
  return (
    <aside className="sidebar">
      <button className="brand" onClick={() => onChange("home")} aria-label="返回首页">
        <span className="brand-mark"><Sparkles size={15} strokeWidth={2.2} /></span>
        <span className="brand-copy"><strong>知序</strong><small>AI Research Vault</small></span>
      </button>

      <nav className="nav-list desktop-nav" aria-label="主导航">
        {navigation.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`nav-item ${active === id ? "is-active" : ""}`}
            onClick={() => change(id)}
            title={label}
          >
            <Icon size={17} strokeWidth={1.8} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <nav className="mobile-nav" aria-label="移动端主导航">
        {mobilePrimary.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${active === id ? "is-active" : ""}`} onClick={() => change(id)}><Icon size={18} strokeWidth={1.8} /><span>{label}</span></button>)}
        <button className={`nav-item ${hiddenActive ? "is-active" : ""}`} aria-expanded={moreOpen} onClick={() => setMoreOpen((value) => !value)}><MoreHorizontal size={19} /><span>更多</span></button>
        {moreOpen && (
          <div className="mobile-more-menu">
            {mobileMore.map(({ id, label, icon: Icon }) => <button key={id} className={active === id ? "is-active" : ""} onClick={() => change(id)}><Icon size={17} /><span>{label}</span></button>)}
            <button className={active === "settings" ? "is-active" : ""} onClick={() => change("settings")}><Settings size={17} /><span>设置</span></button>
          </div>
        )}
      </nav>

      <div className="sidebar-footer">
        <div className="sync-state"><span className="sync-dot" />{syncLabel}</div>
        <button className={`nav-item ${active === "settings" ? "is-active" : ""}`} onClick={() => onChange("settings")}>
          <Settings size={17} strokeWidth={1.8} />
          <span>设置</span>
        </button>
      </div>
    </aside>
  );
}
