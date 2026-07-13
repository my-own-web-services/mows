/**
 * Bright Sky / WMO icon vocabulary. The omniviv original maps each key
 * to a single emoji; we keep that mapping here so the component
 * renders identically. Unknown values fall back to the thermometer
 * glyph.
 */
export type WeatherExpandableIconName =
    | `clear-day`
    | `clear-night`
    | `partly-cloudy-day`
    | `partly-cloudy-night`
    | `cloudy`
    | `fog`
    | `wind`
    | `rain`
    | `sleet`
    | `snow`
    | `hail`
    | `thunderstorm`;

/**
 * Canonical condition keys. Matches the omniviv reference vocabulary.
 * `dry` means "nothing falling from the sky" — i.e. fine weather.
 */
export type WeatherExpandableConditionKey =
    | `dry`
    | `fog`
    | `rain`
    | `sleet`
    | `snow`
    | `hail`
    | `thunderstorm`;

/**
 * Current-conditions sample shape. Field names are snake_case to mirror
 * the omniviv reference (which forwards Bright Sky's payload verbatim);
 * every field is optional and missing values are simply omitted.
 */
export interface WeatherExpandableData {
    /** Air temperature in degrees Celsius. */
    readonly temperature?: number | null;
    /** Condition key — translated via `strings.condition*`. */
    readonly condition?: WeatherExpandableConditionKey | string | null;
    /** Icon hint — mapped to an emoji. */
    readonly icon?: WeatherExpandableIconName | string | null;
    /** Precipitation amount over the last 60 minutes (mm). Preferred. */
    readonly precipitation_60?: number | null;
    /** Precipitation amount over the last 10 minutes (mm). */
    readonly precipitation_10?: number | null;
    /** Precipitation amount, generic / fallback (mm). */
    readonly precipitation?: number | null;
    /** Wind speed over the last 60 minutes (km/h). Preferred. */
    readonly wind_speed_60?: number | null;
    /** Wind speed over the last 10 minutes (km/h). */
    readonly wind_speed_10?: number | null;
    /** Wind speed, generic / fallback (km/h). */
    readonly wind_speed?: number | null;
    /** Cloud cover 0-100. */
    readonly cloud_cover?: number | null;
    /** Relative humidity 0-100. */
    readonly relative_humidity?: number | null;
    /** Visibility in metres (rendered as kilometres in the body). */
    readonly visibility?: number | null;
    /** Mean-sea-level pressure in hPa. */
    readonly pressure_msl?: number | null;
}

/**
 * Single day in the forecast strip. `date` is an ISO yyyy-mm-dd string
 * (omniviv stores them this way); other fields mirror Bright Sky's
 * daily aggregate.
 */
export interface WeatherExpandableForecastDay {
    /** ISO date `yyyy-mm-dd`. */
    readonly date: string;
    /** Daily low (°C). */
    readonly temp_min?: number | null;
    /** Daily high (°C). */
    readonly temp_max?: number | null;
    /** Condition key for the day. */
    readonly condition?: WeatherExpandableConditionKey | string | null;
    /** Icon hint for the day. */
    readonly icon?: WeatherExpandableIconName | string | null;
    /** Probability of precipitation 0-100. */
    readonly precipitation_probability?: number | null;
}

export interface WeatherExpandableStrings {
    /** `aria-label` for the outer card region. */
    readonly title: string;
    /** Accessible label for the horizontally-scrollable forecast strip. */
    readonly forecastLabel: string;
    /** Condition labels (kept short). */
    readonly conditionDry: string;
    readonly conditionFog: string;
    readonly conditionRain: string;
    readonly conditionSleet: string;
    readonly conditionSnow: string;
    readonly conditionHail: string;
    readonly conditionThunderstorm: string;
    /** Shown in place of a missing temperature value. */
    readonly temperaturePlaceholder: string;
    /** Temperature unit suffix (default `°C`). */
    readonly temperatureUnit: string;
    /** Precipitation unit suffix shown in the header chip (default `mm`). */
    readonly precipitationUnit: string;
    /** Wind unit suffix shown in the header chip (default `km/h`). */
    readonly windUnit: string;
    /** Cloud-cover unit suffix shown in the body (default `%`). */
    readonly cloudCoverUnit: string;
    /** Humidity unit suffix shown in the body (default `%`). */
    readonly humidityUnit: string;
    /** Visibility unit suffix shown in the body (default `km`). */
    readonly visibilityUnit: string;
    /** Pressure unit suffix shown in the body (default `hPa`). */
    readonly pressureUnit: string;
    /** Precipitation-probability unit suffix in the forecast strip (default `%`). */
    readonly precipitationProbabilityUnit: string;
    /** Tooltip on the cloud-cover chip. */
    readonly cloudCoverLabel: string;
    /** Tooltip on the humidity chip. */
    readonly humidityLabel: string;
    /** Tooltip on the visibility chip. */
    readonly visibilityLabel: string;
    /** Tooltip on the pressure chip. */
    readonly pressureLabel: string;
    /** `aria-label` for the disclosure when collapsed. */
    readonly expandLabel: string;
    /** `aria-label` for the disclosure when expanded. */
    readonly collapseLabel: string;
    /** Screen-reader dimension label for the header temperature. */
    readonly temperatureLabel: string;
    /** Screen-reader dimension label for the condition text. */
    readonly conditionLabel: string;
    /** Screen-reader dimension label for the header precipitation chip. */
    readonly precipitationLabel: string;
    /** Screen-reader dimension label for the header wind chip. */
    readonly windLabel: string;
    /** Screen-reader dimension label for the forecast rain-probability chip. */
    readonly precipitationProbabilityLabel: string;
}

/**
 * English defaults, matching the rest of the library's default locale
 * (and the sibling `WeatherChip`, so an app rendering both gets a single
 * consistent language out of the box). Apps that ship other locales
 * override individual fields via the `strings` prop.
 */
export const DEFAULT_WEATHER_EXPANDABLE_STRINGS: WeatherExpandableStrings = {
    title: `Weather`,
    forecastLabel: `Forecast`,
    conditionDry: `Dry`,
    conditionFog: `Fog`,
    conditionRain: `Rain`,
    conditionSleet: `Sleet`,
    conditionSnow: `Snow`,
    conditionHail: `Hail`,
    conditionThunderstorm: `Thunderstorm`,
    temperaturePlaceholder: `—`,
    temperatureUnit: `°C`,
    precipitationUnit: `mm`,
    windUnit: `km/h`,
    cloudCoverUnit: `%`,
    humidityUnit: `%`,
    visibilityUnit: `km`,
    pressureUnit: `hPa`,
    precipitationProbabilityUnit: `%`,
    cloudCoverLabel: `Cloud cover`,
    humidityLabel: `Humidity`,
    visibilityLabel: `Visibility`,
    pressureLabel: `Pressure`,
    expandLabel: `Show weather details`,
    collapseLabel: `Hide weather details`,
    precipitationLabel: `Precipitation`,
    windLabel: `Wind`,
    temperatureLabel: `Temperature`,
    conditionLabel: `Condition`,
    precipitationProbabilityLabel: `Chance of precipitation`
};

/**
 * Resolve an icon key to its emoji glyph. Mirrors the omniviv
 * `iconToEmoji` mapping 1:1; unknown values fall back to the
 * thermometer glyph so the layout stays stable.
 */
export const resolveWeatherEmoji = (icon: string | null | undefined): string => {
    switch (icon) {
        case `clear-day`:
            return `☀️`;
        case `clear-night`:
            return `🌙`;
        case `partly-cloudy-day`:
            return `⛅`;
        case `partly-cloudy-night`:
            return `☁️`;
        case `cloudy`:
            return `☁️`;
        case `fog`:
            return `🌫️`;
        case `wind`:
            return `💨`;
        case `rain`:
            return `🌧️`;
        case `sleet`:
            return `🌨️`;
        case `snow`:
            return `❄️`;
        case `hail`:
            return `🌨️`;
        case `thunderstorm`:
            return `⛈️`;
        default:
            return `🌡️`;
    }
};

/**
 * Glyph rendering mode. `emoji` keeps the original colour-rich Unicode
 * glyph (default); `icon` swaps it for a monochrome lucide icon that
 * inherits the surrounding text colour — useful when the surrounding
 * design system insists on a single stroke style.
 */
export type WeatherExpandableGlyphStyle = `emoji` | `icon`;

/**
 * Temperature display unit. The component always receives values in
 * °C (matching the Bright Sky / DWD reference payload); this prop
 * decides how those numbers are formatted at render time. Set globally
 * via `MowsContext.currentTemperatureUnit` or per-instance via the
 * `temperatureUnit` prop.
 */
export type WeatherExpandableTemperatureUnit = `celsius` | `fahrenheit` | `kelvin`;

export const WEATHER_TEMPERATURE_UNITS: ReadonlyArray<WeatherExpandableTemperatureUnit> = [
    `celsius`,
    `fahrenheit`,
    `kelvin`
];

/**
 * Convert a Celsius value to the requested display unit. Returns
 * `null` for non-finite / null input so the caller can fall back to
 * the placeholder.
 */
export const convertCelsiusTo = (
    celsius: number | null | undefined,
    unit: WeatherExpandableTemperatureUnit
): number | null => {
    if (typeof celsius !== `number` || !Number.isFinite(celsius)) return null;
    switch (unit) {
        case `fahrenheit`:
            return celsius * 9 / 5 + 32;
        case `kelvin`:
            return celsius + 273.15;
        case `celsius`:
        default:
            return celsius;
    }
};

/**
 * Suffix shown after the formatted temperature for each unit. Kept as a
 * helper so consumers who derive their own `strings` overrides don't
 * have to duplicate the table.
 */
export const defaultTemperatureUnitSuffix = (
    unit: WeatherExpandableTemperatureUnit
): string => {
    switch (unit) {
        case `fahrenheit`:
            return `°F`;
        case `kelvin`:
            return ` K`;
        case `celsius`:
        default:
            return `°C`;
    }
};

/**
 * Resolve a condition key to its translated label. Unknown / null
 * conditions fall through to the placeholder so the layout is stable.
 */
export const resolveConditionLabel = (
    condition: string | null | undefined,
    strings: WeatherExpandableStrings
): string => {
    switch (condition) {
        case `dry`:
            return strings.conditionDry;
        case `fog`:
            return strings.conditionFog;
        case `rain`:
            return strings.conditionRain;
        case `sleet`:
            return strings.conditionSleet;
        case `snow`:
            return strings.conditionSnow;
        case `hail`:
            return strings.conditionHail;
        case `thunderstorm`:
            return strings.conditionThunderstorm;
        default:
            return condition ?? strings.temperaturePlaceholder;
    }
};
