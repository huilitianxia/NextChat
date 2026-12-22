import Fuse from "fuse.js";
import { nanoid } from "nanoid";
import { StoreKey } from "../constant";
import { getLang } from "../locales";
import { createPersistStore } from "../utils/store";

export interface Prompt {
  id: string;
  isUser?: boolean;
  title: string;
  content: string;
  createdAt: number;
}

// Nothing on the welcome screen needs the full legacy prompt catalog. A
// failed optional request must not interfere with chat or local shortcuts.
const builtinEngine = new Fuse<Prompt>([], { keys: ["title"] });
let catalog: Prompt[] | undefined;
let pending: Promise<boolean> | undefined;

export function ensurePromptCatalog() {
  if (catalog) return Promise.resolve(true);
  if (pending) return pending;
  pending = fetch("./prompts.json")
    .then(async (response) => {
      if (!response.ok) return false;
      const raw = await response.json();
      const groups = [raw?.en, raw?.tw, raw?.cn];
      if (getLang() === "cn") groups.reverse();
      const items: Prompt[] = [];
      for (const group of groups) {
        if (!Array.isArray(group)) continue;
        for (const entry of group) {
          if (!Array.isArray(entry)) continue;
          const [title, content] = entry;
          if (
            typeof title !== "string" ||
            !title ||
            typeof content !== "string" ||
            !content
          )
            continue;
          items.push({ id: nanoid(), title, content, createdAt: Date.now() });
        }
      }
      if (!items.length) return false;
      builtinEngine.setCollection(items);
      catalog = items;
      return true;
    })
    .catch(() => false)
    .finally(() => {
      pending = undefined;
    });
  return pending;
}

export const usePromptStore = createPersistStore(
  {
    counter: 0,
    prompts: {} as Record<string, Prompt>,
  },

  (set, get) => ({
    add(prompt: Prompt) {
      const prompts = get().prompts;
      prompt.id = nanoid();
      prompt.isUser = true;
      prompt.createdAt = Date.now();
      prompts[prompt.id] = prompt;

      set(() => ({
        prompts: prompts,
      }));

      return prompt.id!;
    },

    get(id: string) {
      const targetPrompt = get().prompts[id];

      if (!targetPrompt) {
        return catalog?.find((v) => v.id === id);
      }

      return targetPrompt;
    },

    remove(id: string) {
      const prompts = get().prompts;
      delete prompts[id];

      Object.entries(prompts).some(([key, prompt]) => {
        if (prompt.id === id) {
          delete prompts[key];
          return true;
        }
        return false;
      });

      set(() => ({
        prompts,
        counter: get().counter + 1,
      }));
    },

    getUserPrompts() {
      const userPrompts = Object.values(get().prompts ?? {});
      userPrompts.sort((a, b) =>
        b.id && a.id ? b.createdAt - a.createdAt : 0,
      );
      return userPrompts;
    },

    updatePrompt(id: string, updater: (prompt: Prompt) => void) {
      const prompt = get().prompts[id] ?? {
        title: "",
        content: "",
        id,
      };

      updater(prompt);
      const prompts = get().prompts;
      prompts[id] = prompt;
      set(() => ({ prompts }));
    },

    search(text: string) {
      const personal = this.getUserPrompts();
      if (!text) return personal.concat(catalog ?? []);
      // Always use this identity's current prompts, including newly added ones.
      const local = new Fuse(personal, { keys: ["title"] }).search(text);
      return local
        .concat(builtinEngine.search(text))
        .map((match) => match.item);
    },
  }),
  {
    name: StoreKey.Prompt,
    version: 3,

    migrate(state, version) {
      const newState = JSON.parse(JSON.stringify(state)) as {
        prompts: Record<string, Prompt>;
      };

      if (version < 3) {
        Object.values(newState.prompts).forEach((p) => (p.id = nanoid()));
      }

      return newState as any;
    },
  },
);
