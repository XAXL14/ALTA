import {
  BookOpen,
  Briefcase,
  Code2,
  Dumbbell,
  Gamepad2,
  GraduationCap,
  Heart,
  Layers,
  Star,
  Wallet
} from 'lucide-react';
import { useUiStore } from '@/store/useUiStore';
import type { Category, CategoryIconName } from '@/types/models';
import { cn } from '@/utils/cn';
import { blendOnSurface, ensureAccessibleColor } from '@/utils/contrastAudit';

const ICON_MAP: Record<CategoryIconName, React.ComponentType<{ className?: string }>> = {
  GraduationCap,
  Code2,
  Gamepad2,
  Dumbbell,
  Wallet,
  Layers,
  BookOpen,
  Briefcase,
  Heart,
  Sparkles: Star
};

export function CategoryIcon({
  icon,
  className,
  style
}: {
  icon: CategoryIconName;
  className?: string;
  style?: React.CSSProperties;
}) {
  const Icon = ICON_MAP[icon] ?? Layers;
  return <Icon className={className} {...(style ? { style } : {})} />;
}

export function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace('#', '');
  if (cleaned.length !== 6) return `rgba(129, 140, 248, ${alpha})`;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function CategoryBadge({
  category,
  compact = false,
  className
}: {
  category: Category | undefined;
  compact?: boolean;
  className?: string;
}) {
  const theme = useUiStore((s) => s.theme);
  if (!category) return null;

  const baseBg = theme === 'dark' ? '#12141A' : '#FFFFFF';
  const pillSurface = blendOnSurface(category.color, baseBg, theme === 'dark' ? 0.16 : 0.12);
  const accessibleFg = ensureAccessibleColor(category.color, pillSurface, 4.5);

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-lg font-medium shrink-0 max-w-full',
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs',
        className
      )}
      style={{
        backgroundColor: pillSurface,
        color: accessibleFg,
        border: `1px solid ${hexToRgba(category.color, 0.34)}`
      }}
    >
      <CategoryIcon icon={category.icon} className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
      <span className="truncate">{category.name}</span>
    </span>
  );
}
