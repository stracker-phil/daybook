import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { api, type Settings } from "../../api";
import { findRow, resolveSettingsPage, searchSettings, settingsGroups, useSettingsPagesVersion, type SettingsMatch, type SettingsPage } from "../../registry/settingsPages";
import { useStageMeta } from "../../stage/meta";
import { useStore } from "../../state/store";
import { ScrollTarget, type RevealTarget } from "./scrollTarget";

/** What Settings is asked to show: a page or row id. A new object per request, so asking again reveals again. */
export interface SettingsRequest {
  id?: string;
}

const targetOf = (match: SettingsMatch) => match.row?.id ?? match.page.id;

function NavButton({ page, row, current, onOpen }: SettingsMatch & { current: string; onOpen: (id: string) => void }) {
  const { id, label, icon: Icon } = page;
  const stage = row ? {} : { "data-stage": `settings-nav:${id}`, "data-stage-label": `Settings: ${label}`, "data-stage-role": "item" };
  return (
    <button
      type="button"
      aria-label={row ? `${row.title}, ${label}` : undefined}
      aria-current={!row && current === id ? "page" : undefined}
      {...stage}
      onClick={() => onOpen(row?.id ?? id)}
    >
      <Icon size="1.077rem" aria-hidden="true" />
      <span className="settings-nav-text">
        <span className="settings-nav-title">{label}</span>
        {row && <span className="settings-nav-setting">{row.title}</span>}
      </span>
    </button>
  );
}

/** ⌘F, the app menu's Search key, reaches this window as `settings_find` while it is in front. */
function useFindKey(field: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const focus = () => {
      field.current?.focus();
      field.current?.select();
    };
    const unlisten = api.onSettingsFind(focus);
    return () => void unlisten.then((fn) => fn());
  }, [field]);
}

/** The page list under its group headings; a search replaces it with every matching page and row, best first. */
function SettingsNav({ current, onOpen }: { current: string; onOpen: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const field = useRef<HTMLInputElement>(null);
  useFindKey(field);
  const searching = query.trim() !== "";
  const results = searching ? searchSettings(query) : [];
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing && results[0]) onOpen(targetOf(results[0]));
    // A first Escape clears the search; with nothing to clear it closes Settings.
    if (e.key === "Escape" && query) {
      e.stopPropagation();
      setQuery("");
    }
  };
  return (
    <nav className="settings-nav" aria-label="Settings pages" data-stage-list="settings">
      <div className="settings-titlebar" data-tauri-drag-region />
      <input
        ref={field}
        className="input settings-nav-search"
        type="search"
        aria-label="Search Settings"
        placeholder="Search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onSearchKey}
      />
      <div className="settings-nav-list scroller">
        {searching && results.length === 0 && <p className="settings-nav-empty">No Results</p>}
        {results.length > 0 && (
          <div className="settings-nav-group" role="group" aria-label="Results">
            {results.map((match) => (
              <NavButton key={targetOf(match)} {...match} current={current} onOpen={onOpen} />
            ))}
          </div>
        )}
        {!searching &&
          settingsGroups().map(({ group, pages }) => (
            <div key={group} className="settings-nav-group" role="group" aria-label={group}>
              <div className="settings-nav-heading" aria-hidden="true">
                {group}
              </div>
              {pages.map((page) => (
                <NavButton key={page.id} page={page} current={current} onOpen={onOpen} />
              ))}
            </div>
          ))}
      </div>
    </nav>
  );
}

/** The row to reveal: kept while the request and the page stay the same, so a re-render doesn't reveal it again. */
function useRevealTarget(request: SettingsRequest, page: SettingsPage | undefined): RevealTarget | undefined {
  return useMemo(() => {
    const row = page && findRow(page, request.id);
    return row ? { id: row.id, under: row.under } : undefined;
  }, [request, page]);
}

/** System Settings layout: the page list grouped on the left, the page on the right; every change applies at once.
 *  `request.id` may name a row or group: its page opens scrolled to it, washed in the accent once. */
export function SettingsWindow({ request, onOpen }: { request: SettingsRequest; onOpen: (id: string) => void }) {
  useSettingsPagesVersion();
  const settings = useStore((s) => s.settings);
  const save = useStore((s) => s.saveSettings);
  const page = resolveSettingsPage(request.id);
  const target = useRevealTarget(request, page);
  useStageMeta({ section: page?.id });
  if (!settings || !page) return null;

  const set = (patch: Partial<Settings>) => {
    // The latest save, not this render's: two patches can land before the next render.
    const current = useStore.getState().settings;
    if (current) void save({ ...current, ...patch }, { quiet: true });
  };
  const { Body } = page;

  return (
    <div className="settings-window">
      <SettingsNav current={page.id} onOpen={onOpen} />
      <div className="settings-pane">
        <header data-tauri-drag-region>
          <h2 data-tauri-drag-region>{page.label}</h2>
        </header>
        <div className="settings-body scroller" key={page.id} data-stage={`settings:${page.id}`} data-stage-label={`Settings: ${page.label}`} data-stage-role="region">
          {page.intro && <p className="settings-intro">{page.intro}</p>}
          <ScrollTarget.Provider value={target}>
            <Body s={settings} set={set} />
          </ScrollTarget.Provider>
        </div>
      </div>
    </div>
  );
}
