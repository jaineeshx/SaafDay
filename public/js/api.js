async function getJson(url, options) {
  const response = await fetch(url, options);
  let data;
  try { data = await response.json(); } catch { throw new Error('The server returned an invalid response.'); }
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

export async function searchCities(query, signal) {
  const data = await getJson(`/api/locations?q=${encodeURIComponent(query)}`, { signal });
  if (!Array.isArray(data.locations)) throw new Error('City search returned invalid results.');
  return data.locations;
}

export function fetchAir({ latitude, longitude }, signal) {
  return getJson(`/api/air?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`, { signal });
}

export async function fetchActionOrder(profile, aqi) {
  const data = await getJson('/api/explain', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile, aqi })
  });
  if (!Array.isArray(data.order) || !data.order.every((id) => typeof id === 'string')) {
    throw new Error('AI returned an invalid response. Your standard plan remains available.');
  }
  return data.order;
}
