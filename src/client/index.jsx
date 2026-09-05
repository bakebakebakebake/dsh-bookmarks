// dsh-bookmarks — browser half. Bundled by scripts/build-client.mjs into
// lib/client.js in the window.__ModuleLoader__.load shape.
//
// - A bookmark action in the `conversation.chat.assistant-actions` strip with
//   an inline note/tags editor.
// - A bookmark center positioned on the right of the sidebar (leaving the sidebar
//   intact and fully interactive), mounted on the app shell's `shell.overlay` slot,
//   with search, native DSH multi-filters (workspace, session, time, tags),
//   Markdown rendering, detail modal, inline editing and Markdown export.
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, Component } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  Button,
  IconArchiveOutline20,
  IconCheckOutline14,
  IconCheckOutline16,
  IconChevronDownOutline14,
  IconChevronLeftOutline14,
  IconChevronUpOutline14,
  IconCloseOutline16,
  IconCopyOutline16,
  IconDownloadOutline16,
  IconEditOutline16,
  IconFolderOpenOutline16,
  IconInspectOutline12,
  IconRightUpOutline14,
  IconSearchOutline16,
  IconTrashOutline16,
  MarkdownText,
  Menu,
  Modal,
  Pill,
  Tooltip,
} from "@deepseek-ai/dsh-client-ui-primitives";
import { TYPERT_REMOTE } from "../../lib/typert.remote-client.js";

function clsx(...args) {
  return args
    .flat()
    .filter((x) => typeof x === "string" && x.length > 0)
    .join(" ");
}

/** ic_ds_archive_fill_20: solid filled variant of ic_ds_archive_outline_20 */
function IconArchiveFill20({ size = 20, className }) {
  return (
    <svg
      width={size}
      height={size}
      className={className}
      viewBox="0 0 20 20"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M4.1341 2.05975C2.73962 2.05975 1.60876 3.19084 1.60858 4.58527V5.4874C1.60858 6.8817 2.73962 8.01291 4.1341 8.01291H15.8659C17.2603 8.01271 18.3914 6.8817 18.3914 5.4874V4.58527C18.3913 3.19096 17.2603 2.05995 15.8659 2.05975H4.1341Z"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M3.49955 7.92936C3.70246 7.98194 3.91478 8.01291 4.1341 8.01291H15.8659C16.0847 8.01288 16.296 7.98169 16.4984 7.92936V12.8884C16.4984 13.6583 16.4985 14.1927 16.4645 14.608C16.4396 14.9128 16.3985 15.1177 16.3429 15.2732L16.2827 15.415C16.116 15.7419 15.8618 16.0152 15.5508 16.2061L15.4133 16.2833C15.2423 16.3703 15.0128 16.432 14.6063 16.4651C14.1911 16.499 13.6564 16.5001 12.8867 16.5001H7.11122C6.34138 16.5001 5.80685 16.4991 5.39158 16.4651C5.08638 16.4402 4.88095 16.3993 4.72529 16.3435L4.58464 16.2833C4.25749 16.1165 3.98339 15.8627 3.7925 15.5514L3.71635 15.415C3.62923 15.244 3.56769 15.0146 3.53445 14.608C3.50053 14.1927 3.49955 13.6582 3.49955 12.8884V7.92936ZM7.20548 11.0832H12.7962V12.5661H7.20548V11.0832Z"
      />
    </svg>
  );
}

const DEFAULT_MARKDOWN_LABELS = {
  code: {
    copyLabel: "复制",
    copiedLabel: "已复制",
  },
  footnotes: "脚注",
};

/** Prepares markdown text by recovering line breaks for flattened tokens. */
function prepareMarkdownText(text) {
  if (!text) return "";
  let res = text.replace(/\r\n/g, "\n");
  // Ensure headers, hr, and code fences start on a clean line with preceding double newline
  res = res
    .replace(/([^\n])\n(#{1,6}\s+)/g, "$1\n\n$2")
    .replace(/([^\n])\n(---|\*{3}|_{3})\n/g, "$1\n\n$2\n\n")
    .replace(/([^\n])\n(```)/g, "$1\n\n$2");
  if (!res.includes("\n")) {
    res = res
      .replace(/ (---|\*{3}|_{3}) /g, "\n\n$1\n\n")
      .replace(/ (\#{1,6} )/g, "\n\n$1")
      .replace(/ ([-*+] \*\*)/g, "\n- **")
      .replace(/ ([-*+] )/g, "\n- ")
      .replace(/ (\d+\. \*\*)/g, "\n$1")
      .replace(/ (\d+\. )/g, "\n$1");
  }
  return res;
}

function cleanOutlineTitle(text) {
  return String(text || "")
    .replace(/!\[.*?\]\(.*?\)/g, "")
    .replace(/\[(.*?)\]\(.*?\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*_~]/g, "")
    .trim();
}

function extractMarkdownOutline(text) {
  const lines = String(text || "").split("\n");
  const outline = [];
  let inCode = false;
  let codeFence = "";
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      const marker = fence[1][0];
      if (!inCode) {
        inCode = true;
        codeFence = marker;
      } else if (codeFence === marker) {
        inCode = false;
        codeFence = "";
      }
      continue;
    }
    if (inCode) continue;
    const atx = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*$/);
    if (atx) {
      const level = atx[1].length;
      const title = cleanOutlineTitle(atx[2]);
      if (title) outline.push({ level, title, sourceIndex: index });
      continue;
    }
    const setext = lines[index + 1]?.match(/^\s{0,3}(=+|-+)\s*$/);
    if (setext && line.trim() && !line.startsWith(" ") && !line.startsWith("#")) {
      const level = setext[1][0] === "=" ? 1 : 2;
      const title = cleanOutlineTitle(line);
      if (title) outline.push({ level, title, sourceIndex: index });
      index += 1;
    }
  }
  return outline;
}

// ── styles ───────────────────────────────────────────────────────────────────

const cssText = `
/* Center Column View for dsh-bookmarks */
html[data-dsh-bookmarks-active] [data-pane="conversation"] > *:not([data-dsh-bookmarks-view]),
html[data-dsh-bookmarks-active] [class*="centerCol"] > *:not([data-dsh-bookmarks-view]),
html[data-dsh-bookmarks-active] .dshDesktopConversationSurface > *:not([data-dsh-bookmarks-view]),
html[data-dsh-bookmarks-active] [class*="ConversationSurface"] > *:not([data-dsh-bookmarks-view]) {
  display: none !important;
}

html[data-dsh-bookmarks-active] [data-pane="conversation"],
html[data-dsh-bookmarks-active] [class*="centerCol"],
html[data-dsh-bookmarks-active] .dshDesktopConversationSurface,
html[data-dsh-bookmarks-active] [class*="ConversationSurface"] {
  width: 100% !important;
  max-width: 100% !important;
  min-width: 0 !important;
  height: 100% !important;
  flex: 1 1 0% !important;
  overflow: hidden !important;
  box-sizing: border-box !important;
  position: relative !important;
}

.dshbm_view {
  display: none;
}

html[data-dsh-bookmarks-active] .dshbm_view {
  display: flex !important;
  flex-direction: column !important;
  height: 100% !important;
  width: 100% !important;
  max-height: 100% !important;
  max-width: 100% !important;
  min-height: 0 !important;
  min-width: 0 !important;
  overflow: hidden !important;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  position: relative !important;
  box-sizing: border-box !important;
}

/* Sidebar Navigation Entry */
.dsh-bookmarks-entry {
  appearance: none;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 8px;
  position: relative;
  width: 100%;
  height: 32px;
  margin: 1px 0;
  padding: 0 8px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-family: inherit;
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
  cursor: pointer;
  text-align: left;
  user-select: none;
  flex: none;
  transition: background-color .15s ease, color .15s ease;
}
.dsh-bookmarks-entry:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.08));
  color: var(--dsw-alias-label-primary, inherit);
}
.dsh-bookmarks-entry:active,
.dsh-bookmarks-entry[data-active="true"] {
  background: var(--dsw-alias-interactive-bg-active, rgba(128,128,128,.14));
  color: var(--dsw-alias-label-primary, inherit);
  font-weight: 500;
}
.dsh-bookmarks-entry-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex: none;
  color: var(--dsw-alias-label-secondary, #8a8f98);
}
.dsh-bookmarks-entry:hover .dsh-bookmarks-entry-icon,
.dsh-bookmarks-entry[data-active="true"] .dsh-bookmarks-entry-icon {
  color: var(--dsw-alias-brand-primary, inherit);
}
.dsh-bookmarks-entry-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}
.dsh-bookmarks-entry-badge {
  margin-left: auto;
  font-size: 11px;
  line-height: 1;
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.1));
  color: var(--dsw-alias-label-tertiary, #8a8f98);
  font-variant-numeric: tabular-nums;
  flex: none;
}
[data-sidebar-collapsed] .dsh-bookmarks-entry,
[class*="_collapsed"] .dsh-bookmarks-entry {
  width: 36px; height: 36px; min-width: 36px;
  margin: 0 0 8px; padding: 0;
  justify-content: center; gap: 0; text-align: center;
  background: transparent;
  border-radius: 8px;
}
[data-sidebar-collapsed] .dsh-bookmarks-entry .dsh-bookmarks-entry-label,
[data-sidebar-collapsed] .dsh-bookmarks-entry .dsh-bookmarks-entry-badge,
[class*="_collapsed"] .dsh-bookmarks-entry .dsh-bookmarks-entry-label,
[class*="_collapsed"] .dsh-bookmarks-entry .dsh-bookmarks-entry-badge {
  display: none;
}

.dshbm_footerAction[data-active="true"] {
  color: var(--dsw-alias-brand-primary, #3e63dd);
  background: var(--dsw-alias-interactive-bg-active, rgba(128, 128, 128, 0.14));
}

.dshbm_head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 56px;
  padding: 0 24px;
  background: var(--dsw-alias-bg-layer-1);
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  flex-shrink: 0;
  gap: 16px;
}

.dshbm_headLeft {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.dshbm_headRight {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  padding-right: 76px;
}

.dshbm_headDivider {
  width: 1px;
  height: 16px;
  background: var(--dsw-alias-border-l2);
  flex-shrink: 0;
}

.dshbm_headTitleGroup {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.dshbm_headIcon {
  color: var(--dsw-alias-brand-primary);
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.dshbm_title {
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
}

.dshbm_countBadge {
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  padding: 1px 8px;
  flex-shrink: 0;
}

.dshbm_summary {
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
  white-space: nowrap;
  margin-left: 4px;
}

.dshbm_body {
  flex: 1;
  overflow-y: auto;
  padding: 20px 32px 48px;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}

.dshbm_inner {
  width: 100%;
  max-width: 860px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.dshbm_toolbar {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.dshbm_toolbarRow {
  display: flex;
  gap: 10px;
  align-items: center;
}

.dshbm_filterRow {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}

.dshbm_filterButton {
  display: inline-flex !important;
  align-items: center !important;
  gap: 6px !important;
  font-size: 12px !important;
  color: var(--dsw-alias-label-primary) !important;
  height: 32px !important;
  padding: 0 10px !important;
  border-radius: 8px !important;
  background: var(--dsw-alias-bg-layer-1) !important;
}

.dshbm_filterChevron {
  flex-shrink: 0;
  color: var(--dsw-alias-label-tertiary);
  margin-left: 2px;
}

.dshbm_searchWrap {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  flex: 1;
  transition: border-color 0.15s;
}

.dshbm_searchWrap:focus-within {
  border-color: var(--dsw-alias-brand-primary);
}

.dshbm_searchIcon {
  color: var(--dsw-alias-label-tertiary);
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.dshbm_searchInput {
  border: none;
  background: transparent;
  outline: none;
  width: 100%;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
}

.dshbm_searchInput::placeholder {
  color: var(--dsw-alias-label-dimmed);
}

.dshbm_searchKeyHint {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 4px;
  padding: 1px 5px;
  font-family: inherit;
  flex-shrink: 0;
  user-select: none;
}

.dshbm_searchClear {
  background: transparent;
  border: none;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
  padding: 2px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
}

.dshbm_searchClear:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}

.dshbm_tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  align-items: center;
}

.dshbm_list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dshbm_card {
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: var(--dsw-shadow-lv1);
  transition: border-color 0.15s, box-shadow 0.15s;
}

.dshbm_card:hover {
  border-color: var(--dsw-alias-border-l3);
  box-shadow: var(--dsw-shadow-lv2);
}

.dshbm_cardHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}

.dshbm_cardSession {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  border-radius: 6px;
  padding: 2px 6px;
  margin-left: -6px;
  text-decoration: none;
  transition: background 0.15s, color 0.15s;
  min-width: 0;
  max-width: 80%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dshbm_cardSession:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.dshbm_sessionTitleText {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dshbm_sessionIcon {
  flex-shrink: 0;
  color: var(--dsw-alias-label-tertiary);
}

.dshbm_jumpSmallIcon {
  flex-shrink: 0;
  color: var(--dsw-alias-label-tertiary);
  opacity: 0.8;
  margin-left: 2px;
}

.dshbm_cardSession:hover .dshbm_jumpSmallIcon {
  color: var(--dsw-alias-brand-primary);
  opacity: 1;
}

.dshbm_workspaceBadge {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 4px;
  padding: 0 5px;
  line-height: 16px;
  flex-shrink: 0;
  font-family: var(--ds-font-family-code, monospace);
}

.dshbm_snippetWrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  width: 100%;
}

.dshbm_snippetClamped {
  max-height: 140px;
  overflow: hidden;
  position: relative;
  font-size: 14px;
  line-height: 1.65;
  color: var(--dsw-alias-label-primary);
}

.dshbm_snippetClamped::after {
  content: "";
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 48px;
  background: linear-gradient(180deg, transparent, var(--dsw-alias-bg-layer-1));
  pointer-events: none;
}

.dshbm_snippetExpanded {
  max-height: none !important;
  overflow: visible !important;
  position: relative;
  font-size: 14px;
  line-height: 1.65;
  color: var(--dsw-alias-label-primary);
}

.dshbm_snippetExpanded::after {
  display: none !important;
}

.dshbm_expandBtn {
  align-self: flex-start;
  margin-top: 2px;
  font-size: 12px !important;
  color: var(--dsw-alias-brand-primary) !important;
  padding: 2px 8px !important;
  height: 26px !important;
}

.dshbm_expandBtn:hover {
  background: var(--dsw-alias-interactive-bg-hover) !important;
}

.dshbm_note {
  font-size: 13px;
  line-height: 1.55;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-2);
  border-left: 3px solid var(--dsw-alias-brand-primary);
  border-radius: 0 8px 8px 0;
  padding: 8px 12px;
  word-break: break-word;
}

.dshbm_noteTitle {
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
  margin-bottom: 2px;
}

.dshbm_meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 4px;
}

.dshbm_metaLeft {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.dshbm_metaRight {
  display: flex;
  align-items: center;
  gap: 6px;
}

.dshbm_time {
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
}

.dshbm_rowTags {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.dshbm_rowTag {
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 6px;
  padding: 1px 7px;
  background: var(--dsw-alias-bg-layer-2);
}

.dshbm_dangerHover:hover:not(:disabled) {
  color: var(--dsw-alias-state-error-primary) !important;
  background: var(--dsw-alias-interactive-bg-hover) !important;
}

.dshbm_cardEdit {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 10px;
}

.dshbm_editLabel {
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}

.dshbm_editArea {
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  width: 100%;
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  border-radius: 8px;
  padding: 8px 10px;
  resize: vertical;
}

.dshbm_editArea:focus {
  outline: none;
  border-color: var(--dsw-alias-brand-primary);
}

.dshbm_editInput {
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  width: 100%;
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  border-radius: 8px;
  padding: 6px 10px;
}

.dshbm_editInput:focus {
  outline: none;
  border-color: var(--dsw-alias-brand-primary);
}

.dshbm_quickTags {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  align-items: center;
}

.dshbm_quickTagHint {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}

.dshbm_quickTagBtn {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  border: 1px dashed var(--dsw-alias-border-l2);
  background: transparent;
  border-radius: 6px;
  padding: 1px 6px;
  cursor: pointer;
  font-family: inherit;
}

.dshbm_quickTagBtn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.dshbm_editActions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 4px;
}

.dshbm_deleteConfirm {
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l2);
  padding: 2px 8px;
  border-radius: 8px;
}

.dshbm_deleteConfirmText {
  font-size: 12px;
  color: var(--dsw-alias-state-error-primary);
}

.dshbm_deleteConfirmBtn {
  background: var(--dsw-alias-state-error-primary) !important;
  color: #fff !important;
}

.dshbm_empty {
  padding: 64px 16px;
  text-align: center;
  color: var(--dsw-alias-label-secondary);
  font-size: 14px;
  line-height: 1.8;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}

.dshbm_emptyIcon {
  color: var(--dsw-alias-label-tertiary);
}

/* Detail Modal Styles */
.dshbm_detailModal {
  max-width: 780px !important;
  width: 90vw !important;
  transition: max-width 0.2s ease;
}

.dshbm_detailModalWide {
  max-width: 1060px !important;
  width: 95vw !important;
}

.dshbm_detailModalBody {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-height: 72vh;
  overflow-y: auto;
  padding: 8px 4px 16px;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}

.dshbm_detailMetaRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  flex-wrap: wrap;
}

.dshbm_detailSessionInfo {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.dshbm_typoraEditorCard {
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dshbm_liveDoc {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 240px;
}

.dshbm_liveBlockWrapper {
  position: relative;
  border-radius: 8px;
  padding: 6px 8px;
  margin: -2px -4px;
  transition: background 0.15s, box-shadow 0.15s;
  cursor: text;
}

.dshbm_liveBlockWrapper:hover:not(.dshbm_liveBlockActive) {
  background: var(--dsw-alias-interactive-bg-hover);
  outline: 1px dashed var(--dsw-alias-border-l2);
}

.dshbm_liveBlockActive {
  background: var(--dsw-alias-bg-layer-2);
  border-radius: 8px;
  box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary);
  padding: 8px 10px;
}

.dshbm_blockTextarea {
  width: 100%;
  border: none;
  background: transparent;
  outline: none;
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code, monospace);
  font-size: 13.5px;
  line-height: 1.6;
  resize: vertical;
  padding: 4px;
  box-sizing: border-box;
}

/* Real-time Syntax Highlighted Editor */
.dshbm_detailModalWide {
  width: min(1040px, 94vw) !important;
  max-width: 1080px !important;
}

.dshbm_splitEditorRoot {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
}

.dshbm_splitLayout {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  width: 100%;
  box-sizing: border-box;
}

@media (max-width: 768px) {
  .dshbm_splitLayout {
    grid-template-columns: 1fr;
  }
}

.dshbm_splitCol {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  width: 100%;
}

.dshbm_splitHeader {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
  padding: 0 4px;
}

.dshbm_splitStats {
  font-size: 11px;
  font-weight: normal;
  color: var(--dsw-alias-label-tertiary);
}

.dshbm_splitEditorBox {
  position: relative;
  width: 100%;
  height: 400px;
  background: var(--dsw-alias-bg-layer-1, #f9fafb);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 10px;
  overflow: hidden;
  box-sizing: border-box;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.dshbm_splitEditorBox:focus-within {
  border-color: var(--dsw-alias-brand-primary, #3b82f6);
  box-shadow: 0 0 0 1px var(--dsw-alias-brand-primary, #3b82f6);
}

body[data-ds-dark-theme] .dshbm_splitEditorBox,
[data-theme="dark"] .dshbm_splitEditorBox {
  background: #161618;
}

.dshbm_highlightBackdrop,
.dshbm_highlightTextarea {
  margin: 0;
  padding: 12px 14px;
  box-sizing: border-box;
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
  font-size: 13px;
  line-height: 1.6;
  letter-spacing: normal;
  tab-size: 2;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: break-word;
}

.dshbm_highlightBackdrop {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  pointer-events: none;
  overflow-y: auto;
  color: var(--dsw-alias-label-primary);
  background: transparent;
  user-select: none;
  z-index: 0;
}

.dshbm_highlightTextarea {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  background: transparent;
  border: none;
  outline: none;
  color: transparent;
  caret-color: var(--dsw-alias-label-primary);
  resize: none;
  overflow-y: auto;
  z-index: 1;
}

.dshbm_highlightTextarea::selection {
  background: rgba(59, 130, 246, 0.25);
  color: transparent;
}

/* Syntax Token Colors (Native DSH palette) */
.dshbm-hl-fence { color: #d97706; font-weight: 700; }
.dshbm-hl-hash { color: #2563eb; font-weight: 800; }
.dshbm-hl-htext { color: var(--dsw-alias-label-primary); font-weight: 700; }
.dshbm-hl-quote { color: #059669; font-weight: 700; }
.dshbm-hl-qtext { color: var(--dsw-alias-label-secondary); }
.dshbm-hl-bullet { color: #0891b2; font-weight: 700; }
.dshbm-hl-hr { color: var(--dsw-alias-label-tertiary); font-weight: 700; }
.dshbm-hl-bold { color: #dc2626; font-weight: 700; }
.dshbm-hl-italic { color: #db2777; font-style: italic; }
.dshbm-hl-code { color: #059669; background: rgba(5, 150, 105, 0.1); padding: 1px 4px; border-radius: 4px; }
.dshbm-hl-pipe { color: #7c3aed; font-weight: 700; }

body[data-ds-dark-theme] .dshbm-hl-fence, [data-theme="dark"] .dshbm-hl-fence { color: #fbbf24; }
body[data-ds-dark-theme] .dshbm-hl-hash, [data-theme="dark"] .dshbm-hl-hash { color: #60a5fa; }
body[data-ds-dark-theme] .dshbm-hl-quote, [data-theme="dark"] .dshbm-hl-quote { color: #34d399; }
body[data-ds-dark-theme] .dshbm-hl-bullet, [data-theme="dark"] .dshbm-hl-bullet { color: #38bdf8; }
body[data-ds-dark-theme] .dshbm-hl-bold, [data-theme="dark"] .dshbm-hl-bold { color: #f87171; }
body[data-ds-dark-theme] .dshbm-hl-italic, [data-theme="dark"] .dshbm-hl-italic { color: #f472b6; }
body[data-ds-dark-theme] .dshbm-hl-code, [data-theme="dark"] .dshbm-hl-code { color: #34d399; background: rgba(52, 211, 153, 0.15); }
body[data-ds-dark-theme] .dshbm-hl-pipe, [data-theme="dark"] .dshbm-hl-pipe { color: #a78bfa; }

.dshbm_splitPreviewBox {
  width: 100%;
  height: 400px;
  overflow-y: auto;
  background: var(--dsw-alias-bg-layer-1, #f9fafb);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  padding: 12px 16px;
  box-sizing: border-box;
}

body[data-ds-dark-theme] .dshbm_splitPreviewBox,
[data-theme="dark"] .dshbm_splitPreviewBox {
  background: #18191c;
}

.dshbm_docEditorStatusBar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  padding: 2px 4px;
}

.dshbm_docEditorKeyHint code {
  font-family: var(--ds-font-family-code, monospace);
  padding: 1px 4px;
  border-radius: 3px;
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.1));
}

.dshbm_docEditorMetaSection {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}

/* Markdown Code & Typography styling */
.dshbm_snippetWrap h1, .dshbm_detailFullMarkdown h1 { font-size: 20px !important; font-weight: 700 !important; line-height: 1.4 !important; margin: 16px 0 8px !important; color: var(--dsw-alias-label-primary) !important; }
.dshbm_snippetWrap h2, .dshbm_detailFullMarkdown h2 { font-size: 17px !important; font-weight: 700 !important; line-height: 1.4 !important; margin: 14px 0 6px !important; color: var(--dsw-alias-label-primary) !important; }
.dshbm_snippetWrap h3, .dshbm_detailFullMarkdown h3 { font-size: 15px !important; font-weight: 600 !important; line-height: 1.45 !important; margin: 12px 0 4px !important; color: var(--dsw-alias-label-primary) !important; }
.dshbm_snippetWrap h4, .dshbm_detailFullMarkdown h4 { font-size: 13.5px !important; font-weight: 600 !important; line-height: 1.45 !important; margin: 8px 0 4px !important; color: var(--dsw-alias-label-primary) !important; }
.dshbm_snippetWrap p, .dshbm_detailFullMarkdown p { font-size: 13.5px !important; line-height: 1.65 !important; margin: 6px 0 !important; }
.dshbm_snippetWrap ul, .dshbm_detailFullMarkdown ul { padding-left: 20px !important; margin: 6px 0 !important; list-style-type: disc !important; }
.dshbm_snippetWrap ol, .dshbm_detailFullMarkdown ol { padding-left: 20px !important; margin: 6px 0 !important; list-style-type: decimal !important; }
.dshbm_snippetWrap li, .dshbm_detailFullMarkdown li { margin: 3px 0 !important; line-height: 1.55 !important; }

.dshbm_snippetWrap table, .dshbm_detailFullMarkdown table {
  border-collapse: collapse !important;
  width: 100% !important;
  margin: 12px 0 !important;
  font-size: 13px !important;
  border: 1px solid var(--dsw-alias-border-l2) !important;
  border-radius: 8px !important;
  overflow: hidden !important;
}
.dshbm_snippetWrap th, .dshbm_detailFullMarkdown th {
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,.08)) !important;
  border: 1px solid var(--dsw-alias-border-l2) !important;
  padding: 8px 12px !important;
  font-weight: 600 !important;
  color: var(--dsw-alias-label-primary) !important;
  text-align: left !important;
}
.dshbm_snippetWrap td, .dshbm_detailFullMarkdown td {
  border: 1px solid var(--dsw-alias-border-l1) !important;
  padding: 8px 12px !important;
  color: var(--dsw-alias-label-secondary) !important;
  line-height: 1.5 !important;
}
.dshbm_snippetWrap tr:nth-child(even) td, .dshbm_detailFullMarkdown tr:nth-child(even) td {
  background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,.02)) !important;
}

.dshbm_snippetWrap blockquote, .dshbm_detailFullMarkdown blockquote {
  margin: 8px 0 !important;
  padding: 6px 12px !important;
  border-left: 3px solid var(--dsw-alias-brand-primary) !important;
  background: var(--dsw-alias-bg-layer-2) !important;
  border-radius: 0 6px 6px 0 !important;
  color: var(--dsw-alias-label-secondary) !important;
}
.dshbm_snippetWrap hr, .dshbm_detailFullMarkdown hr {
  border: none !important;
  border-top: 1px solid var(--dsw-alias-border-l1) !important;
  margin: 12px 0 !important;
}

/* Light mode code blocks */
.dshbm_snippetWrap pre, .dshbm_detailFullMarkdown pre, .dshbm_liveDoc pre,
.dshbm_snippetWrap pre[class*="plain"], .dshbm_detailFullMarkdown pre[class*="plain"] {
  white-space: pre !important;
  word-break: normal !important;
  overflow-x: auto !important;
  padding: 12px 16px !important;
  border-radius: 8px !important;
  background: #f6f8fa !important;
  border: 1px solid rgba(0, 0, 0, 0.1) !important;
  color: var(--dsw-alias-label-primary, #0f1115) !important;
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace) !important;
  font-size: 12.5px !important;
  line-height: 1.55 !important;
  margin: 10px 0 !important;
}

/* Dark mode code blocks */
body[data-ds-dark-theme] .dshbm_snippetWrap pre,
body[data-ds-dark-theme] .dshbm_detailFullMarkdown pre,
body[data-ds-dark-theme] .dshbm_liveDoc pre,
body[data-ds-dark-theme] .dshbm_snippetWrap pre[class*="plain"],
body[data-ds-dark-theme] .dshbm_detailFullMarkdown pre[class*="plain"],
[data-theme="dark"] .dshbm_snippetWrap pre,
[data-theme="dark"] .dshbm_detailFullMarkdown pre,
[data-theme="dark"] .dshbm_liveDoc pre,
[data-theme="dark"] .dshbm_snippetWrap pre[class*="plain"],
[data-theme="dark"] .dshbm_detailFullMarkdown pre[class*="plain"] {
  background: #18191c !important;
  border: 1px solid rgba(255, 255, 255, 0.12) !important;
  color: #e5e7eb !important;
}

.dshbm_liveDoc code,
.dshbm_detailFullMarkdown code,
.dshbm_snippetWrap code {
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace) !important;
}

/* Light mode inline code */
.dshbm_liveDoc :not(pre) > code,
.dshbm_detailFullMarkdown :not(pre) > code,
.dshbm_snippetWrap :not(pre) > code {
  font-size: 12px !important;
  padding: 2px 6px !important;
  border-radius: 4px !important;
  background: rgba(0, 0, 0, 0.05) !important;
  color: var(--dsw-alias-label-primary, #0f1115) !important;
  border: 1px solid rgba(0, 0, 0, 0.08) !important;
  white-space: nowrap !important;
}

/* Dark mode inline code */
body[data-ds-dark-theme] .dshbm_liveDoc :not(pre) > code,
body[data-ds-dark-theme] .dshbm_detailFullMarkdown :not(pre) > code,
body[data-ds-dark-theme] .dshbm_snippetWrap :not(pre) > code,
[data-theme="dark"] .dshbm_liveDoc :not(pre) > code,
[data-theme="dark"] .dshbm_detailFullMarkdown :not(pre) > code,
[data-theme="dark"] .dshbm_snippetWrap :not(pre) > code {
  background: rgba(255, 255, 255, 0.08) !important;
  color: #e5e7eb !important;
  border: 1px solid rgba(255, 255, 255, 0.12) !important;
}

.dshbm_detailSnippetTextarea {
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  width: 100%;
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code, monospace);
  font-size: 13px;
  line-height: 1.6;
  border-radius: 8px;
  padding: 10px 12px;
  resize: vertical;
  min-height: 160px;
  max-height: 380px;
}

.dshbm_detailSnippetTextarea:focus {
  outline: none;
  border-color: var(--dsw-alias-brand-primary);
}

.dshbm_detailFullMarkdown {
  font-size: 14px;
  line-height: 1.65;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  padding: 16px 20px;
}

.dshbm_detailSection {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.dshbm_detailModalFooter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 12px;
}

.dshbm_detailModalFooterLeft {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dshbm_detailModalFooterRight {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* Sidebar footer 3-button row layout (设置 | 快捷键 | 收藏) - strictly scoped to footArea */
[class*="footArea"] {
  display: flex !important;
  flex-direction: row !important;
  flex-wrap: wrap !important;
  align-items: center !important;
  gap: 4px !important;
  width: 100% !important;
  box-sizing: border-box !important;
}

[class*="footArea"] [class*="footerActions"],
[class*="footArea"] [data-slot="sidebar.footer.action"] {
  display: contents !important;
}

body:is([data-dsh-desktop-mode="extended"], [data-dsh-desktop-mode="advanced"], [data-dsh-desktop-mode="compatibility"]) [class*="footArea"] [data-slot="sidebar.footer.action"] {
  display: contents !important;
  max-height: none !important;
  overflow: visible !important;
  flex-direction: row !important;
}

/* Row 1: Spend widget (100% full width) */
[class*="footArea"] .dsu-widget,
[class*="footArea"] [class*="dsu-widget"] {
  width: 100% !important;
  order: 0 !important;
  margin-bottom: 4px !important;
  flex: 0 0 100% !important;
}

/* Row 2, Button 1 (Left): Native Settings trigger button */
[class*="footArea"] > [class*="settingsArea"] {
  flex: 1 1 0px !important;
  min-width: 0 !important;
  width: auto !important;
  display: flex !important;
  order: 1 !important;
}

[class*="footArea"] > [class*="settingsArea"] > button,
[class*="footArea"] > [class*="settingsArea"] > [data-slot="sidebar.settings"] > button {
  flex: 1 1 0px !important;
  width: 100% !important;
  height: 36px !important;
  padding: 0 4px !important;
  margin: 0 !important;
  border-radius: 10px !important;
  font-size: 13px !important;
  gap: 6px !important;
  color: var(--dsw-alias-label-primary) !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  white-space: nowrap !important;
}

[class*="footArea"] > [class*="settingsArea"] > button:hover,
[class*="footArea"] > [class*="settingsArea"] > [data-slot="sidebar.settings"] > button:hover {
  background: var(--dsw-alias-interactive-bg-hover) !important;
}

/* Row 2, Button 2 (Middle): Shortcuts button */
[class*="footArea"] .dyn-kbd-foot-btn {
  order: 2 !important;
  flex: 1 1 0px !important;
  min-width: 0 !important;
  width: auto !important;
  height: 36px !important;
  padding: 0 4px !important;
  border-radius: 10px !important;
  font-size: 13px !important;
  gap: 6px !important;
  color: var(--dsw-alias-label-primary) !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  white-space: nowrap !important;
  border: none !important;
  background: transparent !important;
  cursor: pointer !important;
}

[class*="footArea"] .dyn-kbd-foot-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover) !important;
}

/* Row 2, Button 3 (Right): Bookmarks button */
[class*="footArea"] .dshbm_footerAction {
  order: 3 !important;
  flex: 1 1 0px !important;
  min-width: 0 !important;
  width: auto !important;
  height: 36px !important;
  padding: 0 4px !important;
  border-radius: 10px !important;
  font-size: 13px !important;
  gap: 6px !important;
  color: var(--dsw-alias-label-primary) !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  white-space: nowrap !important;
  border: none !important;
  background: transparent !important;
  cursor: pointer !important;
}

[class*="footArea"] .dshbm_footerAction:hover {
  background: var(--dsw-alias-interactive-bg-hover) !important;
}

.dshbm_footerLabel {
  font-size: 13px;
  white-space: nowrap;
}

/* When sidebar is collapsed (rail mode): only show the single centered Settings button */
[data-sidebar-collapsed] [class*="footArea"] .dyn-kbd-foot-btn,
[class*="collapsed"] [class*="footArea"] .dyn-kbd-foot-btn,
[data-sidebar-collapsed] [class*="footArea"] .dshbm_footerAction,
[class*="collapsed"] [class*="footArea"] .dshbm_footerAction {
  display: none !important;
}

[data-sidebar-collapsed] [class*="footArea"],
[class*="collapsed"] [class*="footArea"] {
  display: flex !important;
  flex-direction: column !important;
  align-items: center !important;
  width: auto !important;
}

[data-sidebar-collapsed] [class*="footArea"] [class*="settingsArea"],
[class*="collapsed"] [class*="footArea"] [class*="settingsArea"] {
  width: auto !important;
  flex: none !important;
  display: flex !important;
  justify-content: center !important;
}

[data-sidebar-collapsed] [class*="footArea"] .dsu-widget,
[class*="collapsed"] [class*="footArea"] .dsu-widget {
  width: 36px !important;
  height: 36px !important;
  min-width: 36px !important;
  max-width: 36px !important;
  flex: 0 0 36px !important;
  margin: 4px auto !important;
  order: 0 !important;
}

[data-sidebar-collapsed] [class*="footArea"] [class*="settingsArea"] button[class*="trigger"],
[data-sidebar-collapsed] [class*="footArea"] [class*="settingsArea"] .VOzbGW_trigger,
[class*="collapsed"] [class*="footArea"] [class*="settingsArea"] button[class*="trigger"],
[class*="collapsed"] [class*="footArea"] [class*="settingsArea"] .VOzbGW_trigger {
  width: 36px !important;
  height: 36px !important;
  border-radius: 50% !important;
  padding: 0 !important;
  margin: 4px 0 !important;
  justify-content: center !important;
}

.dshbm_actionWrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.dshbm_action {
  width: 28px;
  height: 28px;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  background: transparent;
  border: none;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
  padding: 6px;
  display: inline-flex;
  transition: background 0.15s, color 0.15s;
}

.dshbm_action:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.dshbm_action:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.dshbm_actionActive {
  color: #81858d;
}

.dshbm_actionActive:hover {
  color: #81858d;
}

body[data-ds-dark-theme] .dshbm_actionActive,
[data-ds-dark-theme] .dshbm_actionActive {
  color: #adb2b9;
}

body[data-ds-dark-theme] .dshbm_actionActive:hover,
[data-ds-dark-theme] .dshbm_actionActive:hover {
  color: #adb2b9;
}

.dshbm_msgEditor {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  right: auto;
  z-index: 60;
  padding: 12px;
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  box-shadow: var(--dsw-shadow-lv3, 0 4px 24px rgba(0, 0, 0, 0.18));
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 280px;
  max-width: calc(100vw - 32px);
  box-sizing: border-box;
}

.dshbm_failure {
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
  margin-top: 4px;
}
`;

const css = {
  view: "dshbm_view",
  overlay: "dshbm_view",
  backdrop: "dshbm_backdrop",
  head: "dshbm_head",
  headLeft: "dshbm_headLeft",
  headRight: "dshbm_headRight",
  headDivider: "dshbm_headDivider",
  headTitleGroup: "dshbm_headTitleGroup",
  headIcon: "dshbm_headIcon",
  title: "dshbm_title",
  countBadge: "dshbm_countBadge",
  summary: "dshbm_summary",
  body: "dshbm_body",
  inner: "dshbm_inner",
  toolbar: "dshbm_toolbar",
  toolbarRow: "dshbm_toolbarRow",
  filterRow: "dshbm_filterRow",
  filterButton: "dshbm_filterButton",
  filterChevron: "dshbm_filterChevron",
  searchWrap: "dshbm_searchWrap",
  searchIcon: "dshbm_searchIcon",
  searchInput: "dshbm_searchInput",
  searchKeyHint: "dshbm_searchKeyHint",
  searchClear: "dshbm_searchClear",
  tags: "dshbm_tags",
  list: "dshbm_list",
  card: "dshbm_card",
  cardHead: "dshbm_cardHead",
  cardSession: "dshbm_cardSession",
  sessionTitleText: "dshbm_sessionTitleText",
  sessionIcon: "dshbm_sessionIcon",
  jumpSmallIcon: "dshbm_jumpSmallIcon",
  workspaceBadge: "dshbm_workspaceBadge",
  snippetWrap: "dshbm_snippetWrap",
  snippetClamped: "dshbm_snippetClamped",
  snippetExpanded: "dshbm_snippetExpanded",
  expandBtn: "dshbm_expandBtn",
  note: "dshbm_note",
  noteTitle: "dshbm_noteTitle",
  meta: "dshbm_meta",
  metaLeft: "dshbm_metaLeft",
  metaRight: "dshbm_metaRight",
  time: "dshbm_time",
  rowTags: "dshbm_rowTags",
  rowTag: "dshbm_rowTag",
  dangerHover: "dshbm_dangerHover",
  cardEdit: "dshbm_cardEdit",
  editLabel: "dshbm_editLabel",
  editArea: "dshbm_editArea",
  editInput: "dshbm_editInput",
  quickTags: "dshbm_quickTags",
  quickTagHint: "dshbm_quickTagHint",
  quickTagBtn: "dshbm_quickTagBtn",
  editActions: "dshbm_editActions",
  deleteConfirm: "dshbm_deleteConfirm",
  deleteConfirmText: "dshbm_deleteConfirmText",
  deleteConfirmBtn: "dshbm_deleteConfirmBtn",
  detailModal: "dshbm_detailModal",
  detailModalWide: "dshbm_detailModalWide",
  detailModalBody: "dshbm_detailModalBody",
  detailMetaRow: "dshbm_detailMetaRow",
  detailSessionInfo: "dshbm_detailSessionInfo",
  detailSnippetTextarea: "dshbm_detailSnippetTextarea",
  detailFullMarkdown: "dshbm_detailFullMarkdown",
  detailSection: "dshbm_detailSection",
  docEditorRoot: "dshbm_docEditorRoot",
  docEditorHeader: "dshbm_docEditorHeader",
  docEditorTabs: "dshbm_docEditorTabs",
  docEditorTabBtn: "dshbm_docEditorTabBtn",
  docEditorTabActive: "dshbm_docEditorTabActive",
  docEditorToolbar: "dshbm_docEditorToolbar",
  toolbarToolBtn: "dshbm_toolbarToolBtn",
  docEditorBody: "dshbm_docEditorBody",
  docEditorTextarea: "dshbm_docEditorTextarea",
  docEditorPreview: "dshbm_docEditorPreview",
  docEditorStatusBar: "dshbm_docEditorStatusBar",
  docEditorKeyHint: "dshbm_docEditorKeyHint",
  docEditorMetaSection: "dshbm_docEditorMetaSection",
  splitLayout: "dshbm_splitLayout",
  splitCol: "dshbm_splitCol",
  splitHeader: "dshbm_splitHeader",
  splitPreviewBox: "dshbm_splitPreviewBox",
  splitEditorBox: "dshbm_splitEditorBox",
  editModeSwitch: "dshbm_editModeSwitch",
  editModeBtn: "dshbm_editModeBtn",
  editModeBtnActive: "dshbm_editModeBtnActive",
  typoraToolbar: "dshbm_typoraToolbar",
  toolbarGroup: "dshbm_toolbarGroup",
  toolBtn: "dshbm_toolBtn",
  toolDivider: "dshbm_toolDivider",
  typoraEditorCard: "dshbm_typoraEditorCard",
  typoraStatusBar: "dshbm_typoraStatusBar",
  liveDoc: "dshbm_liveDoc",
  liveBlockWrapper: "dshbm_liveBlockWrapper",
  liveBlockActive: "dshbm_liveBlockActive",
  blockTextarea: "dshbm_blockTextarea",
  blockHint: "dshbm_blockHint",
  addBlockBtn: "dshbm_addBlockBtn",
  highlightEditorContainer: "dshbm_highlightEditorContainer",
  highlightBackdrop: "dshbm_highlightBackdrop",
  highlightTextarea: "dshbm_highlightTextarea",
  detailModalFooter: "dshbm_detailModalFooter",
  detailModalFooterLeft: "dshbm_detailModalFooterLeft",
  detailModalFooterRight: "dshbm_detailModalFooterRight",
  empty: "dshbm_empty",
  emptyIcon: "dshbm_emptyIcon",
  footerAction: "dshbm_footerAction",
  footerLabel: "dshbm_footerLabel",
  actionWrap: "dshbm_actionWrap",
  action: "dshbm_action",
  actionActive: "dshbm_actionActive",
  msgEditor: "dshbm_msgEditor",
  failure: "dshbm_failure",
};

const cssTagId = "dsh-bookmarks/client.css";
if (typeof document !== "undefined" && document.querySelector(`style[data-plugin-css=${JSON.stringify(cssTagId)}]`) === null) {
  const tag = document.createElement("style");
  tag.dataset.plugin = "dsh-bookmarks";
  tag.dataset.pluginCss = cssTagId;
  tag.textContent = cssText;
  document.head.appendChild(tag);
}

// ── locales ──────────────────────────────────────────────────────────────────

const zh = {
  "action.bookmark": "收藏这条回复",
  "action.remove": "取消收藏",
  "action.edit": "编辑收藏",
  "action.delete": "删除",
  "action.jump": "跳转会话",
  "action.viewDetail": "查看详情",
  "note.placeholder": "添加收藏备注（可选）",
  "note.aria": "收藏备注",
  "note.save": "保存",
  "note.cancel": "取消",
  "tags.placeholder": "添加标签，用逗号或回车分隔（可选）",
  "tags.aria": "收藏标签",
  "center.title": "收藏",
  "center.back": "返回",
  "center.empty": "还没有收藏。在 AI 回复下方点击归档图标即可收藏。",
  "center.search": "搜索内容、备注、标签或会话…",
  "center.all": "全部",
  "center.export": "导出 Markdown",
  "center.copyAll": "复制全部",
  "center.noResults": "没有找到匹配的收藏",
  "center.editNote": "编辑备注与标签",
  "center.copy": "复制内容",
  "center.copied": "已复制",
  "center.expand": "展开全文",
  "center.collapse": "收起全文",
  "center.sortNewest": "最新优先",
  "center.sortOldest": "最早优先",
  "center.filterWorkspaceAll": "全部工作目录",
  "center.filterSessionAll": "全部会话",
  "center.filterTimeAll": "全部时间",
  "center.filterTimeToday": "今天",
  "center.filterTimeWeek": "近 7 天",
  "center.filterTimeMonth": "近 30 天",
  "center.confirmDelete": "确认删除此收藏？",
  "center.confirm": "确定",
  "center.clearFilters": "清空筛选",
  "detail.title": "收藏详情",
  "detail.outline": "文章大纲",
  "detail.outlineShow": "显示大纲",
  "detail.outlineHide": "隐藏大纲",
  "detail.outlineEmpty": "未检测到 Markdown 标题",
  "export.exportedAt": "导出时间",
  "export.session": "会话",
  "export.tags": "标签",
  "error.conflict": "这条收藏已在别处改动，已显示最新状态",
  "error.load": "收藏状态加载失败",
  "error.generic": "收藏保存失败",
  "error.session-gone": "会话已不存在",
  "error.target-gone": "目标消息不存在",
  "error.note-blank": "备注不能为空",
  "error.note-too-large": "备注太长",
  "error.tags-invalid": "标签无效",
};

const en = {
  "action.bookmark": "Bookmark this reply",
  "action.remove": "Remove bookmark",
  "action.edit": "Edit bookmark",
  "action.delete": "Delete",
  "action.jump": "Open session",
  "action.viewDetail": "View Details",
  "note.placeholder": "Add a note (optional)",
  "note.aria": "Bookmark note",
  "note.save": "Save",
  "note.cancel": "Cancel",
  "tags.placeholder": "Tags, comma or enter separated (optional)",
  "tags.aria": "Bookmark tags",
  "center.title": "Bookmarks",
  "center.back": "Back",
  "center.empty": "No bookmarks yet. Hover an assistant reply and click the archive icon to bookmark it.",
  "center.search": "Search content, notes, tags or sessions…",
  "center.all": "All",
  "center.export": "Export Markdown",
  "center.copyAll": "Copy All",
  "center.noResults": "No matching bookmarks found",
  "center.editNote": "Edit note & tags",
  "center.copy": "Copy content",
  "center.copied": "Copied",
  "center.expand": "Expand",
  "center.collapse": "Collapse",
  "center.sortNewest": "Newest first",
  "center.sortOldest": "Oldest first",
  "center.filterWorkspaceAll": "All Workspaces",
  "center.filterSessionAll": "All Sessions",
  "center.filterTimeAll": "All Time",
  "center.filterTimeToday": "Today",
  "center.filterTimeWeek": "Last 7 Days",
  "center.filterTimeMonth": "Last 30 Days",
  "center.confirmDelete": "Delete this bookmark?",
  "center.confirm": "Confirm",
  "center.clearFilters": "Clear filters",
  "detail.title": "Bookmark Details",
  "detail.outline": "Outline",
  "detail.outlineShow": "Show outline",
  "detail.outlineHide": "Hide outline",
  "detail.outlineEmpty": "No Markdown headings found",
  "export.exportedAt": "Exported at",
  "export.session": "Session",
  "export.tags": "Tags",
  "error.conflict": "This bookmark changed elsewhere; the latest state is shown",
  "error.load": "Could not load bookmarks",
  "error.generic": "Could not save bookmark",
  "error.session-gone": "The session no longer exists",
  "error.target-gone": "The target message no longer exists",
  "error.note-blank": "The note must not be blank",
  "error.note-too-large": "The note is too long",
  "error.tags-invalid": "Invalid tags",
};

// ── shared plumbing ──────────────────────────────────────────────────────────

const defaultT = (k) => zh[k] || en[k] || k;
function getSafeT(t) {
  if (typeof t === "function") {
    return (k) => {
      try {
        const val = t(k);
        return (val && val !== k) ? val : (zh[k] || en[k] || val || k);
      } catch {
        return zh[k] || en[k] || k;
      }
    };
  }
  return defaultT;
}

const OK = Object.freeze({ ok: true });
const DISPOSED = Object.freeze({
  ok: false,
  error: Object.freeze({ code: "disposed", message: "bookmark store is disposed" }),
});
const INITIAL_VIEW = Object.freeze({ status: "cold", items: new Map(), error: null });

const keyOf = (sessionId, messageId) => `${sessionId}\u0000${messageId}`;

/** Human-readable text for one business failure code. */
function describe(code) {
  switch (code) {
    case "session-not-found":
      return "error.session-gone";
    case "target-not-found":
      return "error.target-gone";
    case "version-conflict":
      return "error.conflict";
    case "note-blank":
      return "error.note-blank";
    case "note-too-large":
      return "error.note-too-large";
    case "tags-invalid":
      return "error.tags-invalid";
    default:
      return code;
  }
}

function fail(code) {
  return { ok: false, error: { code, message: describe(code) } };
}

function carrierFailure(error) {
  return { ok: false, error: { code: error.code, message: error.message } };
}

/** Open/close cell shared by the sidebar toggle, the overlay, and Alt+B. */
const centerOpen = (() => {
  let open = false;
  const listeners = new Set();
  const emit = () => {
    for (const listener of listeners)
      try {
        listener();
      } catch {
        /* subscriber failure is isolated */
      }
  };
  return {
    get: () => open,
    set: (value) => {
      if (open !== value) {
        open = value;
        emit();
      }
    },
    toggle: () => {
      open = !open;
      emit();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
})();

// ── store ────────────────────────────────────────────────────────────────────

// Purge legacy snippet cache that was corrupting markdown with flat DOM text
try {
  localStorage.removeItem("dshbm_snippets_v2");
  localStorage.removeItem("dshbm_snippets");
} catch {}

/**
 * One global object layer over the `bookmarks` Remote. A single list read
 * seeds every per-message control and the center; mutations are serialized and
 * reconcile compare-and-set conflicts the way the official message-feedback
 * controller does.
 */
class BookmarkStore {
  getRemote;
  view = INITIAL_VIEW;
  listeners = new Set();
  loadPromise = null;
  operationTail = Promise.resolve();
  disposed = false;

  constructor(remote) {
    this.getRemote = typeof remote === "function" ? remote : () => remote;
  }

  get remote() {
    return this.getRemote();
  }

  getSnapshot = () => this.view;
  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  ensure() {
    if (this.view.status === "ready") return Promise.resolve(OK);
    return this.refresh();
  }

  refresh() {
    if (this.loadPromise !== null) return this.loadPromise;
    this.publish({ status: "loading", items: this.view.items, error: null });
    const pending = this.load();
    this.loadPromise = pending;
    return pending.finally(() => {
      this.loadPromise = null;
    });
  }

  resync() {
    return this.mutate(() => this.refresh(), { seed: false });
  }

  /** Create a bookmark when absent; an existing bookmark is left untouched. */
  bookmark(sessionId, messageId, clientSnippet) {
    return this.mutate(async () => {
      const observed = this.view.items.get(keyOf(sessionId, messageId));
      if (observed !== void 0) return OK;
      return await this.putCommitted(sessionId, messageId, void 0, [], null, clientSnippet);
    });
  }

  /** Create or replace note/tags/snippet for one bookmark. */
  update(sessionId, messageId, note, tags, snippet) {
    return this.mutate(async () => {
      const observed = this.view.items.get(keyOf(sessionId, messageId));
      return await this.putCommitted(sessionId, messageId, note, tags, observed?.version ?? null, snippet);
    });
  }

  /** Remove one bookmark. */
  remove(sessionId, messageId) {
    return this.mutate(async () => {
      const observed = this.view.items.get(keyOf(sessionId, messageId));
      if (observed === void 0) return OK;
      return await this.deleteCommitted(sessionId, messageId, observed);
    });
  }

  async putCommitted(sessionId, messageId, note, tags, ifVersion, clientSnippet) {
    const remote = this.remote;
    if (!remote) return fail("service-not-ready");
    const key = keyOf(sessionId, messageId);
    const carried = await remote.put({
      sessionId,
      messageId,
      ...(note === void 0 ? {} : { note }),
      tags,
      ...(clientSnippet ? { snippet: clientSnippet } : {}),
      ifVersion,
    });
    if (!carried.ok) return carrierFailure(carried.error);
    const result = carried.value;
    if (result.ok) {
      const saved = result.value;
      this.commit(key, saved);
      return OK;
    }
    if (result.error.code === "version-conflict") this.commit(key, result.error.current);
    return fail(result.error.code);
  }

  async deleteCommitted(sessionId, messageId, observed) {
    const remote = this.remote;
    if (!remote) return fail("service-not-ready");
    const carried = await remote.delete({
      sessionId,
      messageId,
      ifVersion: observed.version,
    });
    if (!carried.ok) return carrierFailure(carried.error);
    const result = carried.value;
    if (result.ok) {
      this.commit(keyOf(sessionId, messageId), null);
      return OK;
    }
    if (result.error.code === "version-conflict") this.commit(keyOf(sessionId, messageId), result.error.current);
    return fail(result.error.code);
  }

  dispose() {
    this.disposed = true;
    this.listeners.clear();
  }

  async load() {
    try {
      const remote = this.remote;
      if (!remote) {
        return OK;
      }
      const carried = await remote.list();
      if (this.disposed) return OK;
      if (!carried.ok) {
        this.publish({ status: "error", items: this.view.items, error: carried.error.message });
        return carrierFailure(carried.error);
      }
      const result = carried.value;
      if (!result.ok) {
        this.publish({ status: "error", items: this.view.items, error: describe(result.error.code) });
        return fail(result.error.code);
      }
      const items = new Map();
      for (const item of result.value.items) {
        const key = keyOf(item.sessionId, item.messageId);
        items.set(key, item);
      }
      this.publish({ status: "ready", items, error: null });
      return OK;
    } catch (error) {
      if (this.disposed) return OK;
      const message = error instanceof Error ? error.message : "bookmark list failed";
      this.publish({ status: "error", items: this.view.items, error: message });
      return { ok: false, error: { code: "transport", message } };
    }
  }

  mutate(operation, options = {}) {
    const guarded = async () => {
      if (this.disposed) return DISPOSED;
      if (options.seed !== false) {
        const loaded = await this.ensure();
        if (!loaded.ok) return loaded;
        if (this.disposed) return DISPOSED;
      }
      try {
        return await operation();
      } catch (error) {
        return {
          ok: false,
          error: {
            code: "transport",
            message: error instanceof Error ? error.message : "bookmark mutation failed",
          },
        };
      }
    };
    const result = this.operationTail.then(guarded, guarded);
    this.operationTail = result.then(
      () => void 0,
      () => void 0,
    );
    return result;
  }

  commit(key, item) {
    const items = new Map(this.view.items);
    if (item === null) items.delete(key);
    else items.set(key, item);
    this.publish({ status: "ready", items, error: null });
  }

  publish(view) {
    this.view = Object.freeze(view);
    for (const listener of this.listeners)
      try {
        listener();
      } catch (error) {
        console.error("[dsh-bookmarks] subscriber threw:", error);
      }
  }
}

let activeStore = null;

function useBookmarksFallback(selector = (v) => v) {
  if (!activeStore) return selector(INITIAL_VIEW);
  const snapshot = useSyncExternalStore(activeStore.subscribe, activeStore.getSnapshot);
  return selector(snapshot);
}

// ── UI components ────────────────────────────────────────────────────────────

/** Per-message action button + note popover editor in the assistant action strip. */
function BookmarkAction({ messageId, sessionId, ensure, bookmark, update, remove, useBookmarks, t }) {
  const useStore = typeof useBookmarks === "function" ? useBookmarks : useBookmarksFallback;
  const item = useStore((view) => view.items.get(keyOf(sessionId, messageId)));
  const loadFailed = useStore((view) => view.status === "error");
  const [editorOpen, setEditorOpen] = useState(false);
  const [draftNote, setDraftNote] = useState("");
  const [draftTags, setDraftTags] = useState("");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(null);
  const seeded = useRef(false);
  const alive = useRef(true);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const seed = useCallback(() => {
    if (seeded.current) return;
    seeded.current = true;
    ensure();
  }, [ensure]);

  useEffect(() => {
    if (!editorOpen) return;
    const onPointerDown = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (panelRef.current?.contains(e.target)) return;
      setEditorOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setEditorOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [editorOpen]);

  const settle = useCallback(
    (result) => {
      if (!alive.current) return;
      setPending(false);
      if (result.ok) {
        setFailure(null);
        return;
      }
      setFailure(t(describe(result.error?.code ?? "error.generic")));
    },
    [t],
  );

  const onToggle = useCallback(() => {
    if (item !== void 0) {
      if (!editorOpen) {
        setDraftNote(item.note ?? "");
        setDraftTags((item.tags ?? []).join(", "));
      }
      setEditorOpen(!editorOpen);
      return;
    }
    setPending(true);
    setFailure(null);
    bookmark(messageId).then((result) => {
      settle(result);
      if (result.ok && alive.current) {
        setDraftNote("");
        setDraftTags("");
        setEditorOpen(true);
      }
    });
  }, [bookmark, editorOpen, item, messageId, settle]);

  const onSave = useCallback(() => {
    setPending(true);
    setFailure(null);
    const note = draftNote.trim();
    const tags = draftTags
      .split(/[,，]/)
      .map((tag) => tag.trim())
      .filter(Boolean);
    update(messageId, note, tags).then((result) => {
      settle(result);
      if (result.ok && alive.current) setEditorOpen(false);
    });
  }, [draftNote, draftTags, messageId, settle, update]);

  const onDelete = useCallback(() => {
    setPending(true);
    setFailure(null);
    remove(messageId).then((result) => {
      settle(result);
      if (result.ok && alive.current) setEditorOpen(false);
    });
  }, [messageId, remove, settle]);

  const label = item === void 0 ? t("action.bookmark") : t("action.edit");
  return (
    <div className={css.actionWrap}>
      <Tooltip label={label} side="bottom">
        <button
          ref={triggerRef}
          type="button"
          className={clsx(css.action, item !== void 0 && css.actionActive)}
          aria-label={label}
          aria-pressed={item !== void 0}
          disabled={pending}
          onFocus={seed}
          onPointerEnter={seed}
          onClick={onToggle}
        >
          {item !== void 0 ? (
            <IconArchiveFill20 size={16} />
          ) : (
            <IconArchiveOutline20 size={16} />
          )}
        </button>
      </Tooltip>
      {item !== void 0 && editorOpen && (
        <div ref={panelRef} className={css.msgEditor}>
          <textarea
            className={css.editArea}
            aria-label={t("note.aria")}
            placeholder={t("note.placeholder")}
            value={draftNote}
            rows={2}
            onChange={(event) => setDraftNote(event.target.value)}
          />
          <input
            className={css.editInput}
            aria-label={t("tags.aria")}
            placeholder={t("tags.placeholder")}
            value={draftTags}
            onChange={(event) => setDraftTags(event.target.value)}
          />
          <div className={css.editActions}>
            <Button
              variant="primary"
              size="sm"
              icon={<IconCheckOutline16 />}
              disabled={pending}
              onClick={onSave}
            >
              {t("note.save")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={css.dangerHover}
              disabled={pending}
              onClick={onDelete}
            >
              {t("action.delete")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditorOpen(false)}
            >
              {t("note.cancel")}
            </Button>
          </div>
        </div>
      )}
      {failure === null && loadFailed && (
        <span className={css.failure} role="status">
          {t("error.load")}
        </span>
      )}
      {failure !== null && (
        <span className={css.failure} role="status">
          {failure}
        </span>
      )}
    </div>
  );
}

/** Sidebar footer toggle for the bookmark center. */
function BookmarkCenterToggle({
  ensure,
  refresh,
  t,
  wide = true,
}) {
  if (!wide) return null;
  const safeT = getSafeT(t);
  const open = useSyncExternalStore(centerOpen.subscribe, centerOpen.get);
  const seeded = useRef(false);

  const seed = useCallback(() => {
    if (seeded.current) return;
    seeded.current = true;
    try {
      ensure?.();
    } catch {}
  }, [ensure]);

  useEffect(() => {
    if (open) {
      seed();
      try {
        refresh?.();
      } catch {}
    }
  }, [open, seed, refresh]);

  const label = safeT("center.title");

  return (
    <button
      type="button"
      className={css.footerAction}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        seed();
        centerOpen.toggle();
      }}
    >
      <IconArchiveOutline20 size={16} />
      <span className={css.footerLabel}>{label}</span>
    </button>
  );
}

/** Native DSH Dropdown Select using Menu primitive. */
function FilterDropdown({ label, value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value) || options[0];

  return (
    <Menu
      open={open}
      onClose={() => setOpen(false)}
      selectedId={value}
      onSelect={(id) => {
        onChange(id);
        setOpen(false);
      }}
      items={options.map((opt) => ({
        id: opt.value,
        label: opt.label,
      }))}
      anchor={
        <Button
          variant="outline"
          size="sm"
          className={css.filterButton}
          onClick={() => setOpen(!open)}
        >
          <span>{current?.label || label}</span>
          <IconChevronDownOutline14 size={11} className={css.filterChevron} />
        </Button>
      }
    />
  );
}

/** Renders snippet with MarkdownText and robust expand/collapse support. */
function BookmarkContent({ snippet, isExpanded, onToggleExpand, t }) {
  const contentRef = useRef(null);
  const formattedText = useMemo(() => prepareMarkdownText(snippet), [snippet]);
  const [canExpand, setCanExpand] = useState(false);

  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const hasOverflow = el.scrollHeight > 135 || (snippet && (snippet.length > 140 || snippet.includes("\n")));
    setCanExpand(!!hasOverflow);
  }, [snippet, formattedText]);

  return (
    <div className={css.snippetWrap}>
      <div
        ref={contentRef}
        className={isExpanded ? css.snippetExpanded : css.snippetClamped}
      >
        <MarkdownText text={formattedText} labels={DEFAULT_MARKDOWN_LABELS} />
      </div>
      {canExpand && (
        <Button
          variant="ghost"
          size="sm"
          className={css.expandBtn}
          icon={isExpanded ? <IconChevronUpOutline14 size={12} /> : <IconChevronDownOutline14 size={12} />}
          onClick={onToggleExpand}
        >
          {isExpanded ? t("center.collapse") : t("center.expand")}
        </Button>
      )}
    </div>
  );
}

function tokenizeMarkdownToHtml(text) {
  if (!text) return "";

  function esc(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  const lines = text.split("\n");
  let inCodeFence = false;

  const htmlLines = lines.map((line) => {
    const trimmed = line.trim();

    if (trimmed.startsWith("```")) {
      inCodeFence = !inCodeFence;
      return `<span class="dshbm-hl-fence">${esc(line)}</span>`;
    }

    if (inCodeFence) {
      return `<span class="dshbm-hl-fence">${esc(line)}</span>`;
    }

    if (trimmed.startsWith("#")) {
      const m = line.match(/^(\s*)(#{1,6})(\s+)(.*)$/);
      if (m) {
        return `${esc(m[1])}<span class="dshbm-hl-hash">${esc(m[2])}</span>${esc(m[3])}<span class="dshbm-hl-htext">${formatInline(m[4])}</span>`;
      }
    }

    if (trimmed.startsWith(">")) {
      const m = line.match(/^(\s*>+)(\s*)(.*)$/);
      if (m) {
        return `<span class="dshbm-hl-quote">${esc(m[1])}</span>${esc(m[2])}<span class="dshbm-hl-qtext">${formatInline(m[3])}</span>`;
      }
    }

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ") || /^\d+\.\s/.test(trimmed)) {
      const m = line.match(/^(\s*)([-*]|\d+\.)(\s+)(.*)$/);
      if (m) {
        return `${esc(m[1])}<span class="dshbm-hl-bullet">${esc(m[2])}</span>${esc(m[3])}${formatInline(m[4])}`;
      }
    }

    if (trimmed === "---" || trimmed === "***") {
      return `<span class="dshbm-hl-hr">${esc(line)}</span>`;
    }

    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      return esc(line).replace(/(\|)/g, `<span class="dshbm-hl-pipe">$1</span>`);
    }

    return formatInline(line);
  });

  function formatInline(str) {
    let s = esc(str);
    s = s.replace(/`([^`]+)`/g, `<span class="dshbm-hl-code">\`$1\`</span>`);
    s = s.replace(/\*\*([^*]+)\*\*/g, `<span class="dshbm-hl-bold">**$1**</span>`);
    s = s.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, `<span class="dshbm-hl-italic">*$1*</span>`);
    return s;
  }

  return htmlLines.join("\n") + (text.endsWith("\n") ? "\n " : "");
}

/** Side-by-side Markdown editor with syntax highlighted source on left and live preview on right */
function SideBySideMarkdownEditor({
  value,
  onChange,
  onSave,
  draftNote,
  onChangeNote,
  draftTags,
  onChangeTags,
  allTags,
  onAddQuickTag,
  t,
}) {
  const textareaRef = useRef(null);
  const backdropRef = useRef(null);
  const previewRef = useRef(null);

  const syncScroll = () => {
    if (textareaRef.current && backdropRef.current) {
      backdropRef.current.scrollTop = textareaRef.current.scrollTop;
      backdropRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const textarea = textareaRef.current;
      if (!textarea) return;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const nextText = value.slice(0, start) + "  " + value.slice(end);
      onChange(nextText);
      setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(start + 2, start + 2);
      }, 0);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === "Enter" || e.key === "s")) {
      e.preventDefault();
      onSave();
      return;
    }
  };

  const highlightedHtml = useMemo(() => tokenizeMarkdownToHtml(value || ""), [value]);
  const linesCount = (value || "").split("\n").length;
  const charsCount = (value || "").length;

  return (
    <div className={css.splitEditorRoot}>
      <div className={css.splitLayout}>
        {/* Left: Source code with syntax highlighting */}
        <div className={css.splitCol}>
          <div className={css.splitHeader}>
            <span>源码 (Markdown)</span>
            <span className={css.splitStats}>{charsCount} 字符 · {linesCount} 行</span>
          </div>
          <div className={css.splitEditorBox}>
            <div
              ref={backdropRef}
              className={css.highlightBackdrop}
              dangerouslySetInnerHTML={{ __html: highlightedHtml || `<span style="color:var(--dsw-alias-label-quaternary)">输入 Markdown 正文内容...</span>` }}
            />
            <textarea
              ref={textareaRef}
              className={css.highlightTextarea}
              value={value}
              placeholder="输入 Markdown 正文内容..."
              onChange={(e) => {
                onChange(e.target.value);
                syncScroll();
              }}
              onScroll={syncScroll}
              onKeyDown={handleKeyDown}
              autoFocus
            />
          </div>
        </div>

        {/* Right: Live Preview */}
        <div className={css.splitCol}>
          <div className={css.splitHeader}>
            <span>实时预览</span>
          </div>
          <div ref={previewRef} className={css.splitPreviewBox}>
            <div className={css.detailFullMarkdown} style={{ padding: 0, border: "none", background: "transparent" }}>
              <MarkdownText text={prepareMarkdownText(value || "(暂无内容)")} labels={DEFAULT_MARKDOWN_LABELS} />
            </div>
          </div>
        </div>
      </div>

      <div className={css.docEditorStatusBar}>
        <span className={css.docEditorKeyHint}>快捷键：<code>⌘/Ctrl + Enter</code> 保存，<code>Tab</code> 缩进</span>
      </div>

      {/* Note & Tags metadata */}
      <div className={css.docEditorMetaSection}>
        <div className={css.editLabel}>编辑备注：</div>
        <textarea
          className={css.editArea}
          rows={2}
          placeholder={t("note.placeholder")}
          value={draftNote}
          onChange={(e) => onChangeNote(e.target.value)}
        />
        <div className={css.editLabel}>编辑标签（逗号分隔）：</div>
        <input
          className={css.editInput}
          placeholder={t("tags.placeholder")}
          value={draftTags}
          onChange={(e) => onChangeTags(e.target.value)}
        />
        {allTags && allTags.length > 0 && (
          <div className={css.quickTags}>
            <span className={css.quickTagHint}>常用标签：</span>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                className={css.quickTagBtn}
                onClick={() => onAddQuickTag(tag)}
              >
                +{tag}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Generate markdown export content. */
function generateMarkdown(items, getSessionInfo) {
  const lines = ["# DSH 收藏导出", "", `> 导出时间: ${new Date().toLocaleString()}`, ""];
  for (const item of items) {
    const info = getSessionInfo?.(item.sessionId);
    const sessionTitle = info?.title || `会话 ${item.sessionId.slice(0, 8)}`;
    const cwd = info?.cwd || "";
    lines.push("---", "");
    lines.push(`### 会话: ${sessionTitle}`, "");
    if (cwd) lines.push(`*工作目录:* \`${cwd}\``, "");
    if (item.tags && item.tags.length > 0) lines.push(`**标签:** ${item.tags.map((tag) => `\`${tag}\``).join(" ")}`, "");
    if (item.note) lines.push(`> **备注:** ${item.note}`, "");
    if (item.snippet) lines.push(prepareMarkdownText(item.snippet), "");
    lines.push(`*收藏时间: ${new Date(item.createdAt).toLocaleString()} · 会话ID: \`${item.sessionId}\`*`, "");
  }
  return lines.join("\n");
}

class BookmarkErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.error("[dsh-bookmarks] Render error:", error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 24, color: "var(--dsw-alias-state-error-primary, #e5484d)", background: "var(--dsw-alias-bg-layer-1)", borderRadius: 12, margin: 24, boxShadow: "0 8px 32px rgba(0,0,0,0.2)" }}>
          <h3 style={{ margin: "0 0 8px" }}>收藏面板加载异常</h3>
          <p style={{ margin: "0 0 16px", fontSize: 13, opacity: 0.85 }}>{String(this.state.error?.message || this.state.error)}</p>
          <Button variant="outline" size="sm" onClick={() => this.setState({ hasError: false, error: null })}>
            重试
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

/** The standalone bookmark center view mounted in the center conversation column. */
function BookmarkCenterView({ t: rawT, view, remove, update, jumpTo, getSessionInfo, useBookmarks, onClose }) {
  const safeT = getSafeT(rawT);
  const t = safeT;
  const useStore = typeof useBookmarks === "function" ? useBookmarks : useBookmarksFallback;
  const currentView = view ?? useStore((val) => val);
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState(null);
  const [workspaceFilter, setWorkspaceFilter] = useState("all");
  const [sessionFilter, setSessionFilter] = useState("all");
  const [timeFilter, setTimeFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("newest");
  const [editingKey, setEditingKey] = useState(null);
  const [detailItem, setDetailItem] = useState(null);
  const [isDetailEditing, setIsDetailEditing] = useState(false);
  const [draftSnippet, setDraftSnippet] = useState("");
  const [draftNote, setDraftNote] = useState("");
  const [draftTags, setDraftTags] = useState("");
  const [pendingKey, setPendingKey] = useState(null);
  const [failure, setFailure] = useState(null);
  const [expandedKeys, setExpandedKeys] = useState(() => new Set());
  const [copiedKey, setCopiedKey] = useState(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [deleteConfirmKey, setDeleteConfirmKey] = useState(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    const onKey = (event) => {
      // 收藏中心未打开时，绝不劫持任何全局按键
      if (!centerOpen.get()) return;

      if (event.key === "Escape") {
        if (detailItem !== null) {
          setDetailItem(null);
          setIsDetailEditing(false);
          return;
        }
        if (editingKey !== null) {
          setEditingKey(null);
          return;
        }
        if (deleteConfirmKey !== null) {
          setDeleteConfirmKey(null);
          return;
        }
        onClose();
        return;
      }

      // 如果焦点在任何输入元素或富文本编辑区（包括 DSH contenteditable 输入框），放行所有按键
      const target = event.target || document.activeElement;
      const inEditable = Boolean(
        target && (
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          target.closest?.('[contenteditable="true"], [data-composer-input], [role="textbox"]')
        )
      );
      if (inEditable) return;

      if (event.key === "/") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detailItem, editingKey, deleteConfirmKey, onClose]);

  const items = useMemo(() => {
    if (currentView?.items instanceof Map) return [...currentView.items.values()];
    if (Array.isArray(currentView?.items)) return currentView.items;
    return [];
  }, [currentView]);

  // Extract unique workspaces
  const workspaces = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      const info = getSessionInfo?.(item.sessionId);
      const cwd = info?.cwd || "";
      if (cwd) {
        const name = cwd.split("/").filter(Boolean).pop() || cwd;
        map.set(cwd, name);
      }
    }
    return [...map.entries()].map(([path, name]) => ({ path, name }));
  }, [items, getSessionInfo]);

  // Extract unique sessions
  const sessions = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      const info = getSessionInfo?.(item.sessionId);
      const title = info?.title || `会话 ${item.sessionId.slice(0, 8)}`;
      map.set(item.sessionId, title);
    }
    return [...map.entries()].map(([id, title]) => ({ id, title }));
  }, [items, getSessionInfo]);

  // Tag counts
  const tagCounts = useMemo(() => {
    const counts = new Map();
    for (const item of items) {
      for (const tag of item.tags || []) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return counts;
  }, [items]);

  const allTags = useMemo(() => [...tagCounts.keys()].sort(), [tagCounts]);

  const uniqueSessionCount = useMemo(() => {
    const set = new Set();
    for (const item of items) set.add(item.sessionId);
    return set.size;
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date().setHours(0, 0, 0, 0);

    const result = items.filter((item) => {
      if (tagFilter !== null && !item.tags?.includes(tagFilter)) return false;

      const info = getSessionInfo?.(item.sessionId);
      const cwd = info?.cwd || "";
      const sessionTitle = info?.title || "";

      if (workspaceFilter !== "all" && cwd !== workspaceFilter) return false;
      if (sessionFilter !== "all" && item.sessionId !== sessionFilter) return false;

      if (timeFilter === "today" && item.createdAt < startOfToday) return false;
      if (timeFilter === "week" && item.createdAt < now - 7 * 86400 * 1000) return false;
      if (timeFilter === "month" && item.createdAt < now - 30 * 86400 * 1000) return false;

      if (q === "") return true;
      const text = `${item.snippet} ${item.note ?? ""} ${item.tags?.join(" ")} ${item.sessionId} ${sessionTitle} ${cwd}`.toLowerCase();
      return text.includes(q);
    });

    return result.sort((a, b) => {
      if (sortOrder === "newest") return b.createdAt - a.createdAt;
      return a.createdAt - b.createdAt;
    });
  }, [items, query, tagFilter, workspaceFilter, sessionFilter, timeFilter, sortOrder, getSessionInfo]);

  const hasActiveFilters = query !== "" || tagFilter !== null || workspaceFilter !== "all" || sessionFilter !== "all" || timeFilter !== "all";

  const clearAllFilters = () => {
    setQuery("");
    setTagFilter(null);
    setWorkspaceFilter("all");
    setSessionFilter("all");
    setTimeFilter("all");
  };

  const toggleExpand = (key) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const copyContent = async (key, text) => {
    try {
      await navigator.clipboard.writeText(prepareMarkdownText(text));
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore
    }
  };

  const copyAllMarkdown = async () => {
    try {
      const text = generateMarkdown(filtered, getSessionInfo);
      await navigator.clipboard.writeText(text);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
    } catch {
      // ignore
    }
  };

  const settle = (key, result) => {
    setPendingKey(null);
    if (result.ok) {
      setFailure(null);
      setEditingKey(null);
      setIsDetailEditing(false);
      setDeleteConfirmKey(null);
      return;
    }
    setFailure(t(describe(result.error?.code ?? "error.generic")));
    if (editingKey !== key) setEditingKey(null);
  };

  const openDetail = (item, startInEdit = false) => {
    setFailure(null);
    setDetailItem(item);
    setDraftSnippet(item.snippet || "");
    setDraftNote(item.note ?? "");
    setDraftTags((item.tags ?? []).join(", "));
    setIsDetailEditing(startInEdit);
  };

  const saveDetailEdit = async (item) => {
    const target = item || detailItem;
    if (!target) return;
    const key = keyOf(target.sessionId, target.messageId);
    setPendingKey(key);
    const note = draftNote.trim();
    const tags = draftTags
      .split(/[,，]/)
      .map((tag) => tag.trim())
      .filter(Boolean);
    const snippet = draftSnippet;

    const result = await update(target.sessionId, target.messageId, note, tags, snippet);
    settle(key, result);
    if (result.ok) {
      setDetailItem((prev) => (prev ? { ...prev, note, tags, snippet } : null));
      setIsDetailEditing(false);
    }
  };

  const startEdit = (item) => {
    openDetail(item, true);
  };

  const saveEdit = (item) => {
    saveDetailEdit(item);
  };

  const deleteItem = (item) => {
    setPendingKey(keyOf(item.sessionId, item.messageId));
    remove(item.sessionId, item.messageId).then((result) => settle(keyOf(item.sessionId, item.messageId), result));
  };

  const exportMarkdown = () => {
    const text = generateMarkdown(filtered, getSessionInfo);
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "dsh-bookmarks.md";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const addQuickTag = (tag) => {
    const existing = draftTags
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (!existing.includes(tag)) {
      setDraftTags([...existing, tag].join(", "));
    }
  };

  const workspaceOptions = useMemo(() => [
    { value: "all", label: t("center.filterWorkspaceAll") },
    ...workspaces.map((w) => ({ value: w.path, label: w.name })),
  ], [workspaces, t]);

  const sessionOptions = useMemo(() => [
    { value: "all", label: t("center.filterSessionAll") },
    ...sessions.map((s) => ({ value: s.id, label: s.title })),
  ], [sessions, t]);

  const timeOptions = useMemo(() => [
    { value: "all", label: t("center.filterTimeAll") },
    { value: "today", label: t("center.filterTimeToday") },
    { value: "week", label: t("center.filterTimeWeek") },
    { value: "month", label: t("center.filterTimeMonth") },
  ], [t]);

  const sortOptions = useMemo(() => [
    { value: "newest", label: t("center.sortNewest") },
    { value: "oldest", label: t("center.sortOldest") },
  ], [t]);

  const detailKey = detailItem ? keyOf(detailItem.sessionId, detailItem.messageId) : null;
  const detailInfo = detailItem ? getSessionInfo?.(detailItem.sessionId) : null;
  const detailSessionTitle = detailInfo?.title || `会话 ${detailItem?.sessionId.slice(0, 8)}`;
  const detailCwd = detailInfo?.cwd || "";
  const detailWorkspaceName = detailCwd ? detailCwd.split("/").filter(Boolean).pop() || detailCwd : "";
  const isDetailCopied = detailKey ? copiedKey === detailKey : false;

  return (
    <>
      <div className={css.head}>
        <div className={css.headLeft}>
          <div className={css.headTitleGroup}>
            <span className={css.headIcon}>
              <IconArchiveOutline20 size={18} />
            </span>
            <span className={css.title}>收藏中心</span>
            <span className={css.countBadge}>{items.length}</span>
            <span className={css.summary}>
              共 {items.length} 条 · 跨 {uniqueSessionCount} 个会话
            </span>
          </div>
        </div>
        <div className={css.headRight}>
          <Button
            variant="outline"
            size="sm"
            icon={copiedAll ? <IconCheckOutline14 size={13} /> : <IconCopyOutline16 size={13} />}
            disabled={filtered.length === 0}
            onClick={copyAllMarkdown}
          >
            {copiedAll ? t("center.copied") : t("center.copyAll")}
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<IconDownloadOutline16 size={13} />}
            disabled={filtered.length === 0}
            onClick={exportMarkdown}
          >
            {t("center.export")}
          </Button>
          <Tooltip label={t("note.cancel")}>
            <Button
              variant="ghost"
              size="sm"
              icon={<IconCloseOutline16 size={14} />}
              onClick={onClose}
            />
          </Tooltip>
        </div>
      </div>

      <div className={css.body}>
        <div className={css.inner}>
          <div className={css.toolbar}>
            <div className={css.toolbarRow}>
              <div className={css.searchWrap}>
                <span className={css.searchIcon}>
                  <IconSearchOutline16 size={14} />
                </span>
                <input
                  ref={searchInputRef}
                  className={css.searchInput}
                  type="text"
                  value={query}
                  placeholder={t("center.search")}
                  onChange={(event) => setQuery(event.target.value)}
                />
                {query.length === 0 && (
                  <span className={css.searchKeyHint}>/</span>
                )}
                {query.length > 0 && (
                  <button
                    type="button"
                    className={css.searchClear}
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                  >
                    <IconCloseOutline16 size={13} />
                  </button>
                )}
              </div>
            </div>

            <div className={css.filterRow}>
              {workspaces.length > 0 && (
                <FilterDropdown
                  label={t("center.filterWorkspaceAll")}
                  value={workspaceFilter}
                  options={workspaceOptions}
                  onChange={setWorkspaceFilter}
                />
              )}

              {sessions.length > 0 && (
                <FilterDropdown
                  label={t("center.filterSessionAll")}
                  value={sessionFilter}
                  options={sessionOptions}
                  onChange={setSessionFilter}
                />
              )}

              <FilterDropdown
                label={t("center.filterTimeAll")}
                value={timeFilter}
                options={timeOptions}
                onChange={setTimeFilter}
              />

              <FilterDropdown
                label={t("center.sortNewest")}
                value={sortOrder}
                options={sortOptions}
                onChange={setSortOrder}
              />

              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearAllFilters}
                >
                  {t("center.clearFilters")}
                </Button>
              )}
            </div>

            {allTags.length > 0 && (
              <div className={css.tags}>
                <Pill
                  active={tagFilter === null}
                  onClick={() => setTagFilter(null)}
                >
                  {t("center.all")} ({items.length})
                </Pill>
                {allTags.map((tag) => (
                  <Pill
                    key={tag}
                    active={tagFilter === tag}
                    onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
                  >
                    {tag} ({tagCounts.get(tag) || 0})
                  </Pill>
                ))}
              </div>
            )}
          </div>

          <div className={css.list}>
            {currentView?.status === "loading" && items.length === 0 && (
              <div className={css.empty}>…</div>
            )}
            {currentView?.status !== "loading" && items.length === 0 && (
              <div className={css.empty}>
                <span className={css.emptyIcon}>
                  <IconArchiveOutline20 size={40} />
                </span>
                <span>{t("center.empty")}</span>
              </div>
            )}
            {items.length > 0 && filtered.length === 0 && (
              <div className={css.empty}>
                <span>{t("center.noResults")}</span>
                {hasActiveFilters && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={clearAllFilters}
                  >
                    {t("center.clearFilters")}
                  </Button>
                )}
              </div>
            )}
            {filtered.map((item) => {
              const key = keyOf(item.sessionId, item.messageId);
              const isEditing = editingKey === key;
              const isPending = pendingKey === key;
              const isExpanded = expandedKeys.has(key);
              const isCopied = copiedKey === key;
              const isConfirmingDelete = deleteConfirmKey === key;
              const info = getSessionInfo?.(item.sessionId);
              const sessionTitle = info?.title || `会话 ${item.sessionId.slice(0, 8)}`;
              const cwd = info?.cwd || "";
              const workspaceName = cwd ? cwd.split("/").filter(Boolean).pop() || cwd : "";

              return (
                <div className={css.card} key={key}>
                  <div className={css.cardHead}>
                    <Tooltip label={t("action.jump")}>
                      <span
                        className={css.cardSession}
                        onClick={() => jumpTo(item.sessionId)}
                      >
                        <IconFolderOpenOutline16 size={14} className={css.sessionIcon} />
                        <span className={css.sessionTitleText}>{sessionTitle}</span>
                        {workspaceName && (
                          <span className={css.workspaceBadge} title={cwd}>
                            {workspaceName}
                          </span>
                        )}
                        <IconRightUpOutline14 size={14} className={css.jumpSmallIcon} />
                      </span>
                    </Tooltip>
                    <span className={css.time}>
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>

                  {item.snippet && (
                    <BookmarkContent
                      snippet={item.snippet}
                      isExpanded={isExpanded}
                      onToggleExpand={() => toggleExpand(key)}
                      t={t}
                    />
                  )}

                  {item.note && !isEditing && (
                    <div className={css.note}>
                      <div className={css.noteTitle}>备注</div>
                      <div>{item.note}</div>
                    </div>
                  )}

                  {isEditing && (
                    <div className={css.cardEdit}>
                      <div className={css.editLabel}>编辑备注：</div>
                      <textarea
                        className={css.editArea}
                        aria-label={t("note.aria")}
                        placeholder={t("note.placeholder")}
                        value={draftNote}
                        rows={3}
                        onChange={(event) => setDraftNote(event.target.value)}
                      />
                      <div className={css.editLabel}>编辑标签（逗号分隔）：</div>
                      <input
                        className={css.editInput}
                        aria-label={t("tags.aria")}
                        placeholder={t("tags.placeholder")}
                        value={draftTags}
                        onChange={(event) => setDraftTags(event.target.value)}
                      />
                      {allTags.length > 0 && (
                        <div className={css.quickTags}>
                          <span className={css.quickTagHint}>常用标签：</span>
                          {allTags.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              className={css.quickTagBtn}
                              onClick={() => addQuickTag(tag)}
                            >
                              +{tag}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className={css.editActions}>
                        <Button
                          variant="primary"
                          size="sm"
                          icon={<IconCheckOutline16 />}
                          disabled={isPending}
                          onClick={() => saveEdit(item)}
                        >
                          {t("note.save")}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingKey(null)}
                        >
                          {t("note.cancel")}
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className={css.meta}>
                    <div className={css.metaLeft}>
                      {item.tags?.length > 0 && (
                        <div className={css.rowTags}>
                          {item.tags.map((tag) => (
                            <span className={css.rowTag} key={tag}>
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {!isEditing && (
                      <div className={css.metaRight}>
                        <Tooltip label={isCopied ? t("center.copied") : t("center.copy")}>
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={isCopied ? <IconCheckOutline14 size={13} /> : <IconCopyOutline16 size={13} />}
                            onClick={() => copyContent(key, item.snippet)}
                          >
                            {isCopied ? t("center.copied") : t("center.copy")}
                          </Button>
                        </Tooltip>

                        <Tooltip label={t("action.viewDetail")}>
                          <Button
                            variant="outline"
                            size="sm"
                            icon={<IconEditOutline16 size={13} />}
                            onClick={() => openDetail(item, false)}
                          >
                            {t("action.viewDetail")}
                          </Button>
                        </Tooltip>

                        {isConfirmingDelete ? (
                          <div className={css.deleteConfirm}>
                            <span className={css.deleteConfirmText}>{t("center.confirmDelete")}</span>
                            <Button
                              variant="primary"
                              size="sm"
                              className={css.deleteConfirmBtn}
                              disabled={isPending}
                              onClick={() => deleteItem(item)}
                            >
                              {t("center.confirm")}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setDeleteConfirmKey(null)}
                            >
                              {t("note.cancel")}
                            </Button>
                          </div>
                        ) : (
                          <Tooltip label={t("action.delete")}>
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<IconTrashOutline16 size={13} />}
                              className={css.dangerHover}
                              disabled={isPending}
                              onClick={() => setDeleteConfirmKey(key)}
                            >
                              {t("action.delete")}
                            </Button>
                          </Tooltip>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {failure !== null && (
            <div className={css.failure} role="status">
              {failure}
            </div>
          )}
        </div>
      </div>

      {/* Detail Modal */}
      {detailItem !== null && (
        <Modal
          open={true}
          onClose={() => {
            setDetailItem(null);
            setIsDetailEditing(false);
          }}
          title={isDetailEditing ? "编辑收藏 (左右对照)" : t("detail.title")}
          closeLabel={t("note.cancel")}
          className={clsx(css.detailModal, isDetailEditing && css.detailModalWide)}
          footer={
            <div className={css.detailModalFooter}>
              <div className={css.detailModalFooterLeft}>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<IconRightUpOutline14 size={14} />}
                  onClick={() => {
                    jumpTo(detailItem.sessionId);
                  }}
                >
                  {t("action.jump")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={isDetailCopied ? <IconCheckOutline14 size={13} /> : <IconCopyOutline16 size={13} />}
                  onClick={() => copyContent(detailKey, isDetailEditing ? draftSnippet : detailItem.snippet)}
                >
                  {isDetailCopied ? t("center.copied") : t("center.copy")}
                </Button>
              </div>
              <div className={css.detailModalFooterRight}>
                {isDetailEditing ? (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<IconCheckOutline16 />}
                      disabled={pendingKey === detailKey}
                      onClick={() => saveDetailEdit(detailItem)}
                    >
                      {t("note.save")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setIsDetailEditing(false)}
                    >
                      {t("note.cancel")}
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<IconEditOutline16 size={13} />}
                    onClick={() => {
                      setDraftSnippet(detailItem.snippet || "");
                      setDraftNote(detailItem.note ?? "");
                      setDraftTags((detailItem.tags ?? []).join(", "));
                      setIsDetailEditing(true);
                    }}
                  >
                    编辑收藏
                  </Button>
                )}
              </div>
            </div>
          }
        >
          <div className={css.detailModalBody}>
            <div className={css.detailMetaRow}>
              <span className={css.detailSessionInfo}>
                <IconFolderOpenOutline16 size={14} className={css.sessionIcon} />
                <span>{detailSessionTitle}</span>
                {detailWorkspaceName && (
                  <span className={css.workspaceBadge} title={detailCwd}>
                    {detailWorkspaceName}
                  </span>
                )}
              </span>
              <span className={css.time}>
                {new Date(detailItem.createdAt).toLocaleString()}
              </span>
            </div>

            {isDetailEditing ? (
              <div className={css.detailSection}>
                <SideBySideMarkdownEditor
                  value={draftSnippet}
                  onChange={setDraftSnippet}
                  onSave={() => saveDetailEdit(detailItem)}
                  draftNote={draftNote}
                  onChangeNote={setDraftNote}
                  draftTags={draftTags}
                  onChangeTags={setDraftTags}
                  allTags={allTags}
                  onAddQuickTag={addQuickTag}
                  t={t}
                />
              </div>
            ) : (
              <>
                <div className={css.detailFullMarkdown}>
                  <MarkdownText text={prepareMarkdownText(detailItem.snippet)} labels={DEFAULT_MARKDOWN_LABELS} />
                </div>

                {(detailItem.note || (detailItem.tags && detailItem.tags.length > 0)) && (
                  <div className={css.detailSection}>
                    {detailItem.note && (
                      <div className={css.note}>
                        <div className={css.noteTitle}>备注</div>
                        <div>{detailItem.note}</div>
                      </div>
                    )}
                    {detailItem.tags?.length > 0 && (
                      <div className={css.rowTags}>
                        {detailItem.tags.map((tag) => (
                          <span className={css.rowTag} key={tag}>
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

// ── Center View Mounting & Sidebar Integration ───────────────────────────────

const CONVERSATION_COLUMN_SELECTOR =
  '[data-pane="conversation"], [class*="centerCol"], .dshDesktopConversationSurface, [class*="ConversationSurface"]';
const ACTIVE_ATTR = "data-dsh-bookmarks-active";
const OTHER_ACTIVE_ATTRS = [
  "data-dsh-atb-active",
  "data-dsh-talkmap-active",
  "data-dsh-taskboard-active",
  "data-dsh-ssh-active",
  "data-dsh-synapse-active",
];
const ACTIVATE_EVENT = "dsh-panel-activate";
const PANEL_NAME = "dsh-bookmarks";

function conversationColumn() {
  return document.querySelector(CONVERSATION_COLUMN_SELECTOR) || undefined;
}

function mountBookmarkCenterView(helpers) {
  let root = undefined;
  let container = undefined;

  const ensureMounted = () => {
    const column = conversationColumn();
    if (!column) return;

    // 清理页面上任何旧的或重复的容器，保持严格单例
    const existingList = Array.from(document.querySelectorAll("[data-dsh-bookmarks-view]"));
    if (container !== undefined && document.body.contains(container)) {
      for (const el of existingList) {
        if (el !== container) el.remove();
      }
      return;
    }

    if (existingList.length > 0) {
      container = existingList[0];
      for (let i = 1; i < existingList.length; i++) {
        existingList[i].remove();
      }
      if (container.parentElement !== column) {
        column.appendChild(container);
      }
    } else {
      container = document.createElement("div");
      container.dataset.dshBookmarksView = "";
      container.className = "dshbm_view";
      column.appendChild(container);
    }

    if (root) {
      root.unmount();
    }
    root = createRoot(container);
    root.render(
      <BookmarkErrorBoundary>
        <BookmarkCenterView {...helpers} onClose={() => centerOpen.set(false)} />
      </BookmarkErrorBoundary>
    );
  };

  const waitObserver = new MutationObserver(() => {
    if (container === undefined || !document.body.contains(container)) {
      ensureMounted();
    }
  });
  waitObserver.observe(document.body, { childList: true, subtree: true });

  const retryTimer = setInterval(() => {
    if (container === undefined || !document.body.contains(container)) {
      ensureMounted();
    }
  }, 2000);

  const applyActive = () => {
    const isOpen = centerOpen.get();
    if (isOpen) {
      for (const attr of OTHER_ACTIVE_ATTRS) {
        document.documentElement.removeAttribute(attr);
      }
      document.documentElement.setAttribute(ACTIVE_ATTR, "");
      document.dispatchEvent(new CustomEvent(ACTIVATE_EVENT, { detail: PANEL_NAME }));
      helpers.ensure?.();
      helpers.refresh?.();
    } else {
      document.documentElement.removeAttribute(ACTIVE_ATTR);
    }
  };

  const onOtherActivate = (event) => {
    const detail = event.detail;
    if (detail !== PANEL_NAME && centerOpen.get()) {
      centerOpen.set(false);
    }
  };

  const SIDEBAR_ROW_SELECTOR =
    '[class*="sessionRow"], [class*="projectRow"], [class*="searchResultRow"], [class*="searchResultWorkspace"], [class*="newSession"]';
  const onClickSidebarRow = (event) => {
    if (!centerOpen.get()) return;
    const target = event.target;
    if (!target) return;
    if (
      target.closest("[data-dsh-bookmarks-entry]") ||
      target.closest("." + css.footerAction) ||
      target.closest("[data-dsh-atb-entry]") ||
      target.closest("[data-dsh-talkmap-entry]")
    ) {
      return;
    }
    if (target.closest(SIDEBAR_ROW_SELECTOR)) {
      centerOpen.set(false);
    }
  };

  document.addEventListener("click", onClickSidebarRow, true);
  document.addEventListener(ACTIVATE_EVENT, onOtherActivate);
  const unsubscribe = centerOpen.subscribe(applyActive);
  applyActive();
  ensureMounted();

  return () => {
    clearInterval(retryTimer);
    document.removeEventListener("click", onClickSidebarRow, true);
    document.removeEventListener(ACTIVATE_EVENT, onOtherActivate);
    waitObserver.disconnect();
    unsubscribe();
    root?.unmount();
    container?.remove();
  };
}

function mountSidebarEntry() {
  const ICON =
    '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M15.8659 2.05975C17.2603 2.05995 18.3913 3.19096 18.3914 4.58527V5.4874C18.3914 6.02747 18.2192 6.52672 17.9303 6.93735C17.9336 6.96524 17.9388 6.99318 17.9388 7.02195V12.8884C17.9388 13.6345 17.9395 14.2379 17.8996 14.7254C17.8642 15.1593 17.7936 15.5499 17.6373 15.9141L17.5654 16.0685C17.278 16.6328 16.8405 17.1046 16.3038 17.434L16.0679 17.5661C15.66 17.7739 15.2196 17.8598 14.7237 17.9003C14.2362 17.9401 13.6327 17.9405 12.8867 17.9405H7.11122C6.36511 17.9405 5.76171 17.9401 5.27418 17.9003C4.84051 17.8649 4.44949 17.7952 4.08545 17.6391L3.93104 17.5661C3.36673 17.2785 2.89392 16.8414 2.56465 16.3044L2.43245 16.0685C2.22473 15.6608 2.13878 15.2211 2.09825 14.7254C2.05841 14.2379 2.05912 13.6345 2.05912 12.8884V7.02195C2.05912 6.99284 2.06422 6.96449 2.06758 6.93629C1.77931 6.52592 1.60858 6.02687 1.60858 5.4874V4.58527C1.60876 3.19084 2.73962 2.05975 4.1341 2.05975H15.8659ZM16.4984 7.92936C16.296 7.98169 16.0847 8.01288 15.8659 8.01291H4.1341C3.91478 8.01291 3.70246 7.98194 3.49955 7.92936V12.8884C3.49955 13.6582 3.50053 14.1927 3.53445 14.608C3.56769 15.0146 3.62923 15.244 3.71635 15.415L3.7925 15.5514C3.98339 15.8627 4.25749 16.1165 4.58464 16.2833L4.72529 16.3435C4.88095 16.3993 5.08638 16.4402 5.39158 16.4651C5.80685 16.4991 6.34138 16.5001 7.11122 16.5001H12.8867C13.6564 16.5001 14.1911 16.499 14.6063 16.4651C15.0128 16.432 15.2423 16.3703 15.4133 16.2833L15.5508 16.2061C15.8618 16.0152 16.116 15.7419 16.2827 15.415L16.3429 15.2732C16.3985 15.1177 16.4396 14.9128 16.4645 14.608C16.4985 14.1927 16.4984 13.6583 16.4984 12.8884V7.92936ZM4.1341 3.50019C3.53511 3.50019 3.0492 3.98631 3.04902 4.58527V5.4874C3.04902 6.08649 3.535 6.57248 4.1341 6.57248H15.8659C16.4648 6.57228 16.951 6.08638 16.951 5.4874V4.58527C16.9509 3.98644 16.4647 3.50038 15.8659 3.50019H4.1341Z\" fill=\"currentColor\"/><path d=\"M12.7962 12.5661V11.0832H7.20548V12.5661L12.7962 12.5661Z\" fill=\"currentColor\"/></svg>';

  const sidebarRoot = () => {
    const anchor = document.querySelector("[data-dsh-atb-entry], [data-dsh-talkmap-entry]");
    if (anchor?.parentElement) return anchor.parentElement;
    const column = document.querySelector('[data-pane="sidebar"], [class*="sidebarCol"], aside');
    if (!column) return undefined;
    const logoOwner = column.querySelector('[class*="logoRow"]')?.parentElement;
    return logoOwner || column.firstElementChild || column;
  };

  let entry = null;

  const update = () => {
    if (!entry) return;
    const active = centerOpen.get();
    const nextActive = active ? "true" : "false";
    if (entry.dataset.active !== nextActive) {
      entry.dataset.active = nextActive;
    }
    const badge = entry.querySelector(".dsh-bookmarks-entry-badge");
    if (badge && activeStore) {
      try {
        const count = activeStore.getSnapshot().items.size;
        const nextText = count > 0 ? String(count) : "";
        if (badge.textContent !== nextText) {
          badge.textContent = nextText;
        }
        const nextDisplay = count > 0 ? "" : "none";
        if (badge.style.display !== nextDisplay) {
          badge.style.display = nextDisplay;
        }
      } catch {}
    }
  };

  const ensure = () => {
    // 严格单例：清理页面上任何重复的 entry
    const allEntries = Array.from(document.querySelectorAll("[data-dsh-bookmarks-entry]"));
    if (entry && document.body.contains(entry)) {
      for (const el of allEntries) {
        if (el !== entry) el.remove();
      }
      return;
    }
    if (allEntries.length > 0) {
      entry = allEntries[0];
      for (let i = 1; i < allEntries.length; i++) {
        allEntries[i].remove();
      }
      return;
    }

    const root = sidebarRoot();
    if (!root) return;
    if (!entry) {
      entry = document.createElement("button");
      entry.type = "button";
      entry.dataset.dshBookmarksEntry = "";
      entry.className = "dsh-bookmarks-entry";
      entry.setAttribute("aria-label", "书签中心");
      entry.innerHTML = `<span class="dsh-bookmarks-entry-icon">${ICON}</span><span class="dsh-bookmarks-entry-label">书签中心</span><span class="dsh-bookmarks-entry-badge" style="display:none"></span>`;
      entry.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        centerOpen.toggle();
      });
    }

    const atb = root.querySelector("[data-dsh-atb-entry]");
    if (atb) {
      atb.after(entry);
    } else {
      const talkmap = root.querySelector("[data-dsh-talkmap-entry]");
      if (talkmap) {
        talkmap.after(entry);
      } else {
        const newBtn = root.querySelector('button[class*="newSession"]');
        if (newBtn) {
          newBtn.after(entry);
        } else {
          root.appendChild(entry);
        }
      }
    }
    update();
  };

  const observer = new MutationObserver(() => {
    if (!entry || !document.body.contains(entry)) {
      ensure();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  const unsubOpen = centerOpen.subscribe(update);
  if (activeStore) {
    activeStore.subscribe(update);
  }
  ensure();

  return () => {
    observer.disconnect();
    unsubOpen();
    entry?.remove();
  };
}

// ── plugin body ──────────────────────────────────────────────────────────────

/** Dictionary namespace owned by this plugin. */
const NS = "bookmarks";
/** Required services: slots, the Remote root (for $mount), copy, sessions. */
const inject = ["slots", "remote", "locale", "sessions"];

/**
 * Client plugin body: mount the `bookmarks` Remote contribution, then
 * contribute the per-message action, the sidebar center toggle, and the
 * standalone center overlay.
 * @param ctx - client root context.
 */
function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), "bookmarks: dictionaries");
  const store = new BookmarkStore(() => ctx.get("remote.bookmarks"));
  activeStore = store;
  const useBookmarks = (selector = (v) => v) => {
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
    return selector(snapshot);
  };

  ctx.effect(async () => {
    try {
      await ctx.remote.$mount(TYPERT_REMOTE);
      if (store.getSnapshot().status !== "cold") store.resync();
    } catch (err) {
      console.error("bookmarks: failed to mount remote", err);
    }
  }, "bookmarks: remote-mount");
  ctx.on("connection/reset", () => {
    if (store.getSnapshot().status !== "cold") store.resync();
  });
  ctx.effect(
    () => () => {
      store.dispose();
      if (activeStore === store) activeStore = null;
    },
    "bookmarks: store dispose",
  );

  ctx.effect(() => {
    const onKey = (event) => {
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyB") {
        const target = event.target;
        if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
          return;
        }
        event.preventDefault();
        centerOpen.toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, "bookmarks: alt-b toggle");

  ctx.slots.inject("conversation.chat.assistant-actions", () => {
    const dispose = ctx.slots.register(
      {
        name: "conversation.chat.assistant-actions",
        id: "bookmark",
        order: 20,
        locale: NS,
        inject: (sessionId) => ({
          sessionId,
          useBookmarks,
          hooks: { bookmarks: store },
          ensure: () => store.ensure(),
          bookmark: (messageId, clientSnippet) => store.bookmark(sessionId, messageId, clientSnippet),
          update: (messageId, note, tags) => store.update(sessionId, messageId, note, tags),
          remove: (messageId) => store.remove(sessionId, messageId),
        }),
      },
      BookmarkAction,
    );
    return () => {
      dispose();
    };
  });

  const sessionHelpers = {
    refresh: () => store.refresh(),
    update: (sessionId, messageId, note, tags, snippet) => store.update(sessionId, messageId, note, tags, snippet),
    remove: (sessionId, messageId) => store.remove(sessionId, messageId),
    jumpTo: (sessionId) => {
      centerOpen.set(false);
      ctx.sessions?.open?.(sessionId);
    },
    getSessionInfo: (sessionId) => {
      try {
        const snapshot = ctx.sessions?.list?.getSnapshot?.()?.byId?.[sessionId];
        return {
          title: snapshot?.title || `会话 ${sessionId.slice(0, 8)}`,
          cwd: snapshot?.cwd || "",
        };
      } catch {
        return {
          title: `会话 ${sessionId.slice(0, 8)}`,
          cwd: "",
        };
      }
    },
  };

  // Mount sidebar entry and center column view directly into the host layout
  mountSidebarEntry();
  mountBookmarkCenterView({
    useBookmarks,
    hooks: { bookmarks: store },
    ensure: () => store.ensure(),
    ...sessionHelpers,
  });
}

export { apply, inject };
