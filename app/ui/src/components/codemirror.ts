// CodeMirror setup: a theme in the sketch's colours and a language for each
// highlighting mode the core reports (`SourceFile.language`).

import { cpp } from "@codemirror/lang-cpp";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import {
  HighlightStyle,
  type LanguageSupport,
  StreamLanguage,
  syntaxHighlighting,
} from "@codemirror/language";
import { shader } from "@codemirror/legacy-modes/mode/clike";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

/** Highlighting for a language name; plain text when unknown. */
export function languageExtension(language: string): Extension {
  const table: Record<string, () => LanguageSupport | Extension> = {
    rust,
    // WGSL reads much like Rust (fn, let, var, ->, attributes).
    wgsl: rust,
    python,
    c: cpp,
    cpp,
    javascript,
    typescript: () => javascript({ typescript: true }),
    glsl: () => StreamLanguage.define(shader),
    toml: () => StreamLanguage.define(toml),
  };
  return table[language]?.() ?? [];
}

const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.modifier, t.operatorKeyword], color: "#7cc4ff" },
  { tag: [t.typeName, t.className, t.standard(t.typeName)], color: "#ffb86b" },
  { tag: [t.number, t.bool, t.atom], color: "#c3a6ff" },
  { tag: [t.string, t.special(t.string)], color: "#9fd8a8" },
  { tag: [t.comment, t.lineComment, t.blockComment, t.meta], color: "#8b93a3", fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "#e7e9ee", fontWeight: "500" },
  { tag: [t.definition(t.variableName)], color: "#e7e9ee" },
  { tag: [t.propertyName, t.attributeName], color: "#a9d8ff" },
  { tag: t.invalid, color: "#ff8f86" },
]);

export const labTheme: Extension = [
  EditorView.theme(
    {
      "&": { backgroundColor: "#0e1014", color: "#e7e9ee", height: "100%", fontSize: "12.5px" },
      ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "20px" },
      ".cm-content": { padding: "14px 0", caretColor: "#7cc4ff" },
      ".cm-gutters": { backgroundColor: "#0e1014", color: "#8b93a3", border: "none" },
      ".cm-lineNumbers .cm-gutterElement": { padding: "0 16px 0 20px", minWidth: "28px" },
      ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "transparent" },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
        backgroundColor: "#1d3a57 !important",
      },
      "&.cm-focused": { outline: "none" },
    },
    { dark: true },
  ),
  syntaxHighlighting(highlight),
];
