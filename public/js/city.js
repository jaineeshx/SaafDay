export function cityLabel(city) {
  return [...new Set([city.name, city.region, city.country].filter(Boolean))].join(', ');
}

export function validCity(city) {
  return Boolean(city) && typeof city.name === 'string' && city.name.length <= 100 &&
    typeof city.region === 'string' && typeof city.country === 'string' &&
    Number.isFinite(city.latitude) && Math.abs(city.latitude) <= 90 &&
    Number.isFinite(city.longitude) && Math.abs(city.longitude) <= 180;
}
