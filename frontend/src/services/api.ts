/**
 * SURAKSHA-SONIC — API Client Service
 */

const API_BASE = '/api';

export async function fetchHealth() {
  const res = await fetch(`${API_BASE}/health`);
  return res.json();
}

export async function fetchOverview() {
  const res = await fetch(`${API_BASE}/overview`);
  return res.json();
}

export async function fetchMicrophones() {
  const res = await fetch(`${API_BASE}/microphones`);
  return res.json();
}

export async function triggerMicrophoneAction(channelId: string, action: string) {
  const res = await fetch(`${API_BASE}/microphones/${channelId}/action?action=${action}`, { method: 'POST' });
  return res.json();
}

export async function uploadAudioFile(file: File, channel: string = 'MIC-01') {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('channel', channel);
  const res = await fetch(`${API_BASE}/ai/upload`, { method: 'POST', body: formData });
  return res.json();
}

export async function analyzeTDOAPair(micA: string, micB: string, syntheticAzimuth: number = 45.0) {
  const res = await fetch(`${API_BASE}/tdoa/pair-analysis`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mic_a: micA, mic_b: micB, synthetic_azimuth: syntheticAzimuth })
  });
  return res.json();
}

export async function triggerScenario(scenarioId: string) {
  const res = await fetch(`${API_BASE}/simulation/scenario/${scenarioId}`, { method: 'POST' });
  return res.json();
}

export async function fetchAlerts(severity?: string) {
  const url = severity ? `${API_BASE}/alerts?severity=${severity}` : `${API_BASE}/alerts`;
  const res = await fetch(url);
  return res.json();
}

export async function updateAlert(alertId: string, payload: any) {
  const res = await fetch(`${API_BASE}/alerts/${alertId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return res.json();
}

export async function fetchEvents(page: number = 1, category?: string, search?: string) {
  const params = new URLSearchParams({ page: page.toString(), limit: '15' });
  if (category) params.append('category', category);
  if (search) params.append('search', search);
  const res = await fetch(`${API_BASE}/events?${params.toString()}`);
  return res.json();
}

export async function fetchAnalytics(days: number = 7) {
  const res = await fetch(`${API_BASE}/analytics?days=${days}`);
  return res.json();
}

export async function fetchHardwareStatus() {
  const res = await fetch(`${API_BASE}/hardware/status`);
  return res.json();
}
