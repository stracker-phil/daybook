import { useEffect, useMemo, useRef, type ComponentType, type RefObject } from "react";
import {
  focusSettingsSearch,
  resolveSettingsTarget,
  SettingsWindow as BurrowSettingsWindow,
  type SettingsPage as BurrowSettingsPage,
  type SettingsReveal,
  type SettingsWindowProps,
  useRecordedView,
} from "@burrow/ui";
import { api } from "../../api";
import { useSettingsPages, type SettingsPage } from "../../registry/settingsPages";
import { useStageMeta } from "../../stage/meta";
import { useStore } from "../../state/store";

/** What Settings is asked to show: a page or row id. A new object per request, so asking again reveals again. */
export interface SettingsRequest {
  id?: string;
}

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
    const unlisten = api.onSettingsFind(() => void focusSettingsSearch());
    return () => void unlisten.then((fn) => fn());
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

/** Daybook's Settings: the registered pages in Burrow's window, opened at `request.id`'s page or row. */
export function SettingsWindow({ request, onOpen }: { request: SettingsRequest; onOpen: (id: string) => void }) {
  const registered = useSettingsPages();
  const pages = useMemo(() => registered.map(burrowPage), [registered]);
  const settings = useStore((s) => s.settings);
  const target = resolveSettingsTarget(pages, request.id);
  const row = target?.row;
  // One reveal object per request: a re-render doesn't reveal again, a new request does.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reveal = useMemo<SettingsReveal | undefined>(() => (row ? { row } : undefined), [request, row]);
  useStageMeta({ section: target?.page });
  useFindKey();
  if (!settings || !target) return null;
  return <StagedSettingsWindow pages={pages} page={target.page} onPageChange={onOpen} reveal={reveal} />;
}
