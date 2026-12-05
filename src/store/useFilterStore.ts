import { create } from 'zustand';
import type { SmartFilterRule } from '@/types/models';

interface FilterStoreState {
  activeCategoryFilterId: string | null;
  activeProjectId: string | null;
  activeSmartFilterRule: SmartFilterRule | null;
  searchQuery: string;
  calendarVisibleCategories: string[];

  setActiveCategoryFilterId: (id: string | null) => void;
  setActiveProjectId: (id: string | null) => void;
  setActiveSmartFilterRule: (rule: SmartFilterRule | null) => void;
  setSearchQuery: (q: string) => void;
  toggleCalendarCategory: (categoryId: string, allCategoryIds: string[]) => void;
  resetCalendarCategories: () => void;
}

export const useFilterStore = create<FilterStoreState>((set) => ({
  activeCategoryFilterId: null,
  activeProjectId: null,
  activeSmartFilterRule: null,
  searchQuery: '',
  calendarVisibleCategories: [],

  setActiveCategoryFilterId: (id) =>
    set({ activeCategoryFilterId: id, activeProjectId: null, activeSmartFilterRule: null }),
  setActiveProjectId: (id) =>
    set({ activeProjectId: id, activeCategoryFilterId: null, activeSmartFilterRule: null }),
  setActiveSmartFilterRule: (rule) =>
    set({ activeSmartFilterRule: rule, activeCategoryFilterId: null, activeProjectId: null }),
  setSearchQuery: (q) => set({ searchQuery: q }),

  toggleCalendarCategory: (categoryId, allCategoryIds) =>
    set((state) => {
      const base =
        state.calendarVisibleCategories.length === 0
          ? [...allCategoryIds]
          : [...state.calendarVisibleCategories];
      const exists = base.includes(categoryId);
      const next = exists ? base.filter((id) => id !== categoryId) : [...base, categoryId];
      if (next.length === 0 || next.length === allCategoryIds.length) {
        return { calendarVisibleCategories: [] };
      }
      return { calendarVisibleCategories: next };
    }),
  resetCalendarCategories: () => set({ calendarVisibleCategories: [] })
}));
