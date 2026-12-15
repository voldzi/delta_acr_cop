import * as React from "react";
import { PublicAnalyticsNotice } from "./PublicAnalyticsNotice";
import { observePublicDemoPageview } from "./public-analytics";
import { ArrowLeft, ArrowRight, RotateCcw, ShieldCheck, Waves } from "lucide-react";
import { CopMap, type CreateSketchDrawingRequest, type SketchToolMode } from "./CopMap";
import type { SituationFeature, SketchDrawingFeature } from "./cop-data";
import { publicFloodDemoFeatures, publicFloodDemoView, type PublicFloodDemoStep } from "./public-flood-demo-data";
import {
  floodExerciseArea,
  floodExerciseDrawing,
  floodExerciseIncidentSources,
  floodExerciseLine,
  floodExercisePath,
  floodExerciseReports,
  floodExerciseStorageKey,
  floodExerciseTime,
  readFloodExercise
} from "./flood-exercise";
import "./public-flood-demo.css";

const steps = ["Úvod", "Situace", "Sdělení obce", "Možný přenos", "Výpadek"] as const;
const story = [
  "Mapa COP je připravená. Po spuštění se zobrazí výhradně syntetické situační prvky.",
  "Na skutečném mapovém rendereru COP sledujete modelový rozliv, neprůjezdné místo a shromaždiště. Nejde o živá hlášení.",
  "Fiktivní obec modelově schválila krátký text pro přesně uvedenou oblast a dobu. Vydavatel a poslední ověření zůstávají viditelné.",
  "Schválený stručný text by mohl být předán také přes ARDOS. Žádná integrace ani skutečné doručení zde neprobíhá.",
  "Spojení je modelově přerušené. Poslední text zůstává čitelný, ale aktuální stav není znám a je výslovně označen jako neověřený."
] as const;

export function PublicFloodDemo({ exercise = false }: { exercise?: boolean }) {
  React.useEffect(() => {
    if (exercise) return;
    observePublicDemoPageview();
    window.addEventListener("popstate", observePublicDemoPageview);
    return () => window.removeEventListener("popstate", observePublicDemoPageview);
  }, [exercise]);
  const [saved] = React.useState(() => exercise ? readFloodExercise() : null);
  const [step, setStep] = React.useState<PublicFloodDemoStep>(saved?.step ?? 0);
  const [selectedFeatureId, setSelectedFeatureId] = React.useState<string>();
  const [focusViewRequest, setFocusViewRequest] = React.useState(0);
  const [sketchMode, setSketchMode] = React.useState<SketchToolMode>("pan");
  const [drawing, setDrawing] = React.useState<SketchDrawingFeature | null>(() =>
    saved?.line ? floodExerciseDrawing(saved.line) : null);
  const [acceptedIncident, setAcceptedIncident] = React.useState(saved?.accepted ?? false);
  const [taskDraft, setTaskDraft] = React.useState(saved?.taskDraft ?? "Ověřit stav podjezdu");
  const [task, setTask] = React.useState(saved?.task ?? "");
  const [handoffReady, setHandoffReady] = React.useState(saved?.handoff ?? false);
  const [exerciseWarning, setExerciseWarning] = React.useState("");
  React.useEffect(() => {
    if (!exercise) return;
    try {
      const line = drawing?.geometry.type === "LineString" ? drawing.geometry.coordinates : null;
      sessionStorage.setItem(floodExerciseStorageKey, JSON.stringify({
        accepted: acceptedIncident, step, task, taskDraft, line, handoff: handoffReady
      }));
    } catch {
      // The exercise still works in memory when the browser blocks storage.
    }
  }, [exercise, acceptedIncident, drawing, handoffReady, step, task, taskDraft]);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const pages = exercise ? ["Příprava", "Hlášení a incident", "Úkol a zákres", "Předání", "Výpadek"] : steps;
  const [mapControlsCollapsed, setMapControlsCollapsed] = React.useState(true);
  const [mapLegendCollapsed, setMapLegendCollapsed] = React.useState(false);
  const features = React.useMemo(() => {
    const items = publicFloodDemoFeatures(step);
    if (!exercise || step === 0) return items;
    return [
      ...items,
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [...floodExerciseReports[1].coordinates] },
        properties: {
          featureId: "public-demo:second-report",
          category: "road_blockage",
          layer: "community",
          sourceId: "demo-browser-only",
          label: "DEMO · Neprůjezdný vjezd",
          description: floodExerciseReports[1].description,
          stale: step === 4
        }
      }
    ] satisfies SituationFeature[];
  }, [exercise, step]);
  const selectedFeature = features.find((feature) => feature.properties.featureId === selectedFeatureId);

  const restoreScene = () => {
    setFocusViewRequest((current) => current + 1);
    setMapControlsCollapsed(true);
    setMapLegendCollapsed(false);
  };
  const changeStep = (next: PublicFloodDemoStep) => {
    setStep(next);
    setSketchMode("pan");
    restoreScene();
    if (panelRef.current) panelRef.current.scrollTop = 0;
    headingRef.current?.focus({ preventScroll: true });
  };
  const restart = () => {
    changeStep(0);
    setSelectedFeatureId(undefined);
  };
  const clearExercise = () => {
    restart();
    setAcceptedIncident(false);
    setDrawing(null);
    setTask("");
    setTaskDraft("Ověřit stav podjezdu");
    setHandoffReady(false);
    setExerciseWarning("");
  };
  const saveDrawing = (input: CreateSketchDrawingRequest): boolean => {
    if (!exercise || step !== 2 || !acceptedIncident) return false;
    const line = input.geometry.type === "LineString" ? floodExerciseLine(input.geometry.coordinates) : null;
    if (!line) {
      setExerciseWarning("Zakreslete úsek v modelové oblasti u Roztok.");
      return false;
    }
    setDrawing(floodExerciseDrawing(line));
    setExerciseWarning("");
    setHandoffReady(false);
    return true;
  };
  const canAdvance =
    !exercise ||
    step === 0 ||
    (step === 1 && acceptedIncident) ||
    (step === 2 && !!task && !!drawing) ||
    (step === 3 && handoffReady);

  return (
    <main
      className={exercise ? "public-flood-demo flood-exercise" : "public-flood-demo"}
      data-cop-demo="flood-central-bohemia"
    >
      <header className="public-flood-demo-header">
        <div className="public-flood-demo-brand">
          <Waves size={23} aria-hidden="true" /> COP <span>Civilní situační mapa</span>
        </div>
        <div className="public-flood-demo-header-actions">
          <strong className="public-flood-demo-badge">
            {exercise ? "CVIČENÍ · SYNTETICKÁ DATA" : "DEMO · SYNTETICKÁ DATA"}
          </strong>
          <a href="/">Aktuální COP ↗</a>
        </div>
      </header>

      {!exercise && <PublicAnalyticsNotice />}
      <div className="public-flood-demo-layout">
        <section className="public-flood-demo-map" aria-label="Skutečná mapa COP se syntetickými prvky">
          <div className="public-flood-demo-map-label">MAPA COP · POUZE SYNTETICKÁ VRSTVA</div>
          <CopMap
            alerts={[]}
            aoiRules={[]}
            clusterTracks={false}
            objects={[]}
            emptyMessage={null}
            hasSituationContextEnabled={step > 0}
            mapLayerDetailLabel="Syntetické prvky"
            mapLayerLabel="Povodňový scénář · DEMO"
            mapControlsCollapsed={mapControlsCollapsed}
            mapLegendCollapsed={mapLegendCollapsed}
            selectedSituationFeatureId={selectedFeatureId}
            showHistory={false}
            showPrediction={false}
            trackHistoryDisplayMode="selected"
            trackHistory={{}}
            mapBasemapMode="civil"
            publicFlightSymbolMode="civil"
            predictionMinutes={0}
            predictionMode="history"
            autoFit={false}
            alertRadiusKm={0}
            focusView={publicFloodDemoView}
            focusViewRequest={focusViewRequest}
            focusUserLocationRequest={0}
            hasProximityAlerts={false}
            initialView={publicFloodDemoView}
            situationFeatures={{ features }}
            sharedLiveLocations={[]}
            onBoundsChange={() => undefined}
            onSelectObject={() => undefined}
            onSelectSituationFeature={(feature) => setSelectedFeatureId(feature?.properties.featureId)}
            onAutoFitChange={() => undefined}
            onMapControlsCollapsedChange={setMapControlsCollapsed}
            onMapLegendCollapsedChange={setMapLegendCollapsed}
            onClearSelection={() => setSelectedFeatureId(undefined)}
            onRequestUserLocation={() => undefined}
            onUserLocationFollowChange={() => undefined}
            onViewChange={() => undefined}
            sketchDrawings={exercise && step > 0 && drawing ? [drawing] : undefined}
            sketchMode={sketchMode}
            onSketchModeChange={exercise && step === 2 ? setSketchMode : undefined}
            onCreateSketchDrawing={exercise && step === 2 ? saveDrawing : undefined}
            showAlertAreas={false}
            showProximityAlertRadius={false}
            userLocation={null}
            userLocationFollowEnabled={false}
          />
        </section>

        <aside className="public-flood-demo-panel" aria-label="Průvodce povodňovým scénářem">
          <div className="public-flood-demo-navigation">
            <h2 tabIndex={-1} ref={headingRef}>
              {pages[step]}
            </h2>
            <div className="public-flood-demo-actions">
              {step > 0 && (
                <button
                  className="public-flood-demo-secondary"
                  onClick={() => changeStep((step - 1) as PublicFloodDemoStep)}
                  type="button"
                >
                  <ArrowLeft size={16} aria-hidden="true" /> Zpět
                </button>
              )}
              {step < 4 && (
                <button
                  className="public-flood-demo-primary"
                  disabled={!canAdvance}
                  onClick={() => changeStep((step + 1) as PublicFloodDemoStep)}
                  type="button"
                >
                  {step === 0 ? "Spustit scénář" : "Další krok"} <ArrowRight size={17} aria-hidden="true" />
                </button>
              )}
              {step > 0 && (
                <button className="public-flood-demo-secondary" onClick={restoreScene} type="button">
                  Zpět na scénu
                </button>
              )}
              {step === 4 && (
                <button className="public-flood-demo-secondary" onClick={restart} type="button">
                  <RotateCcw size={16} aria-hidden="true" /> Na úvod
                </button>
              )}
            </div>
          </div>
          <div className="public-flood-demo-scroll" ref={panelRef}>
            <div className="public-flood-demo-panel-head">
              <h1>{exercise ? "Povodeň · nácvik operátora" : "Povodňový scénář"}</h1>
              <p>
                {exercise
                ? "Pracujete se třemi modelovými hlášeními. Úkol a zákres zůstávají v této kartě."
                  : "Projděte modelovou situaci přímo na mapě COP. Ukázku lze spustit bez účtu."}
              </p>
            </div>

            <ol className="public-flood-demo-steps" aria-label="Kroky scénáře">
              {pages.map((label, index) => (
                <li
                  className={index === step ? "active" : index < step ? "done" : ""}
                  key={label}
                  aria-current={index === step ? "step" : undefined}
                >
                  <span>{index}</span>
                  {label}
                </li>
              ))}
            </ol>

            {exercise && step < 4 ? (
              <section className="public-flood-demo-story flood-exercise-work">
                {step === 0 && (
                  <p>
                    Začněte u podjezdu v modelovém prostoru u Roztok. Připraveny jsou dvě související zprávy a jedno
                    hlášení o shromaždišti.
                  </p>
                )}
                {step === 1 && (
                  <>
                    <ol className="flood-exercise-reports">
                      {floodExerciseReports.map((report) => (
                        <li key={report.id}>
                          <strong>{report.title}</strong>
                          <small>
                            {report.source} · {floodExerciseTime(report.minute)}
                          </small>
                          <p>{report.description}</p>
                        </li>
                      ))}
                    </ol>
                    <p>
                      Návrh incidentu vychází z {floodExerciseIncidentSources().length} blízkých hlášení o podjezdu.
                      Shromaždiště zůstává samostatné.
                    </p>
                    <button
                      className="public-flood-demo-primary"
                      type="button"
                      disabled={acceptedIncident}
                      onClick={() => setAcceptedIncident(true)}
                    >
                      {acceptedIncident ? "Incident převzat" : "Převzít cvičný incident"}
                    </button>
                  </>
                )}
                {step === 2 && (
                  <>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (taskDraft.trim()) {
                          setTask(taskDraft.trim());
                          setHandoffReady(false);
                        }
                      }}
                    >
                      <label htmlFor="flood-exercise-task">Úkol k podjezdu</label>
                      <input
                        id="flood-exercise-task"
                        maxLength={120}
                        value={taskDraft}
                        onChange={(event) => setTaskDraft(event.target.value)}
                      />
                      <button
                        className="public-flood-demo-primary"
                        type="submit"
                        disabled={!taskDraft.trim() || taskDraft.trim() === task}
                      >
                        Uložit cvičný úkol
                      </button>
                    </form>
                    {task && <p role="status">Uložený úkol · {task}</p>}
                    <p>V mapě zvolte linii a vyznačte neprůjezdný úsek. Zákres uvidíte v této kartě.</p>
                    <button className="public-flood-demo-secondary" type="button" onClick={() => setSketchMode("line")}>
                      {drawing ? "Překreslit úsek" : "Zakreslit úsek"}
                    </button>
                    {exerciseWarning && <p role="alert">{exerciseWarning}</p>}
                    {drawing && <p role="status">Cvičný zákres uložen · Jen já</p>}
                  </>
                )}
                {step === 3 && (
                  <>
                    <p>
                      <strong>Převzatý incident · Podjezd u Roztok</strong>
                    </p>
                    <p>Úkol · {task}</p>
                    <p>Zákres · neprůjezdný úsek</p>
                    <button
                      className="public-flood-demo-primary"
                      type="button"
                      disabled={handoffReady}
                      onClick={() => setHandoffReady(true)}
                    >
                      {handoffReady ? "Sdělení připravené" : "Připravit modelové sdělení"}
                    </button>
                    {handoffReady && (
                      <p role="status">Modelové sdělení můžete přečíst publiku. Předání je součástí nácviku.</p>
                    )}
                  </>
                )}
              </section>
            ) : (
              <div className="public-flood-demo-story" aria-live="polite">
                <p>{story[step]}</p>
              </div>
            )}

            {(!exercise || step >= 3) && (
              <>
                <div
                  className={`public-flood-demo-status ${step === 4 ? "stale" : step >= 2 ? "approved" : "pending"}`}
                  role="status"
                  aria-live="polite"
                >
                  <strong>
                    {step === 4
                      ? "NEAKTUÁLNĚ OVĚŘENO · VÝPADEK"
                      : step >= 2
                        ? "Modelově schválené sdělení"
                        : "Veřejné sdělení zatím nebylo schváleno"}
                  </strong>
                  <span>
                    {step === 4
                      ? "Poslední modelové ověření 14:32. Současný stav není znám."
                      : step >= 2
                        ? "Modelový čas 14:32 · výhradně syntetický obsah."
                        : "Situační údaje nejsou automaticky pokynem obce."}
                  </span>
                </div>

                <section
                  className={`public-flood-demo-message ${step < 2 ? "pending" : ""}`}
                  aria-labelledby="public-flood-message-title"
                >
                  <h2 id="public-flood-message-title">Sdělení pro občana</h2>
                  <p>
                    {step < 2
                      ? "Text se zobrazí po modelovém schválení v kroku 2."
                      : "Z důvodu modelové povodně nevstupujte do podjezdu na dolním nábřeží. Přesuňte se mimo vyznačenou oblast a sledujte další sdělení obce."}
                  </p>
                  <dl>
                    <dt>Oblast</dt>
                    <dd>{floodExerciseArea}</dd>
                    <dt>Vydavatel</dt>
                    <dd>Obecní úřad Vltavská Lhota (fiktivní)</dd>
                    <dt>Platnost</dt>
                    <dd>Modelový den 14:20–18:00</dd>
                    <dt>Ověřeno</dt>
                    <dd>{step < 2 ? "—" : "Modelový den 14:32"}</dd>
                  </dl>
                </section>
              </>
            )}

            {selectedFeature ? (
              <section className="public-flood-demo-selection" aria-live="polite">
                <h2>Prvek na mapě</h2>
                <strong>{selectedFeature?.properties.label}</strong>
                <p>{selectedFeature?.properties.description}</p>
                <small>Zdroj: syntetická data pouze v prohlížeči</small>
              </section>
            ) : null}

            {!exercise && step >= 3 && (
              <section className="public-flood-demo-ardos">
                <h2>
                  <ShieldCheck size={18} aria-hidden="true" /> Možný přenos přes ARDOS
                </h2>
                <p>
                  {step === 4
                    ? "Při modelovém výpadku nelze potvrdit nové doručení žádným kanálem."
                    : "ARDOS je pouze příklad kanálu pro schválený stručný text."}{" "}
                  Ukázka není napojená na ARDOS a netvrdí partnerství ani skutečné doručení.
                </p>
              </section>
            )}

            <p className="public-flood-demo-disclaimer">
              DEMO · SYNTETICKÁ DATA. Polohy jsou modelové; nejde o skutečnou výstrahu, pokyn obce ani hlášení o
              současném stavu. Sledujte oficiální kanály své obce.
            </p>
            {exercise && step === 4 && (
              <button className="public-flood-demo-secondary flood-exercise-end" type="button" onClick={clearExercise}>
                Ukončit cvičení a vyčistit tuto kartu
              </button>
            )}
            {!exercise && (
              <a className="flood-exercise-link" href={floodExercisePath}>
                Předvést práci operátora
              </a>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
