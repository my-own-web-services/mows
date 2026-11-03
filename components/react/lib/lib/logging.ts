import { MOWS_LOG_LEVEL_LOCAL_STORAGE_KEY } from "./constants";
import { getWebStorage } from "./webStorage";

type LogLevel = `TRACE` | `DEBUG` | `INFO` | `WARN` | `ERROR`;

interface LogConfig {
	defaultLevel: LogLevel;
	fileFilter: Record<string, LogLevel>;
}

export class Logger {
	// No file-specific filters ship by default — the previous
	// `HotkeyManager: DEBUG` entry was a leftover dev filter that leaked
	// per-keypress DEBUG noise into every consumer app's production console.
	static fileFilter: Record<string, LogLevel> = {};

	static defaultLevel: LogLevel = `ERROR`;
	enableCallerInfo: boolean = true;

	static loadConfig = (): void => {
		// Blocked or absent storage simply means "no saved config": keep the
		// defaults silently. Logging an error here put a console error on
		// every page load for users who block site data.
		const storage = getWebStorage(`localStorage`);
		if (!storage) return;

		try {
			const stored = storage.getItem(MOWS_LOG_LEVEL_LOCAL_STORAGE_KEY);
			if (stored) {
				const config: LogConfig = JSON.parse(stored);
				Logger.defaultLevel = config.defaultLevel;
				Logger.fileFilter = config.fileFilter;
			}
		} catch (error) {
			console.error(`Failed to load logging config from localStorage:`, error);
		}
	};

	static saveConfig = (): void => {
		const storage = getWebStorage(`localStorage`);
		if (!storage) return;

		try {
			const config: LogConfig = {
				defaultLevel: Logger.defaultLevel,
				fileFilter: Logger.fileFilter
			};
			storage.setItem(MOWS_LOG_LEVEL_LOCAL_STORAGE_KEY, JSON.stringify(config));
		} catch (error) {
			console.error(`Failed to save logging config to localStorage:`, error);
		}
	};

    private logLevels: Record<LogLevel, number> = {
        TRACE: 0,
        DEBUG: 1,
        INFO: 2,
        WARN: 3,
        ERROR: 4
    };

    private getTimestamp = (): string => {
        const now = new Date();
        return now.toTimeString().split(` `)[0];
    };

    private getCallerInfo = (): { file: string; line: number; stack?: string } | null => {
        const stackLines = Error().stack?.split(`\n`);
        if (!stackLines) return null;

        const callerLine = stackLines[4];
        if (!callerLine) return null;

        const match = callerLine.match(/([^/]+):(\d+):\d+/);
        if (!match) return null;

        return {
            file: match[1].replace(/\?.*$/, ``),
            line: parseInt(match[2]),
            stack: this.enableCallerInfo ? stackLines.slice(4).join(`\n`) : undefined
        };
    };

    private shouldLog = (level: LogLevel, file: string): boolean => {
        for (const [filePattern, minLevel] of Object.entries(Logger.fileFilter)) {
            if (file.includes(filePattern)) {
                return this.logLevels[level] >= this.logLevels[minLevel];
            }
        }

        return this.logLevels[level] >= this.logLevels[Logger.defaultLevel];
    };

    private log = (level: LogLevel, color: string, ...args: any[]): void => {
        // Fast path: when no file-specific filters are configured the level
        // gate depends only on `defaultLevel`, so bail BEFORE building a
        // stack trace. `getCallerInfo` constructs and regex-parses an
        // `Error().stack` on every call, which is wasted work for a filtered
        // message (the common case in production, where defaultLevel is ERROR).
        const hasFileFilters = Object.keys(Logger.fileFilter).length > 0;
        if (!hasFileFilters && this.logLevels[level] < this.logLevels[Logger.defaultLevel]) {
            return;
        }

        const caller = this.getCallerInfo();

        // When the stack can't be parsed (non-Chrome stack shape, minified
        // bundle, Firefox/Safari header differences) `caller` is null. Fall
        // back to logging WITHOUT caller info against the default-level gate
        // instead of silently dropping the message — otherwise even
        // `log.error` could vanish. `shouldLog('', …)` matches no file
        // pattern and so reduces to the defaultLevel comparison.
        if (!this.shouldLog(level, caller?.file ?? ``)) {
            return;
        }

        const timestamp = this.getTimestamp();
        const styles: string[] = [`color:gray;`, `color:${color};`, `color:gray;`];

        const callerLabel = caller ? `${caller.file}:${caller.line}` : `<unknown>`;
        let messagePart = `${timestamp} %c${level.padEnd(5)} %c${callerLabel}: `;
        args.forEach((arg) => {
            if (typeof arg === `object` && arg !== null) {
                messagePart += `%c[expand] `;
                styles.push(`color:lightcoral;`);
            } else {
                messagePart += `%c${arg} `;
                styles.push(arg === null ? `color:gray;` : ``);
            }
        });

        console.groupCollapsed(`%c${messagePart.trim()}`, ...styles);
        args.forEach((arg) => {
            if (typeof arg === `object` && arg !== null) console.log(arg);
        });
        if (caller?.stack) {
            console.log(caller.stack);
        }
        console.groupEnd();
    };

    info = (...args: any[]): void => {
        this.log(`INFO`, `lime`, ...args);
    };

    warn = (...args: any[]): void => {
        this.log(`WARN`, `yellow`, ...args);
    };

    error = (...args: any[]): void => {
        this.log(`ERROR`, `red`, ...args);
    };

    debug = (...args: any[]): void => {
        this.log(`DEBUG`, `blue`, ...args);
    };

    trace = (...args: any[]): void => {
        this.log(`TRACE`, `cyan`, ...args);
    };
}

export const log = new Logger();

Logger.loadConfig();

declare global {
	interface Window {
		MowsLogger?: typeof Logger;
		mowsLog?: Logger;
	}
}

if (typeof window !== `undefined`) {
	window.MowsLogger = Logger;
	window.mowsLog = log;
}
