import { Award, Check, Clover, Sparkles, Star, Zap, type LucideIcon } from 'lucide-react';
import type { Variant } from '../lib/model';

export const VARIANT_STYLE: Record<Variant, { icon: LucideIcon; color: string }> = {
  normal: { icon: Check, color: 'bg-sky-600' },
  shiny: { icon: Star, color: 'bg-rose-500' },
  lucky: { icon: Clover, color: 'bg-amber-600' },
  perfect: { icon: Award, color: 'bg-red-700' },
  luckyShiny: { icon: Sparkles, color: 'bg-fuchsia-600' },
  maxLevel: { icon: Zap, color: 'bg-indigo-600' },
};
