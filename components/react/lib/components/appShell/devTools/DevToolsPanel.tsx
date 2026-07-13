import { MowsContext } from "@/lib/mowsContext/MowsContext";
import type { DevToolsRunnable } from "@/lib/mowsContext/devTools";
import { log } from "@/lib/logging";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import ButtonSelect from "@/components/input/buttonSelect/ButtonSelect";
import SearchInput from "@/components/input/searchInput/SearchInput";
import LoggingConfig from "@/components/settings/loggingConfig/LoggingConfig";
import { cn } from "@/lib/utils";
import {
    AlertCircle,
    CheckCircle2,
    CircleDot,
    ListChecks,
    Loader2,
    Play
} from "lucide-react";
import { PureComponent, type ContextType, type CSSProperties, type ReactNode } from "react";

/** Per-item run status. Drives the badge + inline error message. */
type RunStatus = `idle` | `running` | `success` | `error`;

/** Which section a runnable belongs to — used to key run state and to pick
 * the correct translation slice, since tasks and tests share the row UI. */
type SectionKind = `tasks` | `apiTests`;

/** API-tests "Run All" ordering. */
type RunMode = `sequential` | `parallel`;

interface RunState {
    readonly status: RunStatus;
    /** Populated only when `status === "error"` — the thrown/rejected message. */
    readonly error?: string;
}

interface DevToolsPanelProps {
    readonly className?: string;
    readonly style?: CSSProperties;
    /**
     * Tasks to render, overriding the `devTools.tasks` config from context.
     * Primarily for docs examples that mount the panel outside a configured
     * provider; app code should register via `<MowsProvider devTools={…}>`.
     */
    readonly tasks?: readonly DevToolsRunnable[];
    /** API tests to render, overriding `devTools.apiTests` from context. */
    readonly apiTests?: readonly DevToolsRunnable[];
}

interface DevToolsPanelState {
    readonly taskSearch: string;
    readonly testSearch: string;
    readonly runMode: RunMode;
    /**
     * Per-item run state keyed by `${section}:${runnableId}`. Kept as a flat
     * map (not per-item component state) so "Run All" can drive many rows at
     * once and each row re-renders from a single source of truth.
     */
    readonly runStates: Readonly<Record<string, RunState>>;
}

/** Badge variant + icon for each status. Colour is never the sole signal:
 * every status carries a distinct icon AND the translated status text. */
const STATUS_PRESENTATION: Record<
    RunStatus,
    { readonly variant: BadgeProps[`variant`]; readonly icon: ReactNode }
> = {
    idle: { variant: `muted`, icon: <CircleDot className={`size-3`} aria-hidden /> },
    running: {
        variant: `info`,
        icon: <Loader2 className={`size-3 animate-spin`} aria-hidden />
    },
    success: { variant: `success`, icon: <CheckCircle2 className={`size-3`} aria-hidden /> },
    error: { variant: `destructive`, icon: <AlertCircle className={`size-3`} aria-hidden /> }
};

/**
 * Developer-tools panel — Tasks, API Tests, and Logging config.
 *
 * Mounting: rendered by the modal-handler for `CoreModalTypes.devTools`.
 * Opens via `CoreActionIds.OPEN_DEV_TOOLS`.
 *
 * Tasks + API tests are registered app-side via the `devTools` prop on
 * `<MowsProvider>` (or passed directly via `tasks` / `apiTests` for docs
 * examples, which take precedence over the context config). Each runnable
 * gets a Run button and a live status badge (idle → running → success |
 * error); a rejected promise / thrown error is caught, shown inline, and
 * never escapes as an unhandled rejection.
 */
export default class DevToolsPanel extends PureComponent<
    DevToolsPanelProps,
    DevToolsPanelState
> {
    static contextType = MowsContext;
    declare context: ContextType<typeof MowsContext>;

    /** Tracks mounted-ness so an async `run()` that resolves after unmount
     * doesn't call `setState` on a dead component. */
    private mounted = false;

    constructor(props: DevToolsPanelProps) {
        super(props);
        this.state = {
            taskSearch: ``,
            testSearch: ``,
            runMode: `sequential`,
            runStates: {}
        };
    }

    componentDidMount = () => {
        this.mounted = true;
    };

    componentWillUnmount = () => {
        this.mounted = false;
    };

    /** Resolve the runnables for a section — explicit prop overrides win over
     * the context config so docs examples can mount without a provider. */
    private runnablesFor = (section: SectionKind): readonly DevToolsRunnable[] => {
        if (section === `tasks`) {
            return this.props.tasks ?? this.context?.devTools?.tasks ?? [];
        }
        return this.props.apiTests ?? this.context?.devTools?.apiTests ?? [];
    };

    private stateKey = (section: SectionKind, id: string): string => `${section}:${id}`;

    private runStateFor = (section: SectionKind, id: string): RunState =>
        this.state.runStates[this.stateKey(section, id)] ?? { status: `idle` };

    private setRunState = (section: SectionKind, id: string, next: RunState): void => {
        if (!this.mounted) return;
        this.setState((prev) => ({
            runStates: { ...prev.runStates, [this.stateKey(section, id)]: next }
        }));
    };

    /**
     * Runs a single runnable and drives its status machine idle → running →
     * success | error. Always resolves (never rejects) so callers — including
     * the parallel "Run All" — can `await` it without an unhandled rejection.
     * Re-running resets the item's status.
     */
    private runOne = async (section: SectionKind, runnable: DevToolsRunnable): Promise<void> => {
        this.setRunState(section, runnable.id, { status: `running` });
        try {
            // `Promise.resolve` normalises sync-throw and sync-return into the
            // same async path, so a synchronous `throw` is caught here too.
            await Promise.resolve().then(() => runnable.run());
            this.setRunState(section, runnable.id, { status: `success` });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            log.warn(`DevToolsPanel runnable "${runnable.id}" failed: ${message}`);
            this.setRunState(section, runnable.id, { status: `error`, error: message });
        }
    };

    /** "Run All" for tasks — always parallel (tasks are independent). */
    private runAllTasks = (visible: readonly DevToolsRunnable[]): void => {
        void Promise.allSettled(visible.map((runnable) => this.runOne(`tasks`, runnable)));
    };

    /** "Run All" for API tests — honours the run-mode picker. Sequential
     * awaits each before starting the next; parallel starts all at once. */
    private runAllTests = (visible: readonly DevToolsRunnable[]): void => {
        if (this.state.runMode === `parallel`) {
            void Promise.allSettled(visible.map((runnable) => this.runOne(`apiTests`, runnable)));
            return;
        }
        void (async () => {
            for (const runnable of visible) {
                await this.runOne(`apiTests`, runnable);
            }
        })();
    };

    /** Whether any runnable in a section is currently running — disables the
     * section's "Run All" button so a second batch can't race the first. */
    private anyRunning = (section: SectionKind, runnables: readonly DevToolsRunnable[]): boolean =>
        runnables.some((runnable) => this.runStateFor(section, runnable.id).status === `running`);

    private filterRunnables = (
        runnables: readonly DevToolsRunnable[],
        search: string
    ): readonly DevToolsRunnable[] => {
        const needle = search.trim().toLowerCase();
        if (!needle) return runnables;
        return runnables.filter((runnable) => {
            const haystack = `${runnable.name} ${runnable.description ?? ``}`.toLowerCase();
            return haystack.includes(needle);
        });
    };

    private statusBadge = (section: SectionKind, id: string): ReactNode => {
        const t = this.context!.t;
        const { status } = this.runStateFor(section, id);
        const presentation = STATUS_PRESENTATION[status];
        return (
            <Badge
                variant={presentation.variant}
                className={`gap-1`}
                data-status={status}
                aria-label={t.devPanel.status[status]}
            >
                {presentation.icon}
                {t.devPanel.status[status]}
            </Badge>
        );
    };

    private renderRunnableRow = (section: SectionKind, runnable: DevToolsRunnable): ReactNode => {
        const t = this.context!.t;
        const runState = this.runStateFor(section, runnable.id);
        const isRunning = runState.status === `running`;
        const runLabel =
            section === `tasks` ? t.devPanel.tasks.runLabel : t.devPanel.apiTests.runLabel;
        return (
            <li
                key={runnable.id}
                className={`bg-card flex flex-col gap-2 border-b p-3 last:border-b-0`}
                data-runnable-id={runnable.id}
            >
                <div className={`flex items-center gap-3`}>
                    <div className={`flex min-w-0 flex-1 flex-col`}>
                        <span className={`truncate text-sm font-medium`}>{runnable.name}</span>
                        {runnable.description && (
                            <span className={`text-muted-foreground truncate text-xs`}>
                                {runnable.description}
                            </span>
                        )}
                    </div>
                    {this.statusBadge(section, runnable.id)}
                    <Button
                        variant={`outline`}
                        size={`sm`}
                        onClick={() => void this.runOne(section, runnable)}
                        disabled={isRunning}
                        aria-busy={isRunning}
                        title={runLabel}
                        aria-label={`${runLabel}: ${runnable.name}`}
                        className={`shrink-0`}
                    >
                        <Play className={`size-4`} aria-hidden />
                        <span className={`sr-only sm:not-sr-only`}>{runLabel}</span>
                    </Button>
                </div>
                {runState.status === `error` && runState.error && (
                    <p
                        className={`text-destructive truncate text-xs`}
                        title={runState.error}
                        role={`alert`}
                    >
                        {runState.error}
                    </p>
                )}
            </li>
        );
    };

    private renderTasksSection = (): ReactNode => {
        const t = this.context!.t;
        const all = this.runnablesFor(`tasks`);
        const visible = this.filterRunnables(all, this.state.taskSearch);
        const running = this.anyRunning(`tasks`, all);

        return (
            <section className={`flex flex-col gap-3`} aria-labelledby={`devtools-tasks-heading`}>
                <div className={`flex flex-col gap-1`}>
                    <h3 id={`devtools-tasks-heading`} className={`text-base font-semibold`}>
                        {t.devPanel.tasks.title}
                    </h3>
                    <p className={`text-muted-foreground text-sm`}>{t.devPanel.tasks.description}</p>
                </div>

                {all.length === 0 ? (
                    this.renderEmptyState(t.devPanel.tasks.emptyTitle, t.devPanel.tasks.emptyDescription)
                ) : (
                    <>
                        <div className={`flex flex-wrap items-center gap-2`}>
                            <SearchInput
                                value={this.state.taskSearch}
                                onValueChange={(value) => this.setState({ taskSearch: value })}
                                placeholder={t.devPanel.tasks.searchPlaceholder}
                                aria-label={t.devPanel.tasks.searchPlaceholder}
                                className={`min-w-0 flex-1`}
                            />
                            <Button
                                size={`sm`}
                                onClick={() => this.runAllTasks(visible)}
                                disabled={running || visible.length === 0}
                                title={t.devPanel.tasks.runAllTitle}
                            >
                                <ListChecks className={`size-4`} aria-hidden />
                                {t.devPanel.tasks.runAllButton}
                            </Button>
                        </div>
                        <p
                            className={`text-muted-foreground text-xs`}
                            data-testid={`devtools-tasks-count`}
                        >
                            {this.interpolate(t.devPanel.tasks.tasksCount, {
                                count: String(visible.length)
                            })}
                        </p>
                        {visible.length === 0 ? (
                            <p className={`text-muted-foreground py-6 text-center text-sm`} role={`status`}>
                                {this.interpolate(t.devPanel.tasks.noTasksFound, {
                                    query: this.state.taskSearch.trim()
                                })}
                            </p>
                        ) : (
                            <ul className={`overflow-hidden rounded-md border`}>
                                {visible.map((runnable) => this.renderRunnableRow(`tasks`, runnable))}
                            </ul>
                        )}
                    </>
                )}
            </section>
        );
    };

    private renderApiTestsSection = (): ReactNode => {
        const t = this.context!.t;
        const all = this.runnablesFor(`apiTests`);
        const visible = this.filterRunnables(all, this.state.testSearch);
        const running = this.anyRunning(`apiTests`, all);

        return (
            <section className={`flex flex-col gap-3`} aria-labelledby={`devtools-apitests-heading`}>
                <div className={`flex flex-col gap-1`}>
                    <h3 id={`devtools-apitests-heading`} className={`text-base font-semibold`}>
                        {t.devPanel.apiTests.title}
                    </h3>
                    <p className={`text-muted-foreground text-sm`}>
                        {t.devPanel.apiTests.description}
                    </p>
                </div>

                {all.length === 0 ? (
                    this.renderEmptyState(
                        t.devPanel.apiTests.emptyTitle,
                        t.devPanel.apiTests.emptyDescription
                    )
                ) : (
                    <>
                        <div className={`flex flex-wrap items-center gap-2`}>
                            <SearchInput
                                value={this.state.testSearch}
                                onValueChange={(value) => this.setState({ testSearch: value })}
                                placeholder={t.devPanel.apiTests.searchPlaceholder}
                                aria-label={t.devPanel.apiTests.searchPlaceholder}
                                className={`min-w-0 flex-1`}
                            />
                            <ButtonSelect
                                options={[
                                    {
                                        id: `sequential`,
                                        icon: <ListChecks className={`size-4`} />,
                                        label: t.devPanel.apiTests.runMode.sequential
                                    },
                                    {
                                        id: `parallel`,
                                        icon: <Play className={`size-4`} />,
                                        label: t.devPanel.apiTests.runMode.parallel
                                    }
                                ]}
                                selectedId={this.state.runMode}
                                onSelectionChange={(id) =>
                                    this.setState({ runMode: id as RunMode })
                                }
                                ariaLabel={t.devPanel.apiTests.runModeLabel}
                            />
                            <Button
                                size={`sm`}
                                onClick={() => this.runAllTests(visible)}
                                disabled={running || visible.length === 0}
                                title={t.devPanel.apiTests.runAllTitle}
                            >
                                <ListChecks className={`size-4`} aria-hidden />
                                {t.devPanel.apiTests.runAllButton}
                            </Button>
                        </div>
                        <p
                            className={`text-muted-foreground text-xs`}
                            data-testid={`devtools-tests-count`}
                        >
                            {this.interpolate(t.devPanel.apiTests.testsCount, {
                                count: String(visible.length)
                            })}
                        </p>
                        {visible.length === 0 ? (
                            <p className={`text-muted-foreground py-6 text-center text-sm`} role={`status`}>
                                {this.interpolate(t.devPanel.apiTests.noTestsFound, {
                                    query: this.state.testSearch.trim()
                                })}
                            </p>
                        ) : (
                            <ul className={`overflow-hidden rounded-md border`}>
                                {visible.map((runnable) =>
                                    this.renderRunnableRow(`apiTests`, runnable)
                                )}
                            </ul>
                        )}
                    </>
                )}
            </section>
        );
    };

    private renderEmptyState = (title: string, description: string): ReactNode => (
        <div
            className={`text-muted-foreground flex flex-col items-center gap-1 rounded-md border border-dashed py-8 text-center`}
            role={`status`}
        >
            <p className={`text-foreground text-sm font-medium`}>{title}</p>
            <p className={`max-w-md text-xs`}>
                {/* `{prop}` is filled with the literal MowsProvider prop name. */}
                {this.interpolate(description, { prop: `devTools` })}
            </p>
        </div>
    );

    /** Replaces `{token}` placeholders in a translated string with the
     * supplied params. Mirrors ActionManager.formatActionLabel's interpolation
     * so the panel's dynamic strings stay concatenation-free. */
    private interpolate = (raw: string, params: Record<string, string>): string =>
        raw.replace(/\{(\w+)\}/g, (match, key: string) =>
            key in params ? params[key] : match
        );

    render = () => {
        if (!this.context) return null;

        return (
            <div
                style={this.props.style}
                className={cn(`DevToolsPanel flex flex-col gap-8 p-6`, this.props.className)}
            >
                {this.renderTasksSection()}
                {this.renderApiTestsSection()}
                <LoggingConfig />
            </div>
        );
    };
}
