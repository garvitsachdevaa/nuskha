import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Teach tailwind-merge our custom type scale (globals.css @theme --text-*), otherwise it treats
// `text-h1` as a colour and drops it whenever a colour class like `text-emergency` is also present.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['display', 'h1', 'h2', 'h3', 'title', 'body', 'small', 'caption', 'prompt'] }],
    },
  },
});

/** Merge class names; later Tailwind utilities win over earlier conflicting ones. */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
