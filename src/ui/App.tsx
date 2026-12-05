import { useEffect, useMemo, useState } from "react";
import { ScheduleSessionUseCase } from "../application/ScheduleSessionUseCase.ts";
import { EMPTY_FILTER, type TrainingMode } from "../domain/models.ts";
import { buildQueueEntries, filterCards } from "../domain/scheduler.ts";
import type { GeneratedScramble } from "../application/GenerateScrambleUseCase.ts";
import { ActivityBox } from "./components/ActivityBox.tsx";
import { DataPanel } from "./components/DataPanel.tsx";
import { FilterPanel } from "./components/FilterPanel.tsx";
import { LibraryPanel } from "./components/LibraryPanel.tsx";
import { ScramblePanel } from "./components/ScramblePanel.tsx";
import { SettingsPanel } from "./components/SettingsPanel.tsx";
import { SyncReminder } from "./components/SyncReminder.tsx";
import { StatsPanel } from "./components/StatsPanel.tsx";
import { TrainingPanel } from "./components/TrainingPanel.tsx";
import { useAppStore } from "./hooks/useAppStore.ts";
import { usePwa } from "./pwa.ts";

const scheduleSession = new ScheduleSessionUseCase();

const TABS = [
  ["train", "Training"],
  ["scramble", "Scramble"],
  ["filters", "Filters"],
  ["data", "Data"],
  ["library", "Library"],
  ["settings", "Settings"],
  ["stats", "Statistics"],
] as const;

type Tab = (typeof TABS)[number][0];

export function App() {
  const store = useAppStore();
  const { database, settings, updateSettings } = store;
  const [tab, setTab] = useState<Tab>("train");
  const [mode, setMode] = useState<TrainingMode>("mixed");
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [previousCardId, setPreviousCardId] = useState<string>();
  const [scramble, setScramble] = useState<GeneratedScramble>();
  const [isTiming, setIsTiming] = useState(false);

  const plan = useMemo(
    () =>
      scheduleSession.execute(
        database,
        settings,
        mode,
        filter,
        Date.now(),
        previousCardId,
      ),
    // Unrelated settings changes must not reshuffle the upcoming card.
    [
      database,
      settings.targetDateTimestamp,
      settings.dailyTimeBudgetMinutes,
      settings.slowestCardCount,
      mode,
      filter,
      previousCardId,
      tab,
    ],
  );
  const matchingCards = filterCards(
    Object.values(database.cards),
    filter,
    settings.slowestCardCount,
  );
  const activeEntries = buildQueueEntries(
    matchingCards,
    mode,
    database.mustPracticeWords,
  );
  const { hasUpdate, applyUpdate } = usePwa();

  useEffect(() => {
    document.documentElement.dataset["theme"] = settings.theme;
    // Colours the system bars of the installed app to match the header.
    const headerColor = getComputedStyle(document.documentElement)
      .getPropertyValue("--bg-secondary")
      .trim();
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", headerColor);
  }, [settings.theme]);

  useEffect(
    () => setScramble(undefined),
    [settings.cubeOrientationRotation, settings.letterScheme],
  );

  const toggleTheme = () =>
    updateSettings({ theme: settings.theme === "light" ? "dark" : "light" });

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as Element;
      if (
        event.code === "Space" &&
        !target.matches("input, textarea, select, button")
      )
        event.preventDefault();
      if (
        event.type !== "keydown" ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      if (target.matches("input, textarea, select")) return;
      const requested = TABS[Number(event.key) - 1];
      // Leaving the tab would discard a running timer.
      if (requested && !isTiming) setTab(requested[0]);
      if (event.code === "KeyT") toggleTheme();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  });

  const filterPanel = (
    <FilterPanel
      filter={filter}
      onChange={setFilter}
      matchCount={matchingCards.length}
      slowestCardCount={settings.slowestCardCount}
    >
      <ActivityBox database={database} activeEntries={activeEntries} />
    </FilterPanel>
  );

  if (!store.isLoaded) {
    return (
      <div className="loading">{store.storageError || "Loading data..."}</div>
    );
  }

  return (
    <div className="app">
      <header>
        <h1>BLD Trainer</h1>
        <nav>
          {TABS.map(([value, label], index) => (
            <button
              key={value}
              className={`${value === tab ? "active" : ""} tab-${value}`}
              title={`Shortcut: ${index + 1}`}
              disabled={isTiming && value !== tab}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </nav>
        <button onClick={toggleTheme} title="Shortcut: T">
          {settings.theme === "light" ? "Dark" : "Light"} mode
        </button>
      </header>
      <div className="banners">
        {store.storageError && (
          <div className="warning banner">{store.storageError}</div>
        )}
        {hasUpdate && !isTiming && (
          <div className="banner">
            A new version is ready.{" "}
            <button onClick={applyUpdate}>Reload to update</button>
          </div>
        )}
        {!isTiming && (
          <SyncReminder store={store} onOpen={() => setTab("settings")} />
        )}
      </div>
      <aside inert={isTiming}>{filterPanel}</aside>
      <main>
        {tab === "train" && (
          <TrainingPanel
            store={store}
            mode={mode}
            onModeChange={setMode}
            nextEntry={plan.next}
            queueSize={plan.queueSize}
            quota={plan.quota}
            onAttemptFinished={setPreviousCardId}
            onBusyChange={setIsTiming}
          />
        )}
        {tab === "scramble" && (
          <ScramblePanel
            store={store}
            scramble={scramble}
            onScrambleChange={setScramble}
            onBusyChange={setIsTiming}
          />
        )}
        {tab === "data" && <DataPanel store={store} />}
        {tab === "filters" && filterPanel}
        {tab === "library" && <LibraryPanel store={store} />}
        {tab === "settings" && <SettingsPanel store={store} />}
        {tab === "stats" && <StatsPanel store={store} />}
      </main>
    </div>
  );
}
