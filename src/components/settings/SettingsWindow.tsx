import { useEffect, useMemo, useRef, type ComponentType, type RefObject } from "react";
import { focusSettingsSearch, type SettingsPage as BurrowSettingsPage, SettingsWindow as BurrowSettingsWindow, type SettingsWindowProps, unlisten, useRecordedView, useSettingsRoute } from "@burrow/ui";
import { api } from "../../api";
import { useSettingsPages, type SettingsPage } from "../../registry/settingsPages";
import { useStageMeta } from "../../stage/meta";
import { useStore } from "../../state/store";

/** A page's body with its props from the store: the settings, `set` and `commit`. Marked for Stage as
 *  `settings:<page>`. */
function pageComponent({ id, label, Body }: SettingsPage): ComponentType {
  return function PageBody() {
    useRecordedView(`settings/${id}`);
    const settings = useStore((s) => s.settings);
    const save = useStore((s) => s.saveSettings);
    const commit = useStore((s) => s.commitSettings);
    if (!settings) return null;
    return (
      <div className="settings-page" data-stage={`settings:${id}`} data-stage-label={`Settings: ${label}`} data-stage-role="region">
        <Body s={settings} set={(patch) => void save(patch, { quiet: true })} commit={commit} />
      </div>
    );
  };
}

/** One Burrow page per registered page, kept while the registration stays, so its body never remounts. */
const converted = new WeakMap<SettingsPage, BurrowSettingsPage>();

function burrowPage(page: SettingsPage): BurrowSettingsPage {
  let found = converted.get(page);
  if (!found) {
    const Icon = page.icon;
    found = {
      id: page.id,
      title: page.label,
      icon: <Icon size="1.077rem" />,
      group: page.group,
      intro: page.intro,
      keywords: page.keywords,
      rows: page.rows,
      component: pageComponent(page),
    };
    converted.set(page, found);
  }
  return found;
}

/** ⌘F, the app menu's Search key, reaches this window as `settings_find` while it is in front. */
function useFindKey() {
  useEffect(() => {
    const subscription = api.onSettingsFind(() => void focusSettingsSearch());
    return () => unlisten(subscription);
  }, []);
}

/** Marks Burrow's page list for Stage: the list as `settings`, each page's button as `settings-nav:<page>`. The
 *  search swaps the buttons, so new ones are marked as they mount. */
function useStageNav(root: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const mark = () => {
      element.querySelector(".settings-nav")?.setAttribute("data-stage-list", "settings");
      for (const item of element.querySelectorAll<HTMLElement>(".settings-nav__item[data-page]")) {
        const page = item.dataset.page ?? "";
        item.dataset.stage = `settings-nav:${page}`;
        item.dataset.stageLabel = `Settings: ${item.textContent ?? page}`;
        item.dataset.stageRole = "item";
      }
    };
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(element, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [root]);
}

function StagedSettingsWindow(props: SettingsWindowProps) {
  const root = useRef<HTMLDivElement>(null);
  useStageNav(root);
  return (
    <div ref={root} className="settings-host">
      <BurrowSettingsWindow {...props} />
    </div>
  );
}

/** Daybook's Settings: the registered pages in Burrow's window, routed by `?page=` and Rust's `open_settings`. */
export function SettingsWindow() {
  const registered = useSettingsPages();
  const pages = useMemo(() => registered.map(burrowPage), [registered]);
  const settings = useStore((s) => s.settings);
  // Each page body records its own view.
  const { page, onPageChange, reveal } = useSettingsRoute(pages, { listen: api.onOpenSettings, record: false });
  useStageMeta({ section: page });
  useFindKey();
  if (!settings || !page) return null;
  return <StagedSettingsWindow pages={pages} page={page} onPageChange={onPageChange} reveal={reveal} />;
}
