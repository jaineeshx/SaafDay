/**
 * Domain types shared by the browser and the server.
 *
 * @typedef {'car' | 'motorcycle' | 'transit' | 'walk'} TravelMode
 * @typedef {'morning' | 'afternoon' | 'evening'} TimeOfDay
 *
 * @typedef {object} Profile Household routine entered by the user.
 * @property {TravelMode} mode
 * @property {number} distance One-way trip distance in km.
 * @property {TimeOfDay} time
 * @property {boolean} children
 * @property {boolean} purifier
 * @property {boolean} flexible
 *
 * @typedef {object} ForecastHour
 * @property {number} time Unix time in seconds.
 * @property {number} aqi US AQI.
 *
 * @typedef {object} AirReading Normalized response of `GET /api/air`.
 * @property {number} aqi Current US AQI.
 * @property {number | null} pm25 Current PM2.5 in µg/m³.
 * @property {number} time Model time (Unix seconds).
 * @property {string} timezone IANA time zone of the location.
 * @property {ForecastHour[]} hours Hourly US AQI forecast.
 *
 * @typedef {object} AqiCategory
 * @property {number} max Inclusive upper bound of the band.
 * @property {string} label
 * @property {'good' | 'moderate' | 'sensitive' | 'unhealthy' | 'very-unhealthy' | 'hazardous'} tone
 * @property {string} advice
 *
 * @typedef {'outside' | 'home' | 'travel'} ActionId
 *
 * @typedef {object} ActionContent
 * @property {string} title
 * @property {string} description
 * @property {string} why
 *
 * @typedef {ActionContent & { id: ActionId, category: string, tag: string, alternate: ActionContent }} Action
 *
 * @typedef {object} City
 * @property {string} name
 * @property {string} region
 * @property {string} country
 * @property {number} latitude
 * @property {number} longitude
 *
 * @typedef {object} TripComparison Emissions in kg CO₂e for one trip.
 * @property {number} before
 * @property {number} after
 * @property {number} difference Positive when the alternative emits less.
 */

export {};
