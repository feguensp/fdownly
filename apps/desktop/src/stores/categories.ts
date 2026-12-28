import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";
import i18n from "@/i18n";
import { addNewDefaults, DEFAULT_CATEGORIES } from "@/lib/default-categories";

export interface Category {
  id: string;
  name: string;
  icon: string;  // Icon ID (e.g., 'music', 'film', 'file-text') - not emoji
  color: string;
  extensions: string[]; // File extensions that belong to this category
  customPath?: string;  // Optional custom download path for this category
}

interface CategoryState {
  // State
  categories: Map<string, Category>;
  selectedCategoryId: string | null;

  // Actions
  addCategory: (category: Category) => void;
  updateCategory: (id: string, updates: Partial<Category>) => void;
  removeCategory: (id: string) => void;
  setSelectedCategory: (id: string | null) => void;
  replaceCategories: (categories: Category[]) => void;
  resetToDefaults: () => void;
}

/** English names of the built-in categories, and their locale keys. */
const DEFAULT_CATEGORY_KEYS: Record<string, string> = {
  Music: 'defaultCategories.music',
  Videos: 'defaultCategories.videos',
  Documents: 'defaultCategories.documents',
  Images: 'defaultCategories.images',
  Archives: 'defaultCategories.archives',
  Programs: 'defaultCategories.programs',
  'Disc Images': 'defaultCategories.discImages',
};

/**
 * Display name of a category: built-in names are shown in the UI language,
 * names the user typed are shown as typed. The stored name (also the folder
 * name on disk) never changes.
 */
export function translateCategoryName(name: string): string {
  const key = DEFAULT_CATEGORY_KEYS[name];
  return key ? i18n.t(key) : name;
}

const initialCategories = new Map<string, Category>(
  DEFAULT_CATEGORIES.map((cat) => [cat.id, cat])
);

export const useCategoryStore = create<CategoryState>()(
  persist(
    (set) => ({
      categories: initialCategories,
      selectedCategoryId: null,

      addCategory: (category) =>
        set((state) => {
          const categories = new Map(state.categories);
          categories.set(category.id, category);
          return { categories };
        }),

      updateCategory: (id, updates) =>
        set((state) => {
          const categories = new Map(state.categories);
          const category = categories.get(id);
          if (category) {
            categories.set(id, { ...category, ...updates });
          }
          return { categories };
        }),

      removeCategory: (id) =>
        set((state) => {
          const categories = new Map(state.categories);
          categories.delete(id);
          return {
            categories,
            selectedCategoryId:
              state.selectedCategoryId === id ? null : state.selectedCategoryId,
          };
        }),

      setSelectedCategory: (id) => set({ selectedCategoryId: id }),
      
      replaceCategories: (categories) =>
        set({ categories: new Map(categories.map((c) => [c.id, c])), selectedCategoryId: null }),

      resetToDefaults: () => set({ 
        categories: initialCategories,
        selectedCategoryId: null,
      }),
    }),
    {
      name: "dlman-categories",
      version: 1,
      migrate: (persisted, version) => {
        const saved = persisted as { categories?: [string, Category][] };
        if (version < 1 && saved?.categories?.length) saved.categories = addNewDefaults(saved.categories);
        return saved;
      },
      partialize: (state) => ({
        categories: Array.from(state.categories.entries()),
        selectedCategoryId: state.selectedCategoryId,
      }),
      merge: (persisted, current) => {
        const persistedState = persisted as {
          categories: [string, Category][];
          selectedCategoryId: string | null;
        };
        
        // Validate persisted categories - ensure IDs are valid UUIDs
        // If not, reset to defaults (fixes corrupted old data)
        const isValidUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
        
        if (persistedState.categories?.length) {
          // Check if any category has an invalid UUID (old data format)
          const hasInvalidIds = persistedState.categories.some(([id]) => !isValidUuid(id));
          if (hasInvalidIds) {
            console.warn('[Categories] Found corrupted category data with invalid IDs, resetting to defaults');
            return {
              ...current,
              categories: initialCategories,
              selectedCategoryId: null,
            };
          }
        }
        
        return {
          ...current,
          categories: persistedState.categories?.length 
            ? new Map(persistedState.categories)
            : current.categories,
          selectedCategoryId: persistedState.selectedCategoryId,
        };
      },
    }
  )
);

// Selectors
export const useCategoriesArray = () =>
  useCategoryStore(useShallow((state) => Array.from(state.categories.values())));

export const selectCategoryById = (id: string) => (state: CategoryState) =>
  state.categories.get(id);
