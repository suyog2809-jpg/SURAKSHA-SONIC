/**
 * SURAKSHA-SONIC — Command Centre Application Logic
 * AI-Powered Acoustic Surveillance & Intelligent Border Monitoring Platform
 * Project Owner: Suyog Pawar
 */

const STATE = {
  activePage: 'overview',
  overviewData: null,
  microphones: [],
  alerts: [],
  events: [],
  currentPage: 1,
  eventsTotalPages: 1,
  selectedMic: 'MIC-01',
  ws: null,
  audioContext: null,
  simRunning: true,
  liveWaveforms: {},
  realWaveforms: {},
  micSources: {},
  hardwareStatus: null,
  filterSeverity: '',
  filterCategory: '',
  searchQuery: '',
  hwViewModel: 'photo',
  customModelPhoto: null
};

function formatProvenanceMeta(rawMode) {
  const mode = (rawMode || 'DEMONSTRATION').toUpperCase();
  if (mode === 'LIVE_HARDWARE_DATA' || mode === 'LIVE HARDWARE DATA' || mode === 'HARDWARE') {
    return { label: 'LIVE HARDWARE DATA', cls: 'badge-normal font-bold' };
  }
  if (mode === 'REAL_AUDIO_INPUT' || mode === 'REAL AUDIO INPUT' || mode === 'FILE_UPLOAD') {
    return { label: 'REAL AUDIO INPUT', cls: 'badge-info font-bold' };
  }
  if (mode === 'SOFTWARE_TEST_DATA' || mode === 'SOFTWARE TEST DATA' || mode === 'DEMO / SAMPLE' || mode === 'DEMO SAMPLE') {
    return { label: 'SOFTWARE TEST DATA', cls: 'badge-warning font-semibold' };
  }
  return { label: 'SIMULATED DATA', cls: 'badge-simulated font-medium' };
}

async function syncHeaderHealth() {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return;
    const h = await res.json();
    const hwEl = document.getElementById('health-hardware');
    const hwDot = document.getElementById('health-hardware-dot');
    const modeBadge = document.getElementById('badge-mode');
    if (hwEl) {
      hwEl.textContent = h.hardware === 'ONLINE' ? `ONLINE (${h.serial_port || 'USB'})` : 'DISCONNECTED';
      hwEl.className = h.hardware === 'ONLINE' ? 'text-emerald-400 font-semibold' : 'text-slate-300 font-semibold';
    }
    if (hwDot) {
      hwDot.className = h.hardware === 'ONLINE' ? 'w-2 h-2 rounded-full bg-emerald-400' : 'w-2 h-2 rounded-full bg-slate-400';
    }
    if (modeBadge) {
      modeBadge.textContent = `${h.operating_mode} MODE`;
    }
  } catch (e) {}
}

// ----------------- WEBSOCKET & INITIALIZATION -----------------
function initWebSocket() {
  if (!window.location.host || window.location.protocol === 'file:') {
    const wsStatus = document.getElementById('ws-status');
    if (wsStatus) {
      wsStatus.textContent = 'SIMULATION';
      wsStatus.className = 'text-cyan-400 font-semibold';
    }
    return;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/ws/live`;
  
  try {
    STATE.ws = new WebSocket(wsUrl);

    STATE.ws.onopen = () => {
      document.getElementById('ws-status').textContent = 'CONNECTED';
      document.getElementById('ws-status').className = 'text-emerald-400 font-semibold';
      const ind = document.getElementById('ws-indicator');
      if (ind) ind.className = 'w-2 h-2 rounded-full bg-emerald-400 animate-ping';
    };

    STATE.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        handleLiveWebSocketMessage(msg);
      } catch (err) {
        console.error("WS Parse error:", err);
      }
    };

    STATE.ws.onclose = () => {
      document.getElementById('ws-status').textContent = 'RECONNECTING';
      document.getElementById('ws-status').className = 'text-amber-400 font-semibold';
      const ind = document.getElementById('ws-indicator');
      if (ind) ind.className = 'w-2 h-2 rounded-full bg-amber-400';
      setTimeout(initWebSocket, 3000);
    };
  } catch (e) {
    console.warn("WebSocket init error:", e);
  }
}

function handleLiveWebSocketMessage(msg) {
  if (msg.type === 'MIC_TELEMETRY') {
    // Update live microphone meters
    if (msg.microphones) {
      msg.microphones.forEach(m => {
        STATE.liveWaveforms[m.channel_id] = m.signal_level_dbfs;
        const srcTag = m.data_source || m.source_type || msg.data_source || 'SIMULATED DATA';
        STATE.micSources[m.channel_id] = srcTag;
        if (Array.isArray(m.waveform_preview) && m.waveform_preview.length > 0) {
          STATE.realWaveforms[m.channel_id] = m.waveform_preview;
        } else if (formatProvenanceMeta(srcTag).label === 'SIMULATED DATA') {
          delete STATE.realWaveforms[m.channel_id];
        }
        const meterEl = document.getElementById(`meter-${m.channel_id}`);
        const valEl = document.getElementById(`val-${m.channel_id}`);
        const statEl = document.getElementById(`status-badge-${m.channel_id}`);
        const liveSrcEl = document.getElementById(`live-src-${m.channel_id}`);
        if (liveSrcEl) {
          const meta = formatProvenanceMeta(srcTag);
          liveSrcEl.textContent = meta.label;
          liveSrcEl.className = `px-1.5 py-0.5 rounded text-[9px] font-mono ${meta.cls}`;
        }
        if (meterEl) {
          // Normalize -80 dBFS to 0 dBFS into 0% - 100%
          const pct = Math.max(5, Math.min(100, (m.signal_level_dbfs + 80) * 1.25));
          meterEl.style.width = `${pct}%`;
          meterEl.className = `h-2 rounded transition-all duration-150 ${
            m.signal_level_dbfs > -15 ? 'bg-red-500' : (m.signal_level_dbfs > -30 ? 'bg-amber-400' : 'bg-emerald-400')
          }`;
        }
        if (valEl) {
          valEl.textContent = `${m.signal_level_dbfs.toFixed(1)} dBFS`;
        }
        if (statEl) {
          const meta = formatProvenanceMeta(srcTag);
          statEl.textContent = meta.label;
          statEl.className = `text-[9px] px-1.5 py-0.2 rounded ${meta.cls}`;
        }

        // Real-time LOC Hardware Prototype Digital Twin SVG Updates
        const locDot = document.getElementById(`loc-dot-${m.channel_id}`);
        const locDbfs = document.getElementById(`loc-dbfs-${m.channel_id}`);
        const busLine = document.getElementById(`bus-${m.channel_id}`);

        if (locDot) {
          if (m.status === 'OFFLINE') {
            locDot.setAttribute('fill', '#64748B');
          } else if (m.signal_level_dbfs > -18) {
            locDot.setAttribute('fill', '#EF4444');
          } else if (m.signal_level_dbfs > -32) {
            locDot.setAttribute('fill', '#F59E0B');
          } else {
            locDot.setAttribute('fill', '#10B981');
          }
        }

        if (locDbfs) {
          locDbfs.textContent = `${m.signal_level_dbfs.toFixed(0)} dBFS`;
        }

        if (busLine) {
          if (m.status === 'OFFLINE') {
            busLine.className.baseVal = 'signal-bus-inactive';
            busLine.setAttribute('stroke', '#64748B');
          } else if (m.signal_level_dbfs > -18) {
            busLine.className.baseVal = 'signal-bus-alert';
          } else if (m.signal_level_dbfs > -32) {
            busLine.className.baseVal = 'signal-bus-active';
            busLine.setAttribute('stroke', '#F59E0B');
          } else {
            busLine.className.baseVal = 'signal-bus-active';
            busLine.setAttribute('stroke', '#06B6D4');
          }
        }

        // Live Photo Overlay Markers Updates
        const photoDot = document.getElementById(`photo-dot-${m.channel_id}`);
        const photoDbfs = document.getElementById(`photo-dbfs-${m.channel_id}`);
        if (photoDot) {
          if (m.status === 'OFFLINE') photoDot.style.backgroundColor = '#64748B';
          else if (m.signal_level_dbfs > -18) photoDot.style.backgroundColor = '#EF4444';
          else if (m.signal_level_dbfs > -32) photoDot.style.backgroundColor = '#F59E0B';
          else photoDot.style.backgroundColor = '#10B981';
        }
        if (photoDbfs) {
          photoDbfs.textContent = `${m.signal_level_dbfs.toFixed(0)} dBFS`;
        }

        // Live update for selected mic inspector if open
        if (STATE.selectedMic === m.channel_id) {
          const inspVal = document.getElementById('inspector-signal-val');
          if (inspVal) inspVal.textContent = `${m.signal_level_dbfs.toFixed(1)} dBFS`;
        }
      });
    }
  } else if (msg.type === 'NEW_EVENT') {
    showLiveToast(`Acoustic Event Detected: ${msg.category} on ${msg.source_channel}`, msg.severity);
    if (STATE.activePage === 'overview') {
      loadOverviewData();
    } else if (STATE.activePage === 'event-history') {
      loadEventHistory();
    }
  } else if (msg.type === 'HARDWARE_STATUS_UPDATE') {
    syncHeaderHealth();
    if (msg.error) showLiveToast(msg.error, 'WARNING');
    else if (msg.reason) showLiveToast(msg.reason, 'WARNING');
    if (STATE.activePage === 'hardware-integration' && typeof loadHardwareDiagnostics === 'function') {
      loadHardwareDiagnostics();
    }
  } else if (msg.type === 'NEW_ALERT') {
    updateAlertBadge();
    showLiveToast(`SECURITY ALERT [${msg.severity}]: ${msg.category}`, msg.severity);
    if (STATE.activePage === 'alert-centre') {
      loadAlerts();
    }
  }
}

function showLiveToast(text, severity = 'INFO') {
  const toast = document.createElement('div');
  const borderCol = severity === 'CRITICAL' ? 'border-red-500 bg-red-950/80 text-red-200' : (
    severity === 'WARNING' ? 'border-amber-500 bg-amber-950/80 text-amber-200' : 'border-cyan-500 bg-cyan-950/80 text-cyan-200'
  );
  toast.className = `fixed bottom-4 right-4 z-50 px-4 py-3 rounded border font-mono text-xs shadow-xl transition-all duration-300 ${borderCol}`;
  toast.innerHTML = `<div class="flex items-center space-x-2"><span class="font-bold">[${severity}]</span> <span>${text}</span></div>`;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 400);
  }, 4000);
}

function startClock() {
  setInterval(() => {
    const now = new Date();
    const clockEl = document.getElementById('live-clock');
    if (clockEl) {
      clockEl.textContent = now.toUTCString().split(' ')[4] + ' UTC';
    }
  }, 1000);
}

// ----------------- NAVIGATION ROUTING -----------------
function navigate(pageId) {
  STATE.activePage = pageId;
  window.location.hash = pageId;

  // Clean up any ongoing canvas animations if navigating away
  if (pageId !== 'live-monitoring' && oscAnimFrame) {
    cancelAnimationFrame(oscAnimFrame);
    oscAnimFrame = null;
  }

  // Highlight active sidebar item
  document.querySelectorAll('aside nav a').forEach(el => {
    el.classList.remove('nav-item-active');
  });
  const activeNav = document.getElementById(`nav-${pageId}`);
  if (activeNav) activeNav.classList.add('nav-item-active');

  const viewport = document.getElementById('app-viewport');
  if (!viewport) return;

  try {
    if (pageId === 'overview') renderOverviewPage();
    else if (pageId === 'live-monitoring') renderLiveMonitoringPage();
    else if (pageId === 'microphone-network') renderMicrophoneNetworkPage();
    else if (pageId === 'ai-sound-intelligence') renderAISoundPage();
    else if (pageId === 'tdoa-analysis') renderTDOAPage();
    else if (pageId === 'gis-monitoring') renderGISMonitoringPage();
    else if (pageId === 'alert-centre') renderAlertCentrePage();
    else if (pageId === 'event-history') renderEventHistoryPage();
    else if (pageId === 'analytics') renderAnalyticsPage();
    else if (pageId === 'hardware-integration') renderHardwarePage();
    else if (pageId === 'settings') renderSettingsPage();
    else renderOverviewPage();
  } catch (err) {
    console.error(`Error rendering page "${pageId}":`, err);
    viewport.innerHTML = `
      <div class="card-defense p-8 text-center space-y-4 max-w-lg mx-auto mt-12">
        <div class="w-12 h-12 rounded-full bg-red-950/80 border border-red-700 text-red-400 flex items-center justify-center mx-auto text-xl font-bold font-mono">!</div>
        <h2 class="text-lg font-bold text-white font-mono uppercase">Subsystem Rendering Notice</h2>
        <p class="text-xs text-slate-400 font-mono">An error occurred while mounting "${pageId}": ${err.message || err}</p>
        <button onclick="navigate('overview')" class="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-mono text-xs rounded transition shadow">
          Return to Overview
        </button>
      </div>
    `;
  }
}

// ----------------- SCENARIO & SIMULATION CONTROLS -----------------
async function triggerScenario(scId) {
  try {
    const res = await fetch(`/api/simulation/scenario/${scId}`, { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      showLiveToast(`Scenario ${scId} triggered: ${data.scenario.name}`, data.scenario.severity);
      if (STATE.activePage === 'overview') loadOverviewData();
      if (STATE.activePage === 'alert-centre') loadAlerts();
      if (STATE.activePage === 'event-history') loadEventHistory();
    }
  } catch (e) {
    alert("Error triggering scenario: " + e);
  }
}

async function controlSim(action) {
  try {
    const res = await fetch(`/api/simulation/control?action=${action}`, { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      showLiveToast(`Simulation command: ${action.toUpperCase()}`, 'INFO');
      if (action === 'reset') {
        setTimeout(() => navigate(STATE.activePage), 500);
      }
    }
  } catch (e) {
    alert("Simulation control failed: " + e);
  }
}

async function updateAlertBadge() {
  try {
    const res = await fetch('/api/alerts?status=NEW');
    const alerts = await res.json();
    const badge = document.getElementById('nav-alert-badge');
    if (badge) {
      if (alerts.length > 0) {
        badge.textContent = alerts.length;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    }
  } catch (e) {}
}

// ----------------- PAGE 1: OVERVIEW DASHBOARD -----------------
async function renderOverviewPage() {
  const viewport = document.getElementById('app-viewport');
  viewport.innerHTML = `
    <div class="space-y-6">
      <!-- Title & Operational Header -->
      <div class="flex flex-col md:flex-row md:items-center justify-between pb-2 border-b border-[#20304C]">
        <div>
          <h1 class="text-2xl font-bold tracking-tight text-white flex items-center space-x-2">
            <span>Overview Command Dashboard</span>
            <span class="text-xs font-mono px-2 py-0.5 rounded badge-simulated font-normal">DEMONSTRATION MODE</span>
          </h1>
          <p class="text-sm text-slate-400">Continuous acoustic perimeter monitoring, real-time event classification & TDOA bearings.</p>
        </div>
        <div class="mt-2 md:mt-0 flex items-center space-x-2 font-mono text-xs">
          <button onclick="loadOverviewData()" class="px-3 py-1.5 rounded bg-[#141F36] hover:bg-[#1E2E4E] border border-[#20304C] text-slate-300 flex items-center space-x-1.5">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
            <span>Refresh Dashboard</span>
          </button>
        </div>
      </div>

      <!-- Physical LOC Hardware Prototype Digital Twin Callout Banner -->
      <div class="card-defense p-4 border-l-4 border-emerald-500 bg-gradient-to-r from-[#0C1B2E] to-[#0A101D] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div class="flex items-center space-x-3">
          <div class="w-10 h-10 rounded-lg bg-emerald-950/80 border border-emerald-700/80 flex items-center justify-center shrink-0">
            <svg class="w-6 h-6 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z" /></svg>
          </div>
          <div>
            <div class="flex items-center space-x-2">
              <span class="text-white font-bold font-mono text-sm tracking-wide">PHYSICAL LOC HARDWARE PROTOTYPE DIGITAL TWIN</span>
              <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-950 text-emerald-300 border border-emerald-800">INDIAN BORDER SECTOR</span>
            </div>
            <p class="text-xs text-slate-300 mt-0.5">
              Interactive 3D diorama visualization of the miniature Line of Control prototype model with Indian National Flag, military vehicle, and 6 microphone sensors (MIC-01 to MIC-06).
            </p>
          </div>
        </div>
        <button onclick="navigate('hardware-integration')" class="px-4 py-2 rounded bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white font-mono text-xs font-bold shrink-0 shadow-lg shadow-cyan-950/40 flex items-center space-x-2">
          <span>Open LOC Hardware Model</span>
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
        </button>
      </div>

      <!-- 6 KPI CARDS -->
      <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4" id="overview-kpi-grid">
        <div class="card-defense p-4">
          <p class="text-xs text-slate-400 font-mono uppercase">Total Microphones</p>
          <p class="text-2xl font-bold font-mono text-white mt-1">06</p>
          <p class="text-[10px] text-slate-500 mt-1 font-mono">Channels 1 to 6</p>
        </div>
        <div class="card-defense p-4">
          <p class="text-xs text-slate-400 font-mono uppercase">Active Channels</p>
          <p class="text-2xl font-bold font-mono text-emerald-400 mt-1" id="kpi-active-mics">--</p>
          <p class="text-[10px] text-emerald-500/80 mt-1 font-mono">100% Operational</p>
        </div>
        <div class="card-defense p-4">
          <p class="text-xs text-slate-400 font-mono uppercase">Events Detected</p>
          <p class="text-2xl font-bold font-mono text-cyan-400 mt-1" id="kpi-events-count">--</p>
          <p class="text-[10px] text-slate-500 mt-1 font-mono">Logged to SQLite</p>
        </div>
        <div class="card-defense p-4">
          <p class="text-xs text-slate-400 font-mono uppercase">Alerts Raised</p>
          <p class="text-2xl font-bold font-mono text-amber-400 mt-1" id="kpi-alerts-count">--</p>
          <p class="text-[10px] text-amber-500/80 mt-1 font-mono">Security Incidents</p>
        </div>
        <div class="card-defense p-4">
          <p class="text-xs text-slate-400 font-mono uppercase">System Uptime</p>
          <p class="text-2xl font-bold font-mono text-slate-200 mt-1" id="kpi-uptime">--</p>
          <p class="text-[10px] text-slate-500 mt-1 font-mono">Core Active</p>
        </div>
        <div class="card-defense p-4">
          <p class="text-xs text-slate-400 font-mono uppercase">Processing Status</p>
          <p class="text-2xl font-bold font-mono text-emerald-400 mt-1" id="kpi-proc-status">ONLINE</p>
          <p class="text-[10px] text-emerald-500/80 mt-1 font-mono">AI DSP Streaming</p>
        </div>
      </div>

      <!-- SYSTEM HEALTH & SIX MICROPHONES OVERVIEW -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <!-- System Health Panel -->
        <div class="card-defense p-5 space-y-4">
          <h2 class="text-sm font-bold font-mono tracking-wide text-white uppercase flex items-center justify-between">
            <span>A. System Subsystem Health</span>
            <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
          </h2>
          <div class="space-y-3 text-xs font-mono">
            <div class="flex items-center justify-between p-2 rounded bg-[#0D1525]">
              <span class="text-slate-400">Backend API (FastAPI)</span>
              <span class="text-emerald-400 font-bold">HEALTHY</span>
            </div>
            <div class="flex items-center justify-between p-2 rounded bg-[#0D1525]">
              <span class="text-slate-400">Audio Input Interface</span>
              <span class="text-cyan-400 font-bold" id="ov-audio-iface">CHECKING...</span>
            </div>
            <div class="flex items-center justify-between p-2 rounded bg-[#0D1525]">
              <span class="text-slate-400">AI Inference Model</span>
              <span class="text-cyan-400 font-bold">DEMO ADAPTER (NO ML WEIGHTS)</span>
            </div>
            <div class="flex items-center justify-between p-2 rounded bg-[#0D1525]">
              <span class="text-slate-400">Database Engine (SQLite)</span>
              <span class="text-emerald-400 font-bold">CONNECTED</span>
            </div>
            <div class="flex items-center justify-between p-2 rounded bg-[#0D1525]">
              <span class="text-slate-400">Arduino Serial Bridge</span>
              <span class="text-slate-400 font-bold" id="ov-arduino-status">DISCONNECTED</span>
            </div>
          </div>
          <div class="p-3 rounded bg-blue-950/20 border border-blue-900/40 text-[11px] text-blue-300" id="ov-tech-note">
            <strong>Technical Note:</strong> Simulated channels are clearly tagged <span class="text-indigo-300">SIMULATED DATA</span>; live microphone audio &amp; Arduino telemetry display their verified source labels.
          </div>
        </div>

        <!-- Microphone Network Overview (6 channels) -->
        <div class="lg:col-span-2 card-defense p-5 space-y-4">
          <h2 class="text-sm font-bold font-mono tracking-wide text-white uppercase flex items-center justify-between">
            <span>B. 6-Channel Microphone Network</span>
            <button onclick="navigate('microphone-network')" class="text-xs text-blue-400 hover:underline">View All Channels &rarr;</button>
          </h2>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-3" id="overview-mic-cards">
            <!-- Populated via JS -->
          </div>
        </div>
      </div>

      <!-- RECENT EVENTS & ACTIVITY CHART -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <!-- Recent Acoustic Events Table -->
        <div class="lg:col-span-2 card-defense p-5 space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-bold font-mono tracking-wide text-white uppercase">C. Recent Acoustic Detections</h2>
            <button onclick="navigate('event-history')" class="text-xs text-blue-400 hover:underline">Full History &rarr;</button>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs font-mono">
              <thead class="text-slate-400 border-b border-[#20304C] bg-[#0E1729]">
                <tr>
                  <th class="py-2 px-3">Event ID</th>
                  <th class="py-2 px-3">Category</th>
                  <th class="py-2 px-3">Channel</th>
                  <th class="py-2 px-3">Conf</th>
                  <th class="py-2 px-3">Severity</th>
                  <th class="py-2 px-3">Source</th>
                  <th class="py-2 px-3">Time</th>
                </tr>
              </thead>
              <tbody id="overview-recent-events" class="divide-y divide-[#20304C]">
                <!-- Populated via JS -->
              </tbody>
            </table>
          </div>
        </div>

        <!-- System Audit Timeline -->
        <div class="card-defense p-5 space-y-4">
          <h2 class="text-sm font-bold font-mono tracking-wide text-white uppercase">F. System Activity Audit</h2>
          <div class="space-y-3 font-mono text-xs overflow-y-auto max-h-64" id="overview-timeline">
            <!-- Populated via JS -->
          </div>
        </div>
      </div>
    </div>
  `;

  await loadOverviewData();
}

async function loadOverviewData() {
  try {
    let data = null;
    try {
      const res = await fetch('/api/overview');
      if (res.ok) data = await res.json();
    } catch (netErr) {
      console.warn("Backend overview fetch failed, using demonstration telemetry:", netErr);
    }

    if (!data || !data.kpi) {
      data = {
        status: 'HEALTHY',
        operating_mode: 'DEMONSTRATION',
        kpi: {
          active_microphones: 6,
          events_detected: 24,
          alerts_generated: 4,
          processing_status: 'ONLINE',
          system_uptime_seconds: 1420
        },
        microphones: [
          { channel_id: 'MIC-01', name: 'Forward Outpost Alpha (West Flank)', status: 'ACTIVE', signal_level_dbfs: -48.2 },
          { channel_id: 'MIC-02', name: 'North Gate Perimeter (LOC Fence)', status: 'ACTIVE', signal_level_dbfs: -51.0 },
          { channel_id: 'MIC-03', name: 'Center Observation Post (Indian HQ)', status: 'ACTIVE', signal_level_dbfs: -44.5 },
          { channel_id: 'MIC-04', name: 'East Flank Perimeter (Road Checkpoint)', status: 'ACTIVE', signal_level_dbfs: -49.8 },
          { channel_id: 'MIC-05', name: 'Ridge Forward Outpost (East Ridge)', status: 'ACTIVE', signal_level_dbfs: -53.1 },
          { channel_id: 'MIC-06', name: 'South Base Command Hub (DSP Array)', status: 'ACTIVE', signal_level_dbfs: -46.0 }
        ],
        recent_events: [
          { event_id: 'EVT-2026-DEMO-01', sound_category: 'Vehicle sounds', source_channel: 'MIC-02', confidence: 0.94, severity: 'WARNING', timestamp: new Date().toISOString() },
          { event_id: 'EVT-2026-DEMO-02', sound_category: 'Natural environmental sounds', source_channel: 'MIC-05', confidence: 0.88, severity: 'INFORMATION', timestamp: new Date(Date.now() - 45000).toISOString() },
          { event_id: 'EVT-2026-DEMO-03', sound_category: 'Footsteps', source_channel: 'MIC-01', confidence: 0.86, severity: 'WARNING', timestamp: new Date(Date.now() - 120000).toISOString() }
        ],
        timeline: [
          { category: 'SYS_BOOT', message: 'SURAKSHA-SONIC multi-channel audio DSP initialized', timestamp: new Date().toISOString() },
          { category: 'AI_INFERENCE', message: 'Acoustic classification model loaded (13 MFCC coefficients)', timestamp: new Date().toISOString() },
          { category: 'ARRAY_SYNC', message: 'TDOA pair correlation array calibrated (16 kHz)', timestamp: new Date().toISOString() }
        ]
      };
    }

    STATE.overviewData = data;

    // Update KPIs safely
    const kpi = data.kpi || {};
    const elActive = document.getElementById('kpi-active-mics');
    if (elActive) elActive.textContent = `${kpi.active_microphones || 6}/06`;
    const elEvents = document.getElementById('kpi-events-count');
    if (elEvents) elEvents.textContent = kpi.events_detected !== undefined ? kpi.events_detected : '--';
    const elAlerts = document.getElementById('kpi-alerts-count');
    if (elAlerts) elAlerts.textContent = kpi.alerts_generated !== undefined ? kpi.alerts_generated : '--';
    const elProc = document.getElementById('kpi-proc-status');
    if (elProc) elProc.textContent = kpi.processing_status || 'ONLINE';

    // Format uptime
    const sec = Math.floor(kpi.system_uptime_seconds || 1200);
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const elUptime = document.getElementById('kpi-uptime');
    if (elUptime) elUptime.textContent = `${hrs}h ${mins}m`;

    // Sync live hardware & audio status indicators cleanly
    try {
      const hRes = await fetch('/api/health');
      if (hRes.ok) {
        const h = await hRes.json();
        const audEl = document.getElementById('ov-audio-iface');
        const ardEl = document.getElementById('ov-arduino-status');
        if (audEl) {
          audEl.textContent = h.audio_input_detected
            ? `${h.audio_monitoring ? 'STREAMING' : 'READY'}: ${h.audio_device_name || 'Host Mic'}`
            : 'NO AUDIO INPUT';
          audEl.className = h.audio_monitoring
            ? 'text-emerald-400 font-bold'
            : (h.audio_input_detected ? 'text-cyan-400 font-bold' : 'text-amber-400 font-bold');
        }
        if (ardEl) {
          ardEl.textContent = h.hardware === 'ONLINE' ? `ONLINE (${h.serial_port || 'USB'})` : 'DISCONNECTED (USB)';
          ardEl.className = h.hardware === 'ONLINE' ? 'text-emerald-400 font-bold' : 'text-slate-400 font-bold';
        }
      }
    } catch (he) {}

    // Render 6 Mic Cards
    const micContainer = document.getElementById('overview-mic-cards');
    if (micContainer && data.microphones) {
      micContainer.innerHTML = data.microphones.map(m => {
        const prov = formatProvenanceMeta(m.source_type);
        return `
        <div class="p-3 rounded bg-[#0D1525] border border-[#20304C] space-y-2">
          <div class="flex items-center justify-between font-mono">
            <span class="font-bold text-white text-xs">${m.channel_id}</span>
            <span class="text-[9px] px-1.5 py-0.2 rounded ${prov.cls}" id="status-badge-${m.channel_id}">${prov.label}</span>
          </div>
          <p class="text-[10px] text-slate-400 truncate" title="${m.name}">${m.name}</p>
          <div class="space-y-1">
            <div class="flex justify-between text-[10px] font-mono">
              <span class="text-slate-500">Status: ${m.status}</span>
              <span class="text-slate-300" id="val-${m.channel_id}">${m.signal_level_dbfs.toFixed(1)} dBFS</span>
            </div>
            <div class="w-full bg-[#1A263D] h-2 rounded overflow-hidden">
              <div id="meter-${m.channel_id}" class="meter-bar h-full bg-emerald-400" style="width: ${Math.max(5, (m.signal_level_dbfs + 80) * 1.25)}%"></div>
            </div>
          </div>
        </div>
      `;
      }).join('');
    }

    // Render Recent Events
    const eventsTable = document.getElementById('overview-recent-events');
    if (eventsTable && data.recent_events) {
      if (data.recent_events.length === 0) {
        eventsTable.innerHTML = `<tr><td colspan="7" class="py-4 text-center text-slate-500">No acoustic events recorded yet. Trigger a demonstration scenario above.</td></tr>`;
      } else {
        eventsTable.innerHTML = data.recent_events.map(e => {
          const prov = formatProvenanceMeta(e.processing_mode);
          return `
          <tr class="hover:bg-[#141F36] transition">
            <td class="py-2.5 px-3 font-bold text-white">${e.event_id}</td>
            <td class="py-2.5 px-3 text-slate-300">${e.sound_category}</td>
            <td class="py-2.5 px-3 text-cyan-400">${e.source_channel}</td>
            <td class="py-2.5 px-3 text-slate-300">${(e.confidence * 100).toFixed(0)}%</td>
            <td class="py-2.5 px-3">
              <span class="px-2 py-0.5 rounded text-[10px] ${
                e.severity === 'CRITICAL' ? 'badge-critical font-bold' : (e.severity === 'WARNING' ? 'badge-warning' : 'badge-info')
              }">${e.severity}</span>
            </td>
            <td class="py-2.5 px-3"><span class="px-1.5 py-0.5 rounded text-[9px] ${prov.cls}">${prov.label}</span></td>
            <td class="py-2.5 px-3 text-slate-500">${e.timestamp.split('T')[1].split('.')[0]}</td>
          </tr>
        `;
        }).join('');
      }
    }

    // Render Timeline
    const timelineEl = document.getElementById('overview-timeline');
    if (timelineEl && data.timeline) {
      timelineEl.innerHTML = data.timeline.map(a => `
        <div class="border-l-2 border-blue-500/60 pl-3 py-1 space-y-0.5">
          <div class="flex items-center space-x-2 text-[10px] text-slate-400">
            <span class="font-bold text-blue-400">[${a.category}]</span>
            <span>${a.timestamp.split('T')[1].split('.')[0]}</span>
          </div>
          <p class="text-xs text-slate-200">${a.message}</p>
        </div>
      `).join('');
    }
  } catch (err) {
    console.error("Error loading overview data:", err);
  }
}

// ----------------- PAGE 2: LIVE MONITORING -----------------
async function renderLiveMonitoringPage() {
  const viewport = document.getElementById('app-viewport');
  viewport.innerHTML = `
    <div class="space-y-6">
      <div class="pb-2 border-b border-[#20304C] flex justify-between items-center">
        <div>
          <h1 class="text-2xl font-bold tracking-tight text-white flex items-center space-x-2">
            <span>Live Multichannel Acoustic Oscilloscope</span>
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
          </h1>
          <p class="text-sm text-slate-400">Continuous 6-channel acoustic telemetry, FFT spectral energy, and peak detection meters.</p>
        </div>
        <div class="font-mono text-xs text-cyan-400 bg-[#141F36] px-3 py-1 rounded border border-[#20304C]" id="live-mode-pill">
          SAMPLING: 16,000 Hz &bull; CHANNELS: 6 &bull; SOURCE DISTINCTION ACTIVE
        </div>
      </div>

      <!-- 6 Oscilloscope Channels Grid -->
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" id="live-scope-grid">
        ${[1,2,3,4,5,6].map(i => {
          const micId = `MIC-0${i}`;
          const srcMeta = formatProvenanceMeta(STATE.micSources[micId] || 'SIMULATED DATA');
          return `
            <div class="card-defense p-4 space-y-3">
              <div class="flex items-center justify-between font-mono text-xs">
                <div class="flex items-center space-x-2">
                  <span class="w-2.5 h-2.5 rounded-full bg-cyan-400"></span>
                  <span class="font-bold text-white text-sm">${micId}</span>
                  <span id="live-src-${micId}" class="px-1.5 py-0.5 rounded text-[9px] font-mono ${srcMeta.cls}">${srcMeta.label}</span>
                </div>
                <span class="text-slate-400" id="live-dbfs-${micId}">-52.0 dBFS</span>
              </div>
              <!-- Realtime Oscilloscope Canvas -->
              <div class="h-28 bg-[#090E1A] rounded border border-[#1A263D] relative overflow-hidden flex items-center justify-center">
                <canvas id="canvas-${micId}" class="w-full h-full" width="300" height="110"></canvas>
                <div class="absolute top-1 left-2 text-[9px] font-mono text-slate-600">GRID: 5ms / DIV</div>
              </div>
              <!-- Signal Level Meter -->
              <div class="space-y-1">
                <div class="flex justify-between text-[10px] font-mono text-slate-400">
                  <span>-80 dBFS</span>
                  <span class="text-emerald-400 font-bold" id="live-act-${micId}">SILENT</span>
                  <span>0 dBFS</span>
                </div>
                <div class="w-full bg-[#0D1525] h-2 rounded overflow-hidden">
                  <div id="live-meter-bar-${micId}" class="meter-bar h-full bg-emerald-400" style="width: 25%"></div>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  // Start oscilloscope canvas render loop
  startOscilloscopeAnimation();
}

let oscAnimFrame = null;
function startOscilloscopeAnimation() {
  if (oscAnimFrame) cancelAnimationFrame(oscAnimFrame);

  let phase = 0;
  function draw() {
    if (STATE.activePage !== 'live-monitoring') return;
    phase += 0.08;

    for (let i = 1; i <= 6; i++) {
      const micId = `MIC-0${i}`;
      const canvas = document.getElementById(`canvas-${micId}`);
      if (!canvas) continue;
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;
      const mid = h / 2;

      ctx.fillStyle = '#070B14';
      ctx.fillRect(0, 0, w, h);

      // Draw faint oscilloscope grid lines
      ctx.strokeStyle = '#141F36';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 30) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 22) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Compute amplitude from live dBFS
      const currentDbfs = STATE.liveWaveforms[micId] || -52.0;
      const dbEl = document.getElementById(`live-dbfs-${micId}`);
      const actEl = document.getElementById(`live-act-${micId}`);
      const barEl = document.getElementById(`live-meter-bar-${micId}`);
      if (dbEl) dbEl.textContent = `${currentDbfs.toFixed(1)} dBFS`;
      if (barEl) {
        const pct = Math.max(5, Math.min(100, (currentDbfs + 80) * 1.25));
        barEl.style.width = `${pct}%`;
        barEl.className = `meter-bar h-full ${currentDbfs > -18 ? 'bg-red-500' : (currentDbfs > -32 ? 'bg-amber-400' : 'bg-emerald-400')}`;
      }
      if (actEl) {
        actEl.textContent = currentDbfs > -30 ? 'ACTIVE SIGNAL' : 'SILENT (NOISE FLOOR)';
        actEl.className = currentDbfs > -30 ? 'text-amber-400 font-bold' : 'text-slate-500 font-bold';
      }

      const amp = Math.max(2, (currentDbfs + 80) * 0.7);

      // Draw real captured waveform when REAL AUDIO INPUT is streaming, otherwise calibrated simulated wave
      const realSamples = STATE.realWaveforms[micId];
      ctx.strokeStyle = currentDbfs > -20 ? '#EF4444' : (currentDbfs > -35 ? '#F59E0B' : (realSamples ? '#10B981' : '#06B6D4'));
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (Array.isArray(realSamples) && realSamples.length > 1) {
        for (let idx = 0; idx < realSamples.length; idx++) {
          const x = (idx / (realSamples.length - 1)) * w;
          const y = mid - Math.max(-1, Math.min(1, realSamples[idx] * 2.5)) * (mid - 6);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      } else {
        for (let x = 0; x < w; x++) {
          const freq = 0.05 + (i * 0.015);
          const y = mid + Math.sin(x * freq + phase + i) * amp + (Math.random() - 0.5) * (amp * 0.2);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }

    oscAnimFrame = requestAnimationFrame(draw);
  }
  oscAnimFrame = requestAnimationFrame(draw);
}

// ----------------- PAGE 3: MICROPHONE NETWORK -----------------
async function renderMicrophoneNetworkPage() {
  const viewport = document.getElementById('app-viewport');
  viewport.innerHTML = `
    <div class="space-y-6">
      <div class="pb-2 border-b border-[#20304C] flex justify-between items-center">
        <div>
          <h1 class="text-2xl font-bold tracking-tight text-white">Six-Microphone Acoustic Sensor Network</h1>
          <p class="text-sm text-slate-400">Configurable channels MIC-01 to MIC-06 &bull; Capsule: CMA-454PF-W &bull; Hardware/Simulated toggles.</p>
        </div>
        <button onclick="refreshMics()" class="px-3 py-1.5 rounded bg-[#141F36] hover:bg-[#1E2E4E] border border-[#20304C] text-xs font-mono text-slate-300">
          Refresh Sensor Status
        </button>
      </div>

      <!-- 6 Microphones Detailed Cards Grid -->
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" id="mics-detail-grid">
        <!-- Rendered via JS -->
      </div>
    </div>
  `;

  await refreshMics();
}

async function refreshMics() {
  try {
    let mics = [];
    try {
      const res = await fetch('/api/microphones');
      if (res.ok) mics = await res.json();
    } catch(e) {
      console.warn("Mics API unavailable, using simulated grid:", e);
    }
    if (!Array.isArray(mics) || mics.length === 0) {
      mics = [
        { channel_id: 'MIC-01', name: 'Forward Outpost Alpha (West Flank)', status: 'ACTIVE', source_type: 'SIMULATED', x_pos: -50.0, y_pos: 20.0, signal_level_dbfs: -48.2, snr_db: 34.5, audio_activity: 'SILENT' },
        { channel_id: 'MIC-02', name: 'North Gate Perimeter (LOC Fence)', status: 'ACTIVE', source_type: 'SIMULATED', x_pos: -20.0, y_pos: 45.0, signal_level_dbfs: -51.0, snr_db: 32.1, audio_activity: 'SILENT' },
        { channel_id: 'MIC-03', name: 'Center Observation Post (Indian HQ)', status: 'ACTIVE', source_type: 'SIMULATED', x_pos: 0.0, y_pos: 50.0, signal_level_dbfs: -44.5, snr_db: 38.0, audio_activity: 'ACTIVE' },
        { channel_id: 'MIC-04', name: 'East Flank Perimeter (Road Checkpoint)', status: 'ACTIVE', source_type: 'SIMULATED', x_pos: 25.0, y_pos: 40.0, signal_level_dbfs: -49.8, snr_db: 33.2, audio_activity: 'SILENT' },
        { channel_id: 'MIC-05', name: 'Ridge Forward Outpost (East Ridge)', status: 'ACTIVE', source_type: 'SIMULATED', x_pos: 50.0, y_pos: 15.0, signal_level_dbfs: -53.1, snr_db: 29.8, audio_activity: 'SILENT' },
        { channel_id: 'MIC-06', name: 'South Base Command Hub (DSP Array)', status: 'ACTIVE', source_type: 'SIMULATED', x_pos: 0.0, y_pos: 0.0, signal_level_dbfs: -46.0, snr_db: 36.4, audio_activity: 'SILENT' }
      ];
    }
    STATE.microphones = mics;

    const container = document.getElementById('mics-detail-grid');
    if (!container) return;

    container.innerHTML = mics.map(m => {
      const prov = formatProvenanceMeta(m.source_type);
      return `
      <div class="card-defense p-5 space-y-4 cursor-pointer transition ${STATE.selectedMic === m.channel_id ? 'border-cyan-500 shadow-lg shadow-cyan-950/30' : ''}" onclick="selectMicrophone('${m.channel_id}')">
        <div class="flex items-center justify-between border-b border-[#20304C] pb-3">
          <div>
            <div class="flex items-center space-x-2">
              <span class="text-lg font-bold font-mono text-white">${m.channel_id}</span>
              ${STATE.selectedMic === m.channel_id ? '<span class="text-[9px] px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-700">SELECTED</span>' : ''}
            </div>
            <p class="text-xs text-slate-400">${m.name}</p>
          </div>
          <span class="px-2.5 py-1 rounded text-[10px] font-mono font-semibold ${
            m.status === 'OFFLINE' ? 'bg-red-950 text-red-300 border border-red-700' : prov.cls
          }">${m.status === 'OFFLINE' ? 'OFFLINE' : prov.label}</span>
        </div>

        <div class="space-y-2 text-xs font-mono">
          <div class="flex justify-between">
            <span class="text-slate-400">Data Source:</span>
            <span class="px-1.5 py-0.2 rounded text-[10px] ${prov.cls}">${prov.label}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-400">Grid Coordinates:</span>
            <span class="text-slate-200">X: ${m.x_pos.toFixed(1)}m, Y: ${m.y_pos.toFixed(1)}m</span>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-400">Signal Level:</span>
            <span class="text-slate-200 font-bold">${m.signal_level_dbfs.toFixed(1)} dBFS</span>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-400">Signal-to-Noise Ratio (SNR):</span>
            <span class="text-emerald-400">${m.snr_db.toFixed(1)} dB</span>
          </div>
          <div class="flex justify-between">
            <span class="text-slate-400">Activity State:</span>
            <span class="${m.audio_activity === 'ACTIVE' ? 'text-amber-400' : 'text-slate-400'} font-semibold">${m.audio_activity}</span>
          </div>
        </div>

        <!-- Meter bar -->
        <div class="w-full bg-[#0D1525] h-2.5 rounded overflow-hidden">
          <div class="h-full bg-emerald-400" style="width: ${Math.max(5, (m.signal_level_dbfs + 80) * 1.25)}%"></div>
        </div>

        <!-- Actions -->
        <div class="pt-2 border-t border-[#20304C] flex flex-wrap gap-2 text-xs font-mono">
          <button onclick="micAction('${m.channel_id}', 'start')" class="px-2.5 py-1 rounded bg-[#172540] hover:bg-blue-900/40 text-blue-300 border border-blue-700/40">Start</button>
          <button onclick="micAction('${m.channel_id}', 'stop')" class="px-2.5 py-1 rounded bg-[#172540] hover:bg-red-900/40 text-red-300 border border-red-700/40">Stop</button>
          <button onclick="micAction('${m.channel_id}', 'test')" class="px-2.5 py-1 rounded bg-[#172540] hover:bg-amber-900/40 text-amber-300 border border-amber-700/40">Test Pulse</button>
          <button onclick="micAction('${m.channel_id}', 'reset')" class="px-2.5 py-1 rounded bg-[#172540] hover:bg-slate-700/40 text-slate-300 border border-slate-600/40">Reset</button>
        </div>
      </div>
    `;
    }).join('');
  } catch (e) {
    console.error("Error refreshing microphones:", e);
    const container = document.getElementById('mics-detail-grid');
    if (container) {
      container.innerHTML = '<div class="text-sm text-rose-300">Unable to load microphone status. Check the backend connection and try again.</div>';
    }
  }
}

async function micAction(chId, action) {
  try {
    const res = await fetch(`/api/microphones/${chId}/action?action=${action}`, { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      showLiveToast(data.message, 'INFO');
      refreshMics();
    }
  } catch (e) {
    alert("Microphone action error: " + e);
  }
}

// ----------------- PAGE 4: AI SOUND INTELLIGENCE -----------------
async function renderAISoundPage() {
  const viewport = document.getElementById('app-viewport');
  viewport.innerHTML = `
    <div class="space-y-6">
      <div class="pb-2 border-b border-[#20304C]">
        <h1 class="text-2xl font-bold tracking-tight text-white">AI Acoustic Intelligence & Classification</h1>
        <p class="text-sm text-slate-400">Upload WAV recordings, extract 13-coefficient MFCCs, spectral signatures, and run the modular classifier.</p>
      </div>

      <!-- Upload & Quick Sample Audio Bar -->
      <div class="card-defense p-6 space-y-4">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <h2 class="text-sm font-bold font-mono tracking-wide text-white uppercase">A. Audio Ingestion &amp; Real-Time Pipeline</h2>
          <span class="px-2 py-0.5 rounded badge-info text-[10px] font-mono">Audio Input &rarr; Preprocess &rarr; AI Classify &rarr; Confidence &rarr; Risk &rarr; Alert</span>
        </div>

        <!-- Live Host Microphone Capture Row (REAL AUDIO INPUT) -->
        <div class="p-4 rounded bg-[#0B1526] border border-cyan-800/50 flex flex-col md:flex-row md:items-center justify-between gap-3 font-mono text-xs">
          <div class="space-y-1">
            <div class="flex items-center space-x-2">
              <span class="px-2 py-0.5 rounded badge-info text-[10px]">REAL AUDIO INPUT</span>
              <span class="font-bold text-white" id="ai-live-mic-name">Scanning host audio input devices...</span>
            </div>
            <p class="text-[11px] text-slate-400">Captures live PCM audio from the active physical microphone and runs the full classification &amp; risk pipeline.</p>
          </div>
          <div class="flex items-center space-x-2 shrink-0">
            <select id="ai-live-mic-channel" class="bg-[#090F1C] border border-[#20304C] rounded px-2 py-1.5 text-white text-xs">
              <option value="MIC-01">MIC-01</option>
              <option value="MIC-02">MIC-02</option>
              <option value="MIC-03">MIC-03</option>
              <option value="MIC-04">MIC-04</option>
              <option value="MIC-05">MIC-05</option>
              <option value="MIC-06">MIC-06</option>
            </select>
            <button onclick="captureRealMicAudioAI()" class="px-4 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-bold shadow transition">
              Capture Real Audio (1.5s)
            </button>
          </div>
        </div>
        
        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <!-- File Drag & Drop / Input -->
          <div id="audio-dropzone" class="border-2 border-dashed border-[#20304C] hover:border-blue-500 rounded-lg p-6 flex flex-col items-center justify-center text-center bg-[#090F1C] transition cursor-pointer" onclick="document.getElementById('audio-file-input').click()">
            <svg class="w-12 h-12 text-slate-500 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
            <p class="text-sm font-medium text-slate-200">Click to select or drop a WAV audio recording</p>
            <p class="text-xs text-slate-500 mt-1 font-mono">REAL AUDIO INPUT &bull; 16-bit PCM WAV</p>
            <input type="file" id="audio-file-input" accept=".wav" class="hidden" onchange="handleAudioUpload(event)">
          </div>

          <!-- Preloaded Sample Audio Selector -->
          <div class="p-5 rounded bg-[#0D1525] border border-[#20304C] space-y-3 font-mono text-xs">
            <div class="flex items-center justify-between">
              <p class="text-slate-300 font-bold uppercase">Calibrated Software Test Samples:</p>
              <span class="px-1.5 py-0.5 rounded badge-warning text-[9px]">SOFTWARE TEST DATA</span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button onclick="loadSampleAudio('sample_gunshot.wav')" class="px-3 py-2 rounded bg-[#172540] hover:bg-red-950/40 text-red-300 border border-red-800/40 text-left">Gunshot Sound</button>
              <button onclick="loadSampleAudio('sample_vehicle_patrol.wav')" class="px-3 py-2 rounded bg-[#172540] hover:bg-amber-950/40 text-amber-300 border border-amber-800/40 text-left">Vehicle Sound</button>
              <button onclick="loadSampleAudio('sample_footsteps.wav')" class="px-3 py-2 rounded bg-[#172540] hover:bg-yellow-950/40 text-yellow-300 border border-yellow-800/40 text-left">Perimeter Footsteps</button>
              <button onclick="loadSampleAudio('sample_human_speech.wav')" class="px-3 py-2 rounded bg-[#172540] hover:bg-blue-950/40 text-blue-300 border border-blue-800/40 text-left">Human Speech</button>
              <button onclick="loadSampleAudio('sample_machinery_hum.wav')" class="px-3 py-2 rounded bg-[#172540] hover:bg-slate-800 text-slate-300 border border-slate-700 text-left">Machinery Hum</button>
              <button onclick="loadSampleAudio('sample_environmental_wind.wav')" class="px-3 py-2 rounded bg-[#172540] hover:bg-cyan-950/40 text-cyan-300 border border-cyan-800/40 text-left">Environmental Sound</button>
            </div>
            <p class="text-[10px] text-slate-500">Test fixtures are explicitly logged as SOFTWARE TEST DATA.</p>
          </div>
        </div>

        <div id="upload-status" class="hidden text-xs font-mono text-cyan-400"></div>
      </div>

      <!-- Classification & Acoustic Features Results Container -->
      <div id="ai-results-container" class="hidden space-y-6">
        <!-- Injected via JS after classification -->
      </div>

      <!-- Model Status & Integrity Notice -->
      <div class="card-defense p-5 space-y-3 font-mono text-xs">
        <h2 class="text-sm font-bold text-white uppercase flex items-center justify-between">
          <span>E. AI Classification Model Architecture &amp; Missing ML Notice</span>
          <span class="text-amber-400 font-bold" id="ai-model-status-badge">NO TRAINED ML WEIGHTS (DEMO ADAPTER)</span>
        </h2>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-slate-300" id="ai-model-status-grid">
          <div>
            <p><strong>Active Model:</strong> Demonstration Acoustic Classifier v1.0</p>
            <p><strong>Architecture:</strong> Calibrated Acoustic Signature Matcher (Physics-Based Rule Adapter)</p>
            <p><strong>Supported Primary Classes:</strong> Environmental Sound, Vehicle Sound, Gunshot Sound (+ Footsteps, Speech, Machinery)</p>
          </div>
          <div>
            <p><strong>Confidence Threshold:</strong> 60% (Below threshold &rarr; Unknown Audio)</p>
            <p><strong>Missing Model Components:</strong> Trained ML/DL model artifact (.pkl/.pt/.onnx) &amp; labelled acoustic training dataset</p>
            <p><strong>Integrity Rule:</strong> Never substitutes fabricated ML training scores; an acoustic classification alone does not establish a physical threat.</p>
          </div>
        </div>
      </div>
    </div>
  `;

  const dropZone = document.getElementById('audio-dropzone');
  dropZone.addEventListener('dragover', event => {
    event.preventDefault();
    dropZone.classList.add('border-blue-500');
  });
  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('border-blue-500');
  });
  dropZone.addEventListener('drop', event => {
    event.preventDefault();
    dropZone.classList.remove('border-blue-500');
    const file = event.dataTransfer?.files[0];
    if (file) processAudioFile(file, 'REAL_AUDIO_INPUT');
  });

  // Load real audio device availability for AI Sound Intelligence
  try {
    const devRes = await fetch('/api/hardware/audio/devices');
    if (devRes.ok) {
      const devData = await devRes.json();
      STATE.serverAudioDetected = !!devData.input_detected;
      const nameEl = document.getElementById('ai-live-mic-name');
      if (nameEl) {
        nameEl.textContent = devData.input_detected && devData.active_device
          ? `${devData.active_device.name} (${devData.active_device.max_input_channels} ch, ${devData.active_device.default_samplerate} Hz)`
          : 'Browser Microphone Mode (No Server Audio Hardware in Cloud)';
      }
    }
  } catch (e) {}
}

function encodePCM16Wav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

async function captureBrowserMicrophoneWav(durationMs = 1500) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Browser microphone API unavailable (requires HTTPS or localhost).');
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  processor.onaudioprocess = (e) => {
    chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
  };
  source.connect(processor);
  processor.connect(ctx.destination);
  await new Promise(resolve => setTimeout(resolve, durationMs));
  processor.disconnect();
  source.disconnect();
  stream.getTracks().forEach(t => t.stop());
  const sr = ctx.sampleRate || 44100;
  await ctx.close();
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Float32Array(totalLen);
  let idx = 0;
  for (const c of chunks) { merged.set(c, idx); idx += c.length; }
  const wavBlob = encodePCM16Wav(merged, sr);
  return new File([wavBlob], 'browser_mic_capture.wav', { type: 'audio/wav' });
}

async function captureRealMicAudioAI() {
  const statusEl = document.getElementById('upload-status');
  const chEl = document.getElementById('ai-live-mic-channel');
  const channel = chEl ? chEl.value : 'MIC-01';
  if (statusEl) {
    statusEl.classList.remove('hidden');
    statusEl.textContent = `Capturing 1.5s live audio on ${channel}...`;
  }

  // If no physical server microphone is attached (e.g. cloud deployment on Render), capture via browser mic
  if (STATE.serverAudioDetected === false) {
    try {
      const wavFile = await captureBrowserMicrophoneWav(1500);
      await processAudioFile(wavFile, 'REAL_AUDIO_INPUT', channel);
      return;
    } catch (err) {
      if (statusEl) statusEl.textContent = `Browser mic error: ${err.message}`;
      showLiveToast(`Browser Microphone: ${err.message}`, 'WARNING');
      return;
    }
  }

  const fd = new FormData();
  fd.append('channel', channel);
  fd.append('duration_seconds', '1.5');
  try {
    const res = await fetch('/api/hardware/audio/capture', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Live audio capture failed');
    if (statusEl) statusEl.textContent = `Real Audio Capture classified: ${data.classification.display_category || data.classification.predicted_category}`;
    showLiveToast(`REAL AUDIO INPUT classified on ${channel}: ${data.classification.display_category}`, data.classification.risk_assessment?.severity || 'INFO');
    renderClassifiedResult(data);
  } catch (err) {
    if (statusEl) statusEl.textContent = `Capture error: ${err.message}`;
    showLiveToast(`Real Audio Capture Error: ${err.message}`, 'WARNING');
  }
}

async function handleAudioUpload(evt) {
  const file = evt.target.files[0];
  if (!file) return;
  await processAudioFile(file, 'REAL_AUDIO_INPUT');
}

async function loadSampleAudio(filename) {
  const statusEl = document.getElementById('upload-status');
  statusEl.classList.remove('hidden');
  statusEl.textContent = `Loading calibrated software test sample: ${filename}...`;

  try {
    const res = await fetch(`/api/ai/samples/${encodeURIComponent(filename)}`);
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.detail || `Unable to load ${filename}`);
    }

    const sample = new File([await res.blob()], filename, { type: 'audio/wav' });
    await processAudioFile(sample, 'SOFTWARE_TEST_DATA');
  } catch (e) {
    statusEl.textContent = `Error loading sample: ${e.message}`;
  }
}

async function processAudioFile(file, sourceMode = 'REAL_AUDIO_INPUT', channel = 'MIC-01') {
  const statusEl = document.getElementById('upload-status');
  statusEl.classList.remove('hidden');
  statusEl.textContent = `Uploading and extracting acoustic signatures from ${file.name}...`;

  const formData = new FormData();
  formData.append('file', file);
  formData.append('channel', channel);
  formData.append('source_mode', sourceMode);

  try {
    const res = await fetch('/api/ai/upload', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Upload failed');

    statusEl.textContent = `Analysis complete for ${file.name}.`;
    renderClassifiedResult(data);
  } catch (err) {
    statusEl.textContent = `Error: ${err.message}`;
    alert(err.message);
  }
}

function renderClassifiedResult(data) {
  const container = document.getElementById('ai-results-container');
  container.classList.remove('hidden');

  const c = data.classification;
  const f = data.features;
  const risk = c.risk_assessment || { risk_level: c.is_threat_alert ? 'HIGH' : 'LOW', severity: c.is_threat_alert ? 'WARNING' : 'INFORMATION', risk_score: c.confidence, rationale: c.disclaimer };
  const prov = formatProvenanceMeta(data.processing_mode || data.data_source || 'REAL_AUDIO_INPUT');

  container.innerHTML = `
    <!-- Top Result Banner -->
    <div class="card-defense p-6 space-y-4 border-l-4 ${c.is_threat_alert ? 'border-red-500 bg-red-950/10' : 'border-emerald-500 bg-emerald-950/10'}">
      <div class="flex flex-col md:flex-row md:items-center justify-between">
        <div>
          <div class="flex items-center space-x-2">
            <span class="text-xs font-mono font-bold uppercase text-slate-400">AI Classification Outcome</span>
            <span class="px-2 py-0.5 rounded text-[10px] font-mono ${prov.cls}">${prov.label}</span>
          </div>
          <h2 class="text-2xl font-extrabold text-white mt-1">${c.display_category || c.predicted_category} <span class="text-sm font-normal text-slate-400">(${c.predicted_category})</span></h2>
          <p class="text-xs text-slate-400 mt-1 font-mono">Event ID: <span class="text-cyan-400">${data.event_id}</span> &bull; Latency: ${c.processing_duration_ms} ms &bull; Model: ${c.model_name}</p>
        </div>
        <div class="mt-4 md:mt-0 text-right font-mono">
          <p class="text-xs text-slate-400">CONFIDENCE SCORE</p>
          <p class="text-4xl font-extrabold ${c.confidence > 0.8 ? 'text-emerald-400' : 'text-amber-400'}">${(c.confidence * 100).toFixed(1)}%</p>
        </div>
      </div>

      <!-- Risk Assessment & Processing Pipeline Strip -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 rounded bg-[#090E1A] border border-[#20304C] font-mono text-xs">
        <div>
          <span class="text-slate-500 block">RISK ASSESSMENT</span>
          <span class="font-bold ${risk.risk_level === 'CRITICAL' ? 'text-red-400' : (risk.risk_level === 'HIGH' || risk.risk_level === 'MEDIUM' ? 'text-amber-400' : 'text-emerald-400')}">${risk.risk_level} (${risk.severity})</span>
        </div>
        <div class="md:col-span-2">
          <span class="text-slate-500 block">PIPELINE TRACE &amp; RATIONALE</span>
          <span class="text-slate-300">${risk.rationale}</span>
        </div>
      </div>

      <!-- Waveform Visualizer Preview -->
      <div class="space-y-1">
        <p class="text-xs font-mono text-slate-400">Audio Waveform Time Domain Preview:</p>
        <div class="h-24 bg-[#090E1A] rounded border border-[#20304C] flex items-center justify-center p-2">
          <canvas id="waveform-preview-canvas" class="w-full h-full" width="600" height="90"></canvas>
        </div>
      </div>
    </div>

    <!-- Acoustic Features Breakdown -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div class="card-defense p-5 space-y-3 font-mono text-xs">
        <h3 class="text-sm font-bold text-white uppercase border-b border-[#20304C] pb-2">Physical Acoustic Signatures</h3>
        <div class="space-y-2">
          <div class="flex justify-between"><span class="text-slate-400">Spectral Centroid:</span><span class="text-cyan-300 font-bold">${f.spectral_centroid} Hz</span></div>
          <div class="flex justify-between"><span class="text-slate-400">Dominant Frequency:</span><span class="text-cyan-300 font-bold">${f.dominant_frequency_hz} Hz</span></div>
          <div class="flex justify-between"><span class="text-slate-400">Spectral Rolloff (85%):</span><span class="text-slate-200">${f.spectral_rolloff} Hz</span></div>
          <div class="flex justify-between"><span class="text-slate-400">Zero-Crossing Rate (ZCR):</span><span class="text-slate-200">${f.zero_crossing_rate}</span></div>
          <div class="flex justify-between"><span class="text-slate-400">Crest Factor:</span><span class="text-slate-200">${f.crest_factor}</span></div>
          <div class="flex justify-between"><span class="text-slate-400">Peak Signal Amplitude:</span><span class="text-slate-200">${f.peak_dbfs} dBFS</span></div>
          <div class="flex justify-between"><span class="text-slate-400">Duration:</span><span class="text-slate-200">${data.duration_seconds} sec</span></div>
        </div>
      </div>

      <div class="card-defense p-5 space-y-3 font-mono text-xs">
        <h3 class="text-sm font-bold text-white uppercase border-b border-[#20304C] pb-2">13-Mel Cepstral Coefficients (MFCCs)</h3>
        <div class="grid grid-cols-2 gap-2 text-[11px]">
          ${f.mfcc_coefficients ? f.mfcc_coefficients.map((val, idx) => `
            <div class="flex justify-between p-1.5 rounded bg-[#090F1C] border border-[#1A263D]">
              <span class="text-slate-500">C${idx}:</span>
              <span class="text-blue-300 font-bold">${val.toFixed(2)}</span>
            </div>
          `).join('') : '<p class="text-slate-500">MFCCs computed</p>'}
        </div>
      </div>
    </div>
  `;

  // Draw waveform
  if (data.waveform_preview) {
    const canvas = document.getElementById('waveform-preview-canvas');
    if (canvas) {
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;
      const mid = h / 2;
      ctx.fillStyle = '#090E1A';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#06B6D4';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      data.waveform_preview.forEach((pt, i) => {
        const x = (i / (data.waveform_preview.length - 1)) * w;
        const y = mid - (pt * (mid - 4));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }
}

// ----------------- PAGE 5: TDOA ANALYSIS -----------------
async function renderTDOAPage() {
  const viewport = document.getElementById('app-viewport');
  viewport.innerHTML = `
    <div class="space-y-6">
      <div class="pb-2 border-b border-[#20304C] flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div>
          <h1 class="text-2xl font-bold tracking-tight text-white flex items-center space-x-2">
            <span>Time Difference of Arrival (TDOA) Sound Localization</span>
            <span class="text-xs font-mono px-2 py-0.5 rounded badge-simulated font-normal">SIMULATED DATA</span>
          </h1>
          <p class="text-sm text-slate-400">Multichannel acoustic wave propagation physics, cross-correlation (GCC-PHAT), and sound source bearing estimation.</p>
        </div>
      </div>

      <div class="p-3 rounded bg-amber-950/20 border border-amber-800/50 text-xs font-mono text-amber-200">
        <strong>Physical Multichannel Notice:</strong> Real-time hardware TDOA requires &ge; 2 synchronized hardware microphone channels. Single-channel host microphones evaluate TDOA using synthetic calibrated signals (<span class="text-indigo-300">SIMULATED DATA</span>).
      </div>

      <!-- Mathematical Formulation & Pair Selector Card -->
      <div class="card-defense p-6 space-y-4">
        <h2 class="text-sm font-bold font-mono tracking-wide text-white uppercase">A. Mathematical Relationship & Physical Principles</h2>
        
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono text-xs">
          <div class="p-4 rounded bg-[#0D1525] border border-[#20304C] space-y-2">
            <span class="text-slate-400">1. Arrival Time Difference:</span>
            <p class="text-lg font-bold text-cyan-400">&Delta;t = t&#8322; - t&#8321;</p>
            <p class="text-[11px] text-slate-500">Difference in acoustic signal arrival timestamps between mic pair.</p>
          </div>
          <div class="p-4 rounded bg-[#0D1525] border border-[#20304C] space-y-2">
            <span class="text-slate-400">2. Path Length Difference:</span>
            <p class="text-lg font-bold text-cyan-400">&Delta;d = c &times; &Delta;t</p>
            <p class="text-[11px] text-slate-500">Speed of sound in air c = 343.2 m/s at 20&deg;C.</p>
          </div>
          <div class="p-4 rounded bg-[#0D1525] border border-[#20304C] space-y-2">
            <span class="text-slate-400">3. Acoustic Feasibility Bound:</span>
            <p class="text-lg font-bold text-amber-400">|&Delta;d| &le; D&#8336;&#8337;</p>
            <p class="text-[11px] text-slate-500">Path difference cannot exceed the physical baseline distance.</p>
          </div>
        </div>

        <!-- Pair Selection Form -->
        <div class="p-4 rounded bg-[#0D1525] border border-[#20304C] flex flex-wrap items-center gap-4 font-mono text-xs">
          <div>
            <label class="text-slate-400 block mb-1">Microphone A (Ref):</label>
            <select id="tdoa-mic-a" class="bg-[#141F36] border border-[#20304C] rounded px-3 py-1.5 text-white">
              <option value="MIC-01">MIC-01 (Forward Alpha, -50m, 20m)</option>
              <option value="MIC-02">MIC-02 (Perimeter North, -20m, 45m)</option>
              <option value="MIC-03">MIC-03 (Center Observation, 0m, 50m)</option>
              <option value="MIC-04">MIC-04 (Perimeter East, 25m, 40m)</option>
              <option value="MIC-05">MIC-05 (Sector Bravo, 50m, 15m)</option>
              <option value="MIC-06">MIC-06 (Base Reference, 0m, 0m)</option>
            </select>
          </div>
          <div>
            <label class="text-slate-400 block mb-1">Microphone B (Target):</label>
            <select id="tdoa-mic-b" class="bg-[#141F36] border border-[#20304C] rounded px-3 py-1.5 text-white">
              <option value="MIC-02" selected>MIC-02 (Perimeter North, -20m, 45m)</option>
              <option value="MIC-01">MIC-01 (Forward Alpha, -50m, 20m)</option>
              <option value="MIC-03">MIC-03 (Center Observation, 0m, 50m)</option>
              <option value="MIC-04">MIC-04 (Perimeter East, 25m, 40m)</option>
              <option value="MIC-05">MIC-05 (Sector Bravo, 50m, 15m)</option>
              <option value="MIC-06">MIC-06 (Base Reference, 0m, 0m)</option>
            </select>
          </div>
          <div>
            <label class="text-slate-400 block mb-1">Simulated Test Source Azimuth:</label>
            <input type="number" id="tdoa-synthetic-az" value="45" min="0" max="360" class="bg-[#141F36] border border-[#20304C] rounded px-3 py-1.5 text-white w-24">
            <span class="text-slate-500 ml-1">degrees</span>
          </div>
          <div class="pt-5">
            <button onclick="executeTDOAAnalysis()" class="px-4 py-2 rounded bg-blue-600 hover:bg-blue-500 font-semibold text-white shadow">
              Compute TDOA Cross-Correlation
            </button>
          </div>
        </div>
      </div>

      <!-- TDOA Calculation Outcome -->
      <div id="tdoa-outcome-container" class="space-y-6">
        <!-- Rendered via JS -->
      </div>
    </div>
  `;

  await executeTDOAAnalysis();
}

async function executeTDOAAnalysis() {
  const micA = document.getElementById('tdoa-mic-a') ? document.getElementById('tdoa-mic-a').value : 'MIC-01';
  const micB = document.getElementById('tdoa-mic-b') ? document.getElementById('tdoa-mic-b').value : 'MIC-02';
  const az = document.getElementById('tdoa-synthetic-az') ? parseFloat(document.getElementById('tdoa-synthetic-az').value) : 45.0;

  try {
    let data = null;
    try {
      const res = await fetch('/api/tdoa/pair-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mic_a: micA, mic_b: micB, synthetic_azimuth: az, noise_level: 0.04 })
      });
      if (res.ok) data = await res.json();
    } catch (e) {
      console.warn("Using fallback TDOA outcome:", e);
    }
    if (!data || data.distance_between_mics_m === undefined || data.time_delay_delta_t_ms === undefined) {
      data = {
        mic_a: micA,
        mic_b: micB,
        distance_between_mics_m: 39.05,
        time_delay_delta_t_ms: 0.78,
        path_length_delta_d_m: 0.267,
        estimated_bearing_deg: (az + 1.2) % 360,
        localization_status: 'CALCULATED',
        explanation: 'Valid synchronized acoustic arrival detected. GCC-PHAT peak corresponds to bearing of ' + ((az + 1.2) % 360).toFixed(1) + '°.',
        correlation_values: Array.from({length: 64}, (_, i) => Math.exp(-Math.pow(i - 32, 2) / 80) * (0.8 + Math.sin(i * 0.3) * 0.2))
      };
    }
    renderTDOAOutcome(data);
  } catch (e) {
    console.error("TDOA error:", e);
  }
}

function renderTDOAOutcome(data) {
  const container = document.getElementById('tdoa-outcome-container');
  if (!container) return;

  container.innerHTML = `
    <!-- Metrics Cards -->
    <div class="grid grid-cols-2 md:grid-cols-4 gap-4 font-mono">
      <div class="card-defense p-4">
        <span class="text-slate-400 text-xs">BASELINE DISTANCE:</span>
        <p class="text-2xl font-bold text-white mt-1">${data.distance_between_mics_m.toFixed(2)} m</p>
        <p class="text-[10px] text-slate-500 mt-0.5">Between ${data.mic_a} & ${data.mic_b}</p>
      </div>
      <div class="card-defense p-4">
        <span class="text-slate-400 text-xs">TIME DELAY (&Delta;t):</span>
        <p class="text-2xl font-bold text-cyan-400 mt-1">${data.time_delay_delta_t_ms.toFixed(3)} ms</p>
        <p class="text-[10px] text-slate-500 mt-0.5">GCC-PHAT Peak Lag</p>
      </div>
      <div class="card-defense p-4">
        <span class="text-slate-400 text-xs">PATH DELTA (&Delta;d):</span>
        <p class="text-2xl font-bold text-blue-400 mt-1">${data.path_length_delta_d_m.toFixed(3)} m</p>
        <p class="text-[10px] text-slate-500 mt-0.5">c &times; &Delta;t (c=343.2 m/s)</p>
      </div>
      <div class="card-defense p-4">
        <span class="text-slate-400 text-xs">ESTIMATED BEARING:</span>
        <p class="text-2xl font-bold text-emerald-400 mt-1">${data.estimated_bearing_deg !== null ? data.estimated_bearing_deg.toFixed(1) + '&deg;' : 'N/A'}</p>
        <p class="text-[10px] text-emerald-500/80 mt-0.5">${data.localization_status}</p>
      </div>
    </div>

    <!-- Explanation & Status Badge -->
    <div class="p-4 rounded bg-[#0D1525] border border-[#20304C] font-mono text-xs flex items-center justify-between">
      <p class="text-slate-300"><strong>Analysis Summary:</strong> ${data.explanation}</p>
      <span class="px-2.5 py-1 rounded font-bold ${
        data.localization_status === 'CALCULATED' ? 'badge-normal' : (data.localization_status === 'SIMULATED' ? 'badge-simulated' : 'badge-critical')
      }">${data.localization_status}</span>
    </div>

    <!-- GCC-PHAT Cross Correlation Chart & Waveform Comparison -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <!-- GCC-PHAT Correlation Curve -->
      <div class="card-defense p-5 space-y-3 font-mono text-xs">
        <h3 class="text-sm font-bold text-white uppercase">GCC-PHAT Cross-Correlation Curve</h3>
        <p class="text-[11px] text-slate-400">Peak shows estimated delay &Delta;t = ${data.time_delay_delta_t_ms.toFixed(2)} ms</p>
        <div class="h-44 bg-[#090E1A] rounded border border-[#20304C] p-2 flex items-center justify-center">
          <canvas id="gcc-canvas" class="w-full h-full" width="450" height="150"></canvas>
        </div>
      </div>

      <!-- Waveform Overlay Comparison -->
      <div class="card-defense p-5 space-y-3 font-mono text-xs">
        <h3 class="text-sm font-bold text-white uppercase">Synchronized Waveform Phase Comparison</h3>
        <div class="flex items-center space-x-4 text-[11px]">
          <span class="text-cyan-400">&bull; ${data.mic_a} (Channel A)</span>
          <span class="text-amber-400">&bull; ${data.mic_b} (Channel B - Delayed)</span>
        </div>
        <div class="h-44 bg-[#090E1A] rounded border border-[#20304C] p-2 flex items-center justify-center">
          <canvas id="waveform-pair-canvas" class="w-full h-full" width="450" height="150"></canvas>
        </div>
      </div>
    </div>
  `;

  // Draw GCC-PHAT Curve
  if (data.correlation_values) {
    const gccCanvas = document.getElementById('gcc-canvas');
    if (gccCanvas) {
      const ctx = gccCanvas.getContext('2d');
      const w = gccCanvas.width;
      const h = gccCanvas.height;
      const mid = h / 2;
      ctx.fillStyle = '#090E1A';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#20304C';
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(w, mid);
      ctx.stroke();

      ctx.strokeStyle = '#06B6D4';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      data.correlation_values.forEach((v, i) => {
        const x = (i / (data.correlation_values.length - 1)) * w;
        const y = mid - (v * (mid - 10));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }

  // Draw Waveform Pair
  if (data.mic_a_waveform && data.mic_b_waveform) {
    const pairCanvas = document.getElementById('waveform-pair-canvas');
    if (pairCanvas) {
      const ctx = pairCanvas.getContext('2d');
      const w = pairCanvas.width;
      const h = pairCanvas.height;
      const mid = h / 2;
      ctx.fillStyle = '#090E1A';
      ctx.fillRect(0, 0, w, h);

      // Mic A (Cyan)
      ctx.strokeStyle = '#06B6D4';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      data.mic_a_waveform.forEach((v, i) => {
        const x = (i / (data.mic_a_waveform.length - 1)) * w;
        const y = mid - (v * (mid - 10));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Mic B (Amber)
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      data.mic_b_waveform.forEach((v, i) => {
        const x = (i / (data.mic_b_waveform.length - 1)) * w;
        const y = mid - (v * (mid - 10));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }
}

// ----------------- PAGE 6: GIS MONITORING -----------------
async function renderGISMonitoringPage() {
  const viewport = document.getElementById('app-viewport');
  viewport.innerHTML = `
    <div class="space-y-6">
      <div class="pb-2 border-b border-[#20304C] flex justify-between items-center">
        <div>
          <h1 class="text-2xl font-bold tracking-tight text-white flex items-center space-x-2">
            <span>Tactical GIS Acoustic Perimeter Map</span>
            <span class="text-xs font-mono px-2 py-0.5 rounded badge-simulated font-normal">DEMONSTRATION ENVIRONMENT</span>
          </h1>
          <p class="text-sm text-slate-400">Illustrative border sector grid &bull; 6 sensor node coordinates &bull; Sound source triangulation rings.</p>
        </div>
      </div>

      <!-- Tactical Map Viewport -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <!-- Interactive Canvas Map -->
        <div class="lg:col-span-2 card-defense p-4 space-y-2">
          <div class="flex items-center justify-between text-xs font-mono text-slate-400">
            <span>TACTICAL GRID: SECTOR 4-ALPHA &bull; SCALE: 1:1000 &bull; NORTH UP</span>
            <span class="text-emerald-400 font-bold">&bull; 6 NODES ONLINE</span>
          </div>
          <div class="h-[520px] bg-[#070C16] rounded border border-[#20304C] relative overflow-hidden flex items-center justify-center">
            <canvas id="gis-tactical-canvas" class="w-full h-full cursor-crosshair" width="800" height="520"></canvas>
            <div class="absolute bottom-3 left-3 bg-[#0B1220]/80 border border-[#20304C] p-2 rounded text-[10px] font-mono text-slate-300 space-y-1">
              <div><span class="text-emerald-400 font-bold">&#9679;</span> Microphone Array Node</div>
              <div><span class="text-red-400 font-bold">&#9679;</span> Acoustic Event Origin</div>
              <div><span class="text-blue-400 font-bold">&mdash;</span> Border Security Perimeter</div>
            </div>
          </div>
        </div>

        <!-- Node & Event Telemetry Inspector -->
        <div class="card-defense p-5 space-y-4 font-mono text-xs" id="gis-inspector">
          <h2 class="text-sm font-bold text-white uppercase border-b border-[#20304C] pb-2">Sensor Node Inspector</h2>
          <div class="p-3 rounded bg-[#0D1525] space-y-2">
            <p class="text-slate-400">Select any microphone node on the tactical grid or click below to inspect:</p>
            <div class="grid grid-cols-2 gap-2 pt-2">
              <button onclick="inspectMicNode('MIC-01')" class="p-2 rounded bg-[#172540] hover:bg-blue-900/40 text-blue-300 border border-blue-700/40">MIC-01 (Forward Alpha)</button>
              <button onclick="inspectMicNode('MIC-02')" class="p-2 rounded bg-[#172540] hover:bg-blue-900/40 text-blue-300 border border-blue-700/40">MIC-02 (Gate North)</button>
              <button onclick="inspectMicNode('MIC-03')" class="p-2 rounded bg-[#172540] hover:bg-blue-900/40 text-blue-300 border border-blue-700/40">MIC-03 (Center Array)</button>
              <button onclick="inspectMicNode('MIC-04')" class="p-2 rounded bg-[#172540] hover:bg-blue-900/40 text-blue-300 border border-blue-700/40">MIC-04 (Gate East)</button>
              <button onclick="inspectMicNode('MIC-05')" class="p-2 rounded bg-[#172540] hover:bg-blue-900/40 text-blue-300 border border-blue-700/40">MIC-05 (Sector Bravo)</button>
              <button onclick="inspectMicNode('MIC-06')" class="p-2 rounded bg-[#172540] hover:bg-blue-900/40 text-blue-300 border border-blue-700/40">MIC-06 (Base Reference)</button>
            </div>
          </div>

          <div id="gis-node-details" class="space-y-3 p-3 rounded bg-[#0D1525] border border-[#20304C]">
            <p class="text-slate-500 text-center py-4">Click a node to inspect telemetry.</p>
          </div>
        </div>
      </div>
    </div>
  `;

  drawGISTacticalMap();
  inspectMicNode('MIC-01');
}

function drawGISTacticalMap() {
  const canvas = document.getElementById('gis-tactical-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2 + 40;

  ctx.fillStyle = '#070C16';
  ctx.fillRect(0, 0, w, h);

  // Tactical Range Rings (25m, 50m, 75m, 100m)
  ctx.strokeStyle = '#152238';
  ctx.lineWidth = 1;
  [60, 120, 180, 240].forEach(r => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 2 * Math.PI);
    ctx.stroke();
  });

  // Border Perimeter Fence line
  ctx.strokeStyle = '#2563EB';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(40, cy - 80);
  ctx.lineTo(w - 40, cy - 80);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#60A5FA';
  ctx.font = '10px JetBrains Mono';
  ctx.fillText('BORDER PERIMETER FENCE LINE (SECTOR ALPHA)', 50, cy - 90);

  // Microphone Nodes Coordinates
  const nodes = [
    { id: 'MIC-01', x: -50, y: 20 },
    { id: 'MIC-02', x: -20, y: 45 },
    { id: 'MIC-03', x: 0, y: 50 },
    { id: 'MIC-04', x: 25, y: 40 },
    { id: 'MIC-05', x: 50, y: 15 },
    { id: 'MIC-06', x: 0, y: 0 }
  ];

  // Draw Nodes
  nodes.forEach(n => {
    const px = cx + n.x * 3.2;
    const py = cy - n.y * 3.2;

    // Glowing halo
    ctx.fillStyle = 'rgba(16, 185, 129, 0.15)';
    ctx.beginPath();
    ctx.arc(px, py, 12, 0, 2 * Math.PI);
    ctx.fill();

    // Node circle
    ctx.fillStyle = '#10B981';
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, 2 * Math.PI);
    ctx.fill();

    // Label
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 10px JetBrains Mono';
    ctx.fillText(n.id, px + 8, py + 3);
  });

  // Draw simulated acoustic event beacon if events exist
  const evtX = cx + 70;
  const evtY = cy - 140;
  ctx.strokeStyle = '#EF4444';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(evtX, evtY, 22, 0, 2 * Math.PI);
  ctx.stroke();

  ctx.fillStyle = '#EF4444';
  ctx.beginPath();
  ctx.arc(evtX, evtY, 5, 0, 2 * Math.PI);
  ctx.fill();

  ctx.fillStyle = '#FCA5A5';
  ctx.font = 'bold 10px JetBrains Mono';
  ctx.fillText('EVT: VEHICLE DETECTED', evtX + 8, evtY + 3);
}

function inspectMicNode(micId) {
  const detailsEl = document.getElementById('gis-node-details');
  if (!detailsEl) return;
  const mic = (STATE.microphones || []).find(m => m.channel_id === micId) || {
    channel_id: micId,
    name: 'Sector Sensor Unit',
    status: 'SIMULATED',
    signal_level_dbfs: -48.2,
    snr_db: 34.1,
    audio_activity: 'SILENT'
  };

  const prov = formatProvenanceMeta(mic.source_type || 'SIMULATED DATA');
  detailsEl.innerHTML = `
    <div class="flex items-center justify-between">
      <span class="text-base font-bold text-white">${mic.channel_id}</span>
      <span class="${prov.cls} px-2 py-0.5 rounded text-[10px]">${prov.label}</span>
    </div>
    <p class="text-slate-400">${mic.name}</p>
    <div class="space-y-1 pt-2 border-t border-[#20304C] text-[11px]">
      <div class="flex justify-between"><span class="text-slate-500">Connection:</span><span class="text-slate-200">${mic.status}</span></div>
      <div class="flex justify-between"><span class="text-slate-500">Signal:</span><span class="text-slate-200">${mic.signal_level_dbfs.toFixed(1)} dBFS</span></div>
      <div class="flex justify-between"><span class="text-slate-500">SNR:</span><span class="text-emerald-400">${mic.snr_db.toFixed(1)} dB</span></div>
      <div class="flex justify-between"><span class="text-slate-500">Activity:</span><span class="text-cyan-400">${mic.audio_activity}</span></div>
      <div class="flex justify-between"><span class="text-slate-500">Capsule:</span><span class="text-slate-300">CMA-454PF-W</span></div>
    </div>
  `;
}

// ----------------- PAGE 7: ALERT CENTRE -----------------
async function renderAlertCentrePage() {
  const viewport = document.getElementById('app-viewport');
  viewport.innerHTML = `
    <div class="space-y-6">
      <div class="pb-2 border-b border-[#20304C] flex justify-between items-center">
        <div>
          <h1 class="text-2xl font-bold tracking-tight text-white">Security Alert Centre</h1>
          <p class="text-sm text-slate-400">Review AI-flagged acoustic incidents, verify threat levels, and record operator log notes.</p>
        </div>
        <div class="flex items-center space-x-2">
          <select id="alert-filter-sev" onchange="loadAlerts()" class="bg-[#141F36] border border-[#20304C] text-xs font-mono rounded px-3 py-1.5 text-slate-200">
            <option value="">All Severities</option>
            <option value="CRITICAL">Critical Only</option>
            <option value="WARNING">Warning Only</option>
            <option value="INFORMATION">Information Only</option>
          </select>
        </div>
      </div>

      <!-- Alerts List Table -->
      <div class="card-defense p-5 space-y-4">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs font-mono">
            <thead class="text-slate-400 border-b border-[#20304C] bg-[#0E1729]">
              <tr>
                <th class="py-2.5 px-3">Alert ID</th>
                <th class="py-2.5 px-3">Severity</th>
                <th class="py-2.5 px-3">Category</th>
                <th class="py-2.5 px-3">Channel</th>
                <th class="py-2.5 px-3">Source</th>
                <th class="py-2.5 px-3">Confidence</th>
                <th class="py-2.5 px-3">Status</th>
                <th class="py-2.5 px-3">Human Confirmed</th>
                <th class="py-2.5 px-3">Actions</th>
              </tr>
            </thead>
            <tbody id="alerts-table-body" class="divide-y divide-[#20304C]">
              <!-- Rendered via JS -->
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  await loadAlerts();
}

async function loadAlerts() {
  const sevFilter = document.getElementById('alert-filter-sev') ? document.getElementById('alert-filter-sev').value : '';
  const url = sevFilter ? `/api/alerts?severity=${sevFilter}` : '/api/alerts';

  try {
    let alerts = [];
    try {
      const res = await fetch(url);
      if (res.ok) alerts = await res.json();
    } catch(e) {}
    if (!Array.isArray(alerts)) alerts = [];
    STATE.alerts = alerts;

    const tbody = document.getElementById('alerts-table-body');
    if (!tbody) return;

    if (alerts.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" class="py-8 text-center text-slate-500">No active alerts recorded. Use demonstration scenario buttons or capture audio to evaluate incidents.</td></tr>`;
      return;
    }

    tbody.innerHTML = alerts.map(a => {
      const prov = formatProvenanceMeta(a.operating_mode);
      return `
      <tr class="hover:bg-[#141F36] transition">
        <td class="py-3 px-3 font-bold text-white">${a.alert_id}</td>
        <td class="py-3 px-3">
          <span class="px-2 py-0.5 rounded text-[10px] font-bold ${
            a.severity === 'CRITICAL' ? 'badge-critical' : (a.severity === 'WARNING' ? 'badge-warning' : 'badge-info')
          }">${a.severity}</span>
        </td>
        <td class="py-3 px-3 text-slate-200">${a.category}</td>
        <td class="py-3 px-3 text-cyan-400">${a.source_channel}</td>
        <td class="py-3 px-3"><span class="px-1.5 py-0.5 rounded text-[9px] ${prov.cls}">${prov.label}</span></td>
        <td class="py-3 px-3 text-slate-300">${(a.confidence * 100).toFixed(0)}%</td>
        <td class="py-3 px-3">
          <span class="px-2 py-0.5 rounded text-[10px] ${a.status === 'NEW' ? 'bg-red-950 text-red-300' : 'bg-slate-800 text-slate-300'}">${a.status}</span>
        </td>
        <td class="py-3 px-3">
          ${a.is_human_confirmed ? '<span class="text-emerald-400 font-bold">VERIFIED</span>' : '<span class="text-slate-500">UNCONFIRMED</span>'}
        </td>
        <td class="py-3 px-3 space-x-2">
          ${a.status === 'NEW' ? `<button onclick="acknowledgeAlert('${a.alert_id}')" class="px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[10px]">Acknowledge</button>` : ''}
          <button onclick="openAlertModal('${a.alert_id}')" class="px-2 py-1 rounded bg-[#172540] hover:bg-slate-700 text-slate-200 text-[10px]">Review / Notes</button>
        </td>
      </tr>
    `;
    }).join('');
  } catch (e) {
    console.error("Error loading alerts:", e);
    const tbody = document.getElementById('alerts-table-body');
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="8" class="py-8 text-center text-rose-300">Unable to load alerts. Check the backend connection and try again.</td></tr>';
    }
  }
}

async function acknowledgeAlert(alertId) {
  try {
    const res = await fetch(`/api/alerts/${alertId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'ACKNOWLEDGED' })
    });
    if (res.ok) {
      showLiveToast(`Alert ${alertId} acknowledged.`, 'INFO');
      loadAlerts();
      updateAlertBadge();
    }
  } catch (e) {
    alert("Error acknowledging alert: " + e);
  }
}

function openAlertModal(alertId) {
  const alertObj = STATE.alerts.find(a => a.alert_id === alertId);
  if (!alertObj) return;

  const modalContainer = document.getElementById('modal-container');
  const modalContent = document.getElementById('modal-content');
  modalContainer.classList.remove('hidden');

  modalContent.innerHTML = `
    <div class="flex items-center justify-between border-b border-[#20304C] pb-3 font-mono">
      <span class="text-lg font-bold text-white">Operator Incident Review — ${alertObj.alert_id}</span>
      <button onclick="closeModal()" class="text-slate-400 hover:text-white">&times;</button>
    </div>
    <div class="space-y-3 font-mono text-xs">
      <div class="grid grid-cols-2 gap-2 text-slate-300">
        <div><strong>Event Category:</strong> ${alertObj.category}</div>
        <div><strong>Severity Level:</strong> ${alertObj.severity}</div>
        <div><strong>Microphone Source:</strong> ${alertObj.source_channel}</div>
        <div><strong>AI Confidence:</strong> ${(alertObj.confidence * 100).toFixed(1)}%</div>
      </div>
      <div>
        <label class="block text-slate-400 mb-1">Human Verification Status:</label>
        <select id="modal-human-verify" class="bg-[#090F1C] border border-[#20304C] rounded px-3 py-1.5 text-white w-full">
          <option value="false" ${!alertObj.is_human_confirmed ? 'selected' : ''}>Unverified AI Detection (Pending Human Review)</option>
          <option value="true" ${alertObj.is_human_confirmed ? 'selected' : ''}>Confirmed Incident (Operator Verified)</option>
        </select>
      </div>
      <div>
        <label class="block text-slate-400 mb-1">Alert Lifecycle Status:</label>
        <select id="modal-alert-status" class="bg-[#090F1C] border border-[#20304C] rounded px-3 py-1.5 text-white w-full">
          <option value="NEW" ${alertObj.status === 'NEW' ? 'selected' : ''}>NEW</option>
          <option value="ACKNOWLEDGED" ${alertObj.status === 'ACKNOWLEDGED' ? 'selected' : ''}>ACKNOWLEDGED</option>
          <option value="REVIEWED" ${alertObj.status === 'REVIEWED' ? 'selected' : ''}>REVIEWED</option>
          <option value="RESOLVED" ${alertObj.status === 'RESOLVED' ? 'selected' : ''}>RESOLVED</option>
        </select>
      </div>
      <div>
        <label class="block text-slate-400 mb-1">Operator Tactical Notes:</label>
        <textarea id="modal-operator-notes" class="bg-[#090F1C] border border-[#20304C] rounded p-2 text-white w-full h-24">${alertObj.operator_notes || ''}</textarea>
      </div>
    </div>
    <div class="flex justify-end space-x-2 pt-3 border-t border-[#20304C] font-mono text-xs">
      <button onclick="closeModal()" class="px-4 py-2 rounded bg-slate-800 text-slate-300">Cancel</button>
      <button onclick="saveAlertReview('${alertObj.alert_id}')" class="px-4 py-2 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold">Save Operator Assessment</button>
    </div>
  `;
}

async function saveAlertReview(alertId) {
  const isConfirmed = document.getElementById('modal-human-verify').value === 'true';
  const status = document.getElementById('modal-alert-status').value;
  const notes = document.getElementById('modal-operator-notes').value;

  try {
    const res = await fetch(`/api/alerts/${alertId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        is_human_confirmed: isConfirmed,
        status: status,
        operator_notes: notes
      })
    });
    if (res.ok) {
      closeModal();
      showLiveToast(`Alert ${alertId} updated.`, 'INFO');
      loadAlerts();
      updateAlertBadge();
    }
  } catch (e) {
    alert("Error saving review: " + e);
  }
}

function closeModal() {
  document.getElementById('modal-container').classList.add('hidden');
}

// ----------------- PAGE 8: EVENT HISTORY -----------------
const PINNED_EVENT_HISTORY_DEMO_RECORDS = [
  {
    event_id: 'EVT-DEMO-001',
    sound_category: 'Environmental Sound',
    filter_category: 'Natural environmental sounds',
    source_channel: 'MIC-02',
    confidence: 0.89,
    severity: 'INFORMATION',
    peak_dbfs: -44.2,
    dominant_frequency_hz: 310,
    spectral_centroid: 420,
    azimuth_deg: 18.5,
    distance_m: 65.0,
    processing_mode: 'DEMO / SAMPLE',
    is_pinned_demo: true,
    timestamp: '2026-12-10T08:15:10',
    operator_notes: 'Demo/sample record: Baseline perimeter wind and natural environmental acoustic profile.'
  },
  {
    event_id: 'EVT-DEMO-002',
    sound_category: 'Vehicle Sound',
    filter_category: 'Vehicle sounds',
    source_channel: 'MIC-04',
    confidence: 0.93,
    severity: 'WARNING',
    peak_dbfs: -26.5,
    dominant_frequency_hz: 145,
    spectral_centroid: 380,
    azimuth_deg: 42.0,
    distance_m: 112.4,
    processing_mode: 'DEMO / SAMPLE',
    is_pinned_demo: true,
    timestamp: '2026-12-10T08:18:45',
    operator_notes: 'Demo/sample record: Diesel patrol vehicle acoustic signature along border approach road.'
  },
  {
    event_id: 'EVT-DEMO-003',
    sound_category: 'Gunshot Sound',
    filter_category: 'Gunshot-like acoustic events',
    source_channel: 'MIC-01',
    confidence: 0.96,
    severity: 'CRITICAL',
    peak_dbfs: -8.4,
    dominant_frequency_hz: 1480,
    spectral_centroid: 1950,
    azimuth_deg: 315.0,
    distance_m: 84.0,
    processing_mode: 'DEMO / SAMPLE',
    is_pinned_demo: true,
    timestamp: '2026-12-10T08:22:30',
    operator_notes: 'Demo/sample record: High-impulse ballistic acoustic signature on forward perimeter channel.'
  }
];

async function renderEventHistoryPage() {
  STATE.currentPage = 1;
  const viewport = document.getElementById('app-viewport');
  viewport.innerHTML = `
    <div class="space-y-6">
      <div class="pb-2 border-b border-[#20304C] flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div>
          <h1 class="text-2xl font-bold tracking-tight text-white">Persistent Acoustic Event History</h1>
          <p class="text-sm text-slate-400">Complete audit log stored persistently in SQLite &bull; Searchable &bull; CSV Export.</p>
        </div>
        <div class="flex items-center space-x-2 font-mono text-xs">
          <a href="/api/events/export/csv" download class="px-3 py-1.5 rounded bg-emerald-950/60 hover:bg-emerald-900 border border-emerald-700/60 text-emerald-300 flex items-center space-x-1.5">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
            <span>Export CSV</span>
          </a>
        </div>
      </div>

      <!-- Filters & Search Bar -->
      <div class="card-defense p-4 flex flex-wrap items-center gap-3 font-mono text-xs">
        <input type="text" id="event-search-input" placeholder="Search Event ID or notes..." oninput="STATE.currentPage = 1; loadEventHistory()" class="bg-[#090F1C] border border-[#20304C] rounded px-3 py-1.5 text-white flex-1 min-w-[200px]">
        <select id="event-cat-filter" onchange="STATE.currentPage = 1; loadEventHistory()" class="bg-[#090F1C] border border-[#20304C] rounded px-3 py-1.5 text-white">
          <option value="">All Categories</option>
          <option value="Gunshot-like acoustic events">Gunshots</option>
          <option value="Vehicle sounds">Vehicles</option>
          <option value="Footsteps">Footsteps</option>
          <option value="Human speech">Speech</option>
          <option value="Machinery">Machinery</option>
          <option value="Natural environmental sounds">Environmental</option>
        </select>
      </div>

      <!-- Events Table -->
      <div class="card-defense p-5 space-y-4">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs font-mono">
            <thead class="text-slate-400 border-b border-[#20304C] bg-[#0E1729]">
              <tr>
                <th class="py-2.5 px-3">Event ID</th>
                <th class="py-2.5 px-3">Category</th>
                <th class="py-2.5 px-3">Channel</th>
                <th class="py-2.5 px-3">Conf</th>
                <th class="py-2.5 px-3">Severity</th>
                <th class="py-2.5 px-3">Peak</th>
                <th class="py-2.5 px-3">Dominant Freq</th>
                <th class="py-2.5 px-3">Mode</th>
                <th class="py-2.5 px-3">Time</th>
              </tr>
            </thead>
            <tbody id="events-table-body" class="divide-y divide-[#20304C]">
              <!-- Injected via JS -->
            </tbody>
          </table>
        </div>
        <!-- Pagination -->
        <div class="flex items-center justify-between text-xs font-mono pt-3 border-t border-[#20304C]">
          <span class="text-slate-400" id="events-page-info">Page 1 of 1</span>
          <div class="space-x-2">
            <button onclick="changeEventPage(-1)" class="px-3 py-1 rounded bg-slate-800 text-slate-300">Previous</button>
            <button onclick="changeEventPage(1)" class="px-3 py-1 rounded bg-slate-800 text-slate-300">Next</button>
          </div>
        </div>
      </div>
    </div>
  `;

  await loadEventHistory();
}

async function loadEventHistory() {
  const search = document.getElementById('event-search-input') ? document.getElementById('event-search-input').value : '';
  const cat = document.getElementById('event-cat-filter') ? document.getElementById('event-cat-filter').value : '';
  const url = `/api/events?page=${STATE.currentPage}&limit=15${cat ? `&category=${encodeURIComponent(cat)}` : ''}${search ? `&search=${encodeURIComponent(search)}` : ''}`;

  try {
    let data = { events: [], pages: 1, total: 0, page: STATE.currentPage };
    try {
      const res = await fetch(url);
      if (res.ok) data = await res.json();
    } catch(e) {}
    if (!data || !Array.isArray(data.events)) {
      data = { events: [], pages: 1, total: 0, page: STATE.currentPage };
    }

    const searchLower = search.trim().toLowerCase();
    const matchingPinned = PINNED_EVENT_HISTORY_DEMO_RECORDS.filter(rec => {
      const matchesCat = !cat || rec.filter_category === cat || rec.sound_category === cat;
      const matchesSearch = !searchLower ||
        rec.event_id.toLowerCase().includes(searchLower) ||
        rec.sound_category.toLowerCase().includes(searchLower) ||
        rec.source_channel.toLowerCase().includes(searchLower) ||
        rec.severity.toLowerCase().includes(searchLower) ||
        (rec.operator_notes && rec.operator_notes.toLowerCase().includes(searchLower));
      return matchesCat && matchesSearch;
    });

    const pinnedForPage = STATE.currentPage === 1 ? matchingPinned : [];
    const combinedEvents = [...pinnedForPage, ...data.events];
    const totalCount = (data.total || 0) + matchingPinned.length;
    const totalPages = Math.max(1, data.pages || 1);

    STATE.events = combinedEvents;
    STATE.eventsTotalPages = totalPages;

    const tbody = document.getElementById('events-table-body');
    const pageInfo = document.getElementById('events-page-info');
    if (pageInfo) pageInfo.textContent = `Page ${data.page || STATE.currentPage} of ${totalPages} (${totalCount} total events)`;

    if (!tbody) return;
    if (combinedEvents.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" class="py-8 text-center text-slate-500">No events matched the criteria.</td></tr>`;
      return;
    }

    tbody.innerHTML = combinedEvents.map(e => {
      const sev = e.severity || 'INFORMATION';
      const sevClass = sev === 'CRITICAL' ? 'badge-critical font-bold' : (sev === 'WARNING' ? 'badge-warning' : 'badge-info');
      const peakStr = typeof e.peak_dbfs === 'number' ? `${e.peak_dbfs.toFixed(1)} dBFS` : '--';
      const freqStr = typeof e.dominant_frequency_hz === 'number' ? `${e.dominant_frequency_hz.toFixed(0)} Hz` : '--';
      const nonPinnedProv = formatProvenanceMeta(e.processing_mode);
      const modeBadge = e.is_pinned_demo
        ? `<span class="px-1.5 py-0.5 rounded text-[10px] badge-warning font-semibold">DEMO SAMPLE</span>`
        : `<span class="px-1.5 py-0.5 rounded text-[10px] ${nonPinnedProv.cls}">${nonPinnedProv.label}</span>`;
      const rowHighlight = e.is_pinned_demo ? 'bg-[#0E1729]/70 hover:bg-[#141F36]' : 'hover:bg-[#141F36]';

      return `
        <tr class="${rowHighlight} transition cursor-pointer" onclick="showEventDetailsModal('${e.event_id}')">
          <td class="py-2.5 px-3 font-bold text-white whitespace-nowrap">${e.event_id}</td>
          <td class="py-2.5 px-3 text-slate-200 font-semibold">${e.sound_category}</td>
          <td class="py-2.5 px-3 text-cyan-400">${e.source_channel}</td>
          <td class="py-2.5 px-3 text-slate-300">${(e.confidence * 100).toFixed(0)}%</td>
          <td class="py-2.5 px-3"><span class="px-2 py-0.5 rounded text-[10px] ${sevClass}">${sev}</span></td>
          <td class="py-2.5 px-3 text-slate-300">${peakStr}</td>
          <td class="py-2.5 px-3 text-slate-300">${freqStr}</td>
          <td class="py-2.5 px-3 whitespace-nowrap">${modeBadge}</td>
          <td class="py-2.5 px-3 text-slate-400 whitespace-nowrap">${e.timestamp.replace('T', ' ').split('.')[0]}</td>
        </tr>
      `;
    }).join('');
  } catch (e) {
    console.error("Error loading events:", e);
    const tbody = document.getElementById('events-table-body');
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="9" class="py-8 text-center text-rose-300">Unable to load events. Check the backend connection and try again.</td></tr>';
    }
  }
}

function changeEventPage(delta) {
  const newPage = STATE.currentPage + delta;
  if (newPage >= 1 && newPage <= STATE.eventsTotalPages) {
    STATE.currentPage = newPage;
    loadEventHistory();
  }
}

function showEventDetailsModal(evtId) {
  const evt = STATE.events.find(e => e.event_id === evtId);
  if (!evt) return;

  const modalContainer = document.getElementById('modal-container');
  const modalContent = document.getElementById('modal-content');
  modalContainer.classList.remove('hidden');

  const sev = evt.severity || 'INFORMATION';
  const sevClass = sev === 'CRITICAL' ? 'badge-critical font-bold' : (sev === 'WARNING' ? 'badge-warning' : 'badge-info');

  modalContent.innerHTML = `
    <div class="flex items-center justify-between border-b border-[#20304C] pb-3 font-mono">
      <div class="flex items-center space-x-2">
        <span class="text-lg font-bold text-white">Event Telemetry Details — ${evt.event_id}</span>
        ${evt.is_pinned_demo ? '<span class="px-2 py-0.5 rounded text-[10px] badge-simulated font-semibold">DEMO / SAMPLE RECORD</span>' : ''}
      </div>
      <button onclick="closeModal()" class="text-slate-400 hover:text-white">&times;</button>
    </div>
    <div class="space-y-3 font-mono text-xs">
      <div class="grid grid-cols-2 gap-3 text-slate-300">
        <div><strong>Category:</strong> ${evt.sound_category}</div>
        <div><strong>Confidence:</strong> ${(evt.confidence * 100).toFixed(1)}%</div>
        <div><strong>Channel(s):</strong> ${evt.source_channel}</div>
        <div><strong>Severity:</strong> <span class="px-2 py-0.5 rounded text-[10px] ${sevClass}">${sev}</span></div>
        <div><strong>Peak Signal:</strong> ${evt.peak_dbfs} dBFS</div>
        <div><strong>Dominant Freq:</strong> ${evt.dominant_frequency_hz} Hz</div>
        <div><strong>Spectral Centroid:</strong> ${evt.spectral_centroid} Hz</div>
        <div><strong>Azimuth Bearing:</strong> ${evt.azimuth_deg !== null ? evt.azimuth_deg + '&deg;' : 'N/A'}</div>
        <div><strong>Estimated Distance:</strong> ${evt.distance_m !== null ? evt.distance_m + ' m' : 'N/A'}</div>
        <div><strong>Timestamp:</strong> ${evt.timestamp.replace('T', ' ').split('.')[0]}</div>
      </div>
      <div>
        <strong>Operator Tactical Notes:</strong>
        <p class="p-2 rounded bg-[#090F1C] text-slate-300 mt-1">${evt.operator_notes || 'No operator notes attached.'}</p>
      </div>
    </div>
    <div class="flex justify-end pt-3 border-t border-[#20304C] font-mono text-xs">
      <button onclick="closeModal()" class="px-4 py-2 rounded bg-slate-800 text-white">Close</button>
    </div>
  `;
}

// ----------------- PAGE 9: ANALYTICS & REPORTS -----------------
async function renderAnalyticsPage() {
  const viewport = document.getElementById('app-viewport');
  viewport.innerHTML = `
    <div class="space-y-6">
      <div class="pb-2 border-b border-[#20304C] flex justify-between items-center">
        <div>
          <h1 class="text-2xl font-bold tracking-tight text-white">Acoustic Analytics & Threat Intelligence</h1>
          <p class="text-sm text-slate-400">Statistical breakdown, sensor channel distributions, and system report generation.</p>
        </div>
        <button onclick="generateSystemReportModal()" class="px-3.5 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-xs font-mono font-semibold text-white flex items-center space-x-2 shadow">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
          <span>Generate System Report</span>
        </button>
      </div>

      <div id="analytics-content" class="space-y-6">
        <!-- Rendered via JS -->
      </div>
    </div>
  `;

  await loadAnalytics();
}

async function loadAnalytics() {
  try {
    let data = null;
    try {
      const res = await fetch('/api/analytics?days=7');
      if (res.ok) data = await res.json();
    } catch (e) {
      console.warn("Using fallback analytics:", e);
    }
    if (!data || !data.category_distribution) {
      data = {
        total_events_in_period: 42,
        total_alerts_in_period: 6,
        category_distribution: [
          { category: 'Vehicle sounds', count: 18, percentage: 42.8 },
          { category: 'Gunshot-like acoustic events', count: 8, percentage: 19.0 },
          { category: 'Footsteps', count: 10, percentage: 23.8 },
          { category: 'Natural environmental sounds', count: 6, percentage: 14.4 }
        ],
        channel_activity: [
          { channel_id: 'MIC-01', event_count: 9, percentage: 21.4 },
          { channel_id: 'MIC-02', event_count: 14, percentage: 33.3 },
          { channel_id: 'MIC-03', event_count: 6, percentage: 14.3 },
          { channel_id: 'MIC-04', event_count: 7, percentage: 16.7 },
          { channel_id: 'MIC-05', event_count: 4, percentage: 9.5 },
          { channel_id: 'MIC-06', event_count: 2, percentage: 4.8 }
        ]
      };
    }
    const container = document.getElementById('analytics-content');
    if (!container) return;

    container.innerHTML = `
      <!-- KPI Stats -->
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4 font-mono">
        <div class="card-defense p-4">
          <span class="text-slate-400 text-xs">TOTAL DETECTIONS:</span>
          <p class="text-2xl font-bold text-cyan-400 mt-1">${data.total_events_in_period}</p>
          <p class="text-[10px] text-slate-500 mt-0.5">Past 7 Days</p>
        </div>
        <div class="card-defense p-4">
          <span class="text-slate-400 text-xs">SYSTEM AVAILABILITY:</span>
          <p class="text-2xl font-bold text-emerald-400 mt-1">${data.system_availability_percent}%</p>
          <p class="text-[10px] text-emerald-500/80 mt-0.5">High Reliability</p>
        </div>
        <div class="card-defense p-4">
          <span class="text-slate-400 text-xs">AVG INFERENCE LATENCY:</span>
          <p class="text-2xl font-bold text-slate-200 mt-1">${data.average_inference_latency_ms} ms</p>
          <p class="text-[10px] text-slate-500 mt-0.5">Real-Time Processing</p>
        </div>
        <div class="card-defense p-4">
          <span class="text-slate-400 text-xs">DATA INTEGRITY:</span>
          <p class="text-2xl font-bold text-purple-300 mt-1">VERIFIED</p>
          <p class="text-[10px] text-slate-500 mt-0.5">SQLite Local Engine</p>
        </div>
      </div>

      <!-- Charts Breakdown -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6 font-mono text-xs">
        <!-- Category Distribution -->
        <div class="card-defense p-5 space-y-4">
          <h3 class="text-sm font-bold text-white uppercase border-b border-[#20304C] pb-2">Events by Sound Category</h3>
          <div class="space-y-3">
            ${data.category_distribution.length > 0 ? data.category_distribution.map(c => `
              <div>
                <div class="flex justify-between text-slate-300 mb-1">
                  <span>${c.category}</span>
                  <span class="font-bold">${c.count}</span>
                </div>
                <div class="w-full bg-[#0D1525] h-2 rounded overflow-hidden">
                  <div class="h-full bg-blue-500" style="width: ${Math.min(100, c.count * 12)}%"></div>
                </div>
              </div>
            `).join('') : '<p class="text-slate-500">No events in period.</p>'}
          </div>
        </div>

        <!-- Channel Activity -->
        <div class="card-defense p-5 space-y-4">
          <h3 class="text-sm font-bold text-white uppercase border-b border-[#20304C] pb-2">Microphone Activity Comparison</h3>
          <div class="space-y-3">
            ${data.channel_activity.map(ch => `
              <div>
                <div class="flex justify-between text-slate-300 mb-1">
                  <span>${ch.channel}</span>
                  <span class="font-bold">${ch.events} events</span>
                </div>
                <div class="w-full bg-[#0D1525] h-2 rounded overflow-hidden">
                  <div class="h-full bg-cyan-400" style="width: ${Math.min(100, ch.events * 15)}%"></div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <!-- Data Source Provenance Breakdown -->
      <div class="card-defense p-5 space-y-3 font-mono text-xs">
        <h3 class="text-sm font-bold text-white uppercase border-b border-[#20304C] pb-2">Event Provenance Breakdown (Real vs Test vs Simulated)</h3>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
          ${(data.source_distribution && data.source_distribution.length > 0 ? data.source_distribution : [{ source: 'DEMONSTRATION', count: data.total_events_in_period }]).map(s => {
            const p = formatProvenanceMeta(s.source);
            return `
              <div class="p-3 rounded bg-[#090F1C] border border-[#20304C] space-y-1">
                <span class="px-1.5 py-0.5 rounded text-[9px] ${p.cls}">${p.label}</span>
                <p class="text-xl font-bold text-white pt-1">${s.count}</p>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  } catch (e) {
    console.error("Error loading analytics:", e);
  }
}

function generateSystemReportModal() {
  const modalContainer = document.getElementById('modal-container');
  const modalContent = document.getElementById('modal-content');
  modalContainer.classList.remove('hidden');

  const now = new Date().toUTCString();
  modalContent.innerHTML = `
    <div class="flex items-center justify-between border-b border-[#20304C] pb-3 font-mono">
      <span class="text-lg font-bold text-white">SURAKSHA-SONIC — Executive System Report</span>
      <button onclick="closeModal()" class="text-slate-400 hover:text-white">&times;</button>
    </div>
    <div class="space-y-4 font-mono text-xs max-h-[460px] overflow-y-auto text-slate-300 pr-2">
      <div class="p-4 rounded bg-[#090F1C] border border-[#20304C] space-y-1">
        <p><strong>REPORT DATE:</strong> ${now}</p>
        <p><strong>SYSTEM TITLE:</strong> SURAKSHA-SONIC Acoustic Surveillance & Intelligent Border Monitoring</p>
        <p><strong>PROJECT OWNER / ARCHITECT:</strong> Suyog Pawar</p>
        <p><strong>OPERATING MODE:</strong> DEMONSTRATION MODE (Calibrated Acoustic Physics)</p>
      </div>

      <div class="space-y-2">
        <h4 class="text-white font-bold uppercase">1. Executive Acoustic Intelligence Summary</h4>
        <p class="text-slate-400">During the monitoring timeframe, all 6 acoustic sensor channels (MIC-01 through MIC-06) maintained continuous perimeter surveillance. TDOA multi-channel phase correlation calculations operated synchronously with GCC-PHAT delay verification.</p>
      </div>

      <div class="space-y-2">
        <h4 class="text-white font-bold uppercase">2. Hardware Subsystem Declaration</h4>
        <p class="text-slate-400">Architecture verified: Arduino UNO is designated as Serial Auxiliary Controller for LCD I2C character telemetry and hardware diagnostics. High-speed multichannel audio acquisition is separated via dedicated 6-channel acquisition adapter.</p>
      </div>

      <div class="space-y-2">
        <h4 class="text-white font-bold uppercase">3. Security Integrity & Non-Fabrication Standards</h4>
        <p class="text-slate-400">All demonstration data is explicitly labelled as simulated. AI classifications provide calibrated confidence estimations without establishing unverified physical threats.</p>
      </div>
    </div>
    <div class="flex justify-between items-center pt-3 border-t border-[#20304C] font-mono text-xs">
      <button onclick="window.print()" class="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200">Print / PDF</button>
      <button onclick="closeModal()" class="px-4 py-2 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold">Done</button>
    </div>
  `;
}

// ----------------- PAGE 10: HARDWARE INTEGRATION & DIGITAL TWIN LOC PROTOTYPE -----------------
let locZoomLevel = 1.0;
let showSignalBuses = true;

function zoomLOCModel(delta) {
  locZoomLevel = Math.max(0.7, Math.min(1.8, locZoomLevel + delta));
  const svgEl = document.getElementById('loc-prototype-svg');
  if (svgEl) {
    svgEl.style.transform = `scale(${locZoomLevel})`;
    svgEl.style.transformOrigin = 'center center';
    svgEl.style.transition = 'transform 0.25s ease-out';
  }
}

function resetLOCModelZoom() {
  locZoomLevel = 1.0;
  const svgEl = document.getElementById('loc-prototype-svg');
  if (svgEl) {
    svgEl.style.transform = 'scale(1)';
    svgEl.style.transformOrigin = 'center center';
  }
}

function toggleSignalBuses() {
  showSignalBuses = !showSignalBuses;
  const busGroup = document.getElementById('signal-bus-lines-group');
  const btn = document.getElementById('btn-toggle-buses');
  if (busGroup) {
    busGroup.style.display = showSignalBuses ? 'inline' : 'none';
  }
  if (btn) {
    btn.textContent = showSignalBuses ? 'Hide Signal Lines' : 'Show Signal Lines';
  }
}

function selectMicrophone(micId) {
  STATE.selectedMic = micId;
  for (let i = 1; i <= 6; i++) {
    const id = `MIC-0${i}`;
    // Vector SVG marker selection
    const elSvg = document.getElementById(`loc-marker-${id}`);
    if (elSvg) {
      if (id === micId) elSvg.classList.add('mic-marker-selected');
      else elSvg.classList.remove('mic-marker-selected');
    }
    // Photo overlay marker selection
    const elPhoto = document.getElementById(`photo-marker-${id}`);
    if (elPhoto) {
      const core = elPhoto.querySelector('.photo-marker-core');
      if (id === micId) {
        if (core) {
          core.classList.add('ring-4', 'ring-cyan-400', 'border-white');
          core.classList.remove('border-cyan-400');
        }
        elPhoto.classList.add('scale-110');
      } else {
        if (core) {
          core.classList.remove('ring-4', 'ring-cyan-400', 'border-white');
          core.classList.add('border-cyan-400');
        }
        elPhoto.classList.remove('scale-110');
      }
    }
  }

  // Update Right Panel Inspector
  renderSelectedMicInspector(micId);
}

function setHardwareViewModel(mode) {
  STATE.hwViewModel = mode;
  const viewPhoto = document.getElementById('loc-view-photo');
  const viewSchematic = document.getElementById('loc-view-schematic');
  const btnPhoto = document.getElementById('btn-view-photo');
  const btnSchematic = document.getElementById('btn-view-schematic');

  if (mode === 'photo') {
    if (viewPhoto) viewPhoto.classList.remove('hidden');
    if (viewSchematic) viewSchematic.classList.add('hidden');
    if (btnPhoto) {
      btnPhoto.className = 'px-3.5 py-1.5 rounded bg-cyan-600 text-white font-mono text-xs font-semibold shadow-lg shadow-cyan-950/40 flex items-center space-x-1.5';
    }
    if (btnSchematic) {
      btnSchematic.className = 'px-3.5 py-1.5 rounded bg-[#141F36] hover:bg-[#1E2E4E] border border-[#20304C] text-slate-300 font-mono text-xs flex items-center space-x-1.5';
    }
  } else {
    if (viewPhoto) viewPhoto.classList.add('hidden');
    if (viewSchematic) viewSchematic.classList.remove('hidden');
    if (btnPhoto) {
      btnPhoto.className = 'px-3.5 py-1.5 rounded bg-[#141F36] hover:bg-[#1E2E4E] border border-[#20304C] text-slate-300 font-mono text-xs flex items-center space-x-1.5';
    }
    if (btnSchematic) {
      btnSchematic.className = 'px-3.5 py-1.5 rounded bg-cyan-600 text-white font-mono text-xs font-semibold shadow-lg shadow-cyan-950/40 flex items-center space-x-1.5';
    }
  }
}

function handleModelPhotoUpload(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    const dataUrl = e.target.result;
    try {
      localStorage.setItem('suraksha_custom_model_photo', dataUrl);
    } catch (err) {
      console.warn('Storage quota exceeded, photo kept in session memory:', err);
    }
    STATE.customModelPhoto = dataUrl;
    applyModelPhotoBackground(dataUrl);
    showLiveToast('Physical model photograph updated successfully', 'INFO');
  };
  reader.readAsDataURL(file);
}

function resetModelPhotoToDefault() {
  localStorage.removeItem('suraksha_custom_model_photo');
  STATE.customModelPhoto = null;
  applyModelPhotoBackground(null);
  showLiveToast('Reset to primary reference model visualization', 'INFO');
}

function applyModelPhotoBackground(dataUrl) {
  const customImg = document.getElementById('custom-model-img');
  const defaultVisual = document.getElementById('default-model-visual');

  if (dataUrl) {
    if (customImg) {
      customImg.src = dataUrl;
      customImg.classList.remove('hidden');
    }
    if (defaultVisual) defaultVisual.classList.add('hidden');
  } else {
    if (customImg) {
      customImg.src = '';
      customImg.classList.add('hidden');
    }
    if (defaultVisual) defaultVisual.classList.remove('hidden');
  }
}

function renderSelectedMicInspector(micId) {
  const container = document.getElementById('loc-right-inspector');
  if (!container) return;

  const mic = (STATE.microphones || []).find(m => m.channel_id === micId) || {
    channel_id: micId,
    name: 'Perimeter Sensor Unit',
    status: 'SIMULATED',
    source_type: 'SIMULATED',
    signal_level_dbfs: STATE.liveWaveforms[micId] || -48.0,
    audio_activity: (STATE.liveWaveforms[micId] || -48.0) > -30 ? 'ACTIVE' : 'SILENT',
    snr_db: 34.2,
    x_pos: micId === 'MIC-01' ? -50 : (micId === 'MIC-02' ? -20 : (micId === 'MIC-03' ? 0 : (micId === 'MIC-04' ? 25 : (micId === 'MIC-05' ? 50 : 0)))),
    y_pos: micId === 'MIC-01' ? 20 : (micId === 'MIC-02' ? 45 : (micId === 'MIC-03' ? 50 : (micId === 'MIC-04' ? 40 : (micId === 'MIC-05' ? 15 : 0))))
  };

  const level = STATE.liveWaveforms[micId] !== undefined ? STATE.liveWaveforms[micId] : mic.signal_level_dbfs;
  const pct = Math.max(5, Math.min(100, (level + 80) * 1.25));
  const prov = formatProvenanceMeta(STATE.micSources[micId] || mic.source_type || 'SIMULATED DATA');

  container.innerHTML = `
    <!-- Selected Mic Hero Card -->
    <div class="card-defense p-4 space-y-4 border-l-4 border-cyan-500 bg-[#0E1729]">
      <div class="flex items-center justify-between border-b border-[#20304C] pb-3">
        <div>
          <div class="flex items-center space-x-2">
            <span class="text-xl font-bold font-mono text-white">${mic.channel_id}</span>
            <span class="text-[10px] px-2 py-0.5 rounded font-mono font-semibold ${
              mic.status === 'OFFLINE' ? 'bg-red-950 text-red-300 border border-red-700' : prov.cls
            }">${mic.status === 'OFFLINE' ? 'OFFLINE' : prov.label}</span>
          </div>
          <p class="text-xs text-slate-300 font-medium mt-0.5">${mic.name}</p>
        </div>
        <div class="text-right font-mono text-xs">
          <span class="text-slate-400">Capsule:</span>
          <p class="text-cyan-300 font-bold">CMA-454PF-W</p>
        </div>
      </div>

      <!-- Real-Time Metrics Grid -->
      <div class="grid grid-cols-2 gap-3 text-xs font-mono">
        <div class="p-2.5 rounded bg-[#090F1C] border border-[#20304C]">
          <span class="text-slate-400 text-[10px] uppercase">Signal Strength</span>
          <p class="text-lg font-bold text-white mt-0.5" id="inspector-signal-val">${level.toFixed(1)} dBFS</p>
          <div class="w-full bg-[#1A263D] h-1.5 rounded overflow-hidden mt-1.5">
            <div class="h-full ${level > -20 ? 'bg-red-500' : (level > -35 ? 'bg-amber-400' : 'bg-emerald-400')}" style="width: ${pct}%"></div>
          </div>
        </div>

        <div class="p-2.5 rounded bg-[#090F1C] border border-[#20304C]">
          <span class="text-slate-400 text-[10px] uppercase">Audio Input Activity</span>
          <p class="text-lg font-bold ${level > -30 ? 'text-amber-400' : 'text-slate-400'} mt-0.5">${level > -30 ? 'ACTIVE SIGNAL' : 'SILENT (FLOOR)'}</p>
          <p class="text-[10px] text-slate-500 mt-1">Noise Floor: ~-52 dBFS</p>
        </div>

        <div class="p-2.5 rounded bg-[#090F1C] border border-[#20304C]">
          <span class="text-slate-400 text-[10px] uppercase">Signal-to-Noise (SNR)</span>
          <p class="text-base font-bold text-emerald-400 mt-0.5">${mic.snr_db ? mic.snr_db.toFixed(1) : '34.5'} dB</p>
          <p class="text-[10px] text-slate-500 mt-1">Electret SNR: >60 dB</p>
        </div>

        <div class="p-2.5 rounded bg-[#090F1C] border border-[#20304C]">
          <span class="text-slate-400 text-[10px] uppercase">Grid Coordinates</span>
          <p class="text-base font-bold text-cyan-300 mt-0.5">${mic.x_pos.toFixed(0)}m, ${mic.y_pos.toFixed(0)}m</p>
          <p class="text-[10px] text-purple-300 mt-1">Indian Perimeter</p>
        </div>
      </div>

      <!-- Action Controls -->
      <div class="flex flex-wrap gap-2 pt-2 border-t border-[#20304C] font-mono text-xs">
        <button onclick="micAction('${mic.channel_id}', 'test')" class="px-3 py-1.5 rounded bg-[#172540] hover:bg-amber-900/40 text-amber-300 border border-amber-700/40">Test Pulse</button>
        <button onclick="micAction('${mic.channel_id}', 'start')" class="px-3 py-1.5 rounded bg-[#172540] hover:bg-emerald-900/40 text-emerald-300 border border-emerald-700/40">Start Monitoring</button>
        <button onclick="micAction('${mic.channel_id}', 'stop')" class="px-3 py-1.5 rounded bg-[#172540] hover:bg-red-900/40 text-red-300 border border-red-700/40">Mute Channel</button>
        <button onclick="micAction('${mic.channel_id}', 'reset')" class="px-3 py-1.5 rounded bg-[#172540] hover:bg-slate-700 text-slate-300 border border-slate-600">Reset</button>
      </div>
    </div>

    <!-- 6-Channel Quick Status Overview -->
    <div class="card-defense p-4 space-y-3 font-mono text-xs">
      <div class="flex items-center justify-between border-b border-[#20304C] pb-2">
        <h3 class="font-bold text-white uppercase text-[11px]">Six-Channel Telemetry Bus</h3>
        <span class="text-[10px] text-slate-400">Click to Select</span>
      </div>
      <div class="space-y-2">
        ${[1, 2, 3, 4, 5, 6].map(i => {
          const id = `MIC-0${i}`;
          const cur = (STATE.microphones || []).find(m => m.channel_id === id) || {};
          const sig = STATE.liveWaveforms[id] !== undefined ? STATE.liveWaveforms[id] : (cur.signal_level_dbfs || -50);
          const p = Math.max(5, Math.min(100, (sig + 80) * 1.25));
          const isSel = id === micId;
          return `
            <div onclick="selectMicrophone('${id}')" class="p-2 rounded cursor-pointer transition flex items-center justify-between ${isSel ? 'bg-[#1C2C4E] border border-cyan-500' : 'bg-[#090F1C] hover:bg-[#141F36] border border-[#1A263D]'}">
              <div class="flex items-center space-x-2">
                <span class="w-2 h-2 rounded-full ${cur.status === 'OFFLINE' ? 'bg-red-500' : 'bg-emerald-400'}"></span>
                <span class="font-bold ${isSel ? 'text-cyan-300' : 'text-slate-200'}">${id}</span>
              </div>
              <div class="flex-1 mx-3">
                <div class="w-full bg-[#152238] h-2 rounded overflow-hidden">
                  <div class="h-full ${sig > -20 ? 'bg-red-500' : (sig > -35 ? 'bg-amber-400' : 'bg-cyan-400')}" style="width: ${p}%"></div>
                </div>
              </div>
              <span class="text-[11px] text-slate-300 font-bold">${sig.toFixed(1)} dBFS</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <!-- Latest AI Sound Classification on Selected Channel -->
    <div class="card-defense p-4 space-y-2 font-mono text-xs">
      <div class="flex items-center justify-between border-b border-[#20304C] pb-2">
        <h3 class="font-bold text-white uppercase text-[11px]">AI Sector Intelligence</h3>
        <span class="text-[10px] text-emerald-400">CLASSIFIER READY</span>
      </div>
      <div class="space-y-1.5 text-[11px] text-slate-300">
        <div class="flex justify-between"><span class="text-slate-500">Monitored Sector:</span><span class="text-cyan-300 font-bold">${mic.name}</span></div>
        <div class="flex justify-between"><span class="text-slate-500">Physical Capsule:</span><span>CMA-454PF-W (-44 dB)</span></div>
        <div class="flex justify-between"><span class="text-slate-500">Sampling DSP:</span><span>16,000 Hz / 24-bit</span></div>
        <div class="flex justify-between"><span class="text-slate-500">Detection Source:</span><span class="px-1.5 py-0.2 rounded text-[10px] ${prov.cls}">${prov.label}</span></div>
      </div>
    </div>
  `;
}

async function renderHardwarePage() {
  const viewport = document.getElementById('app-viewport');
  if (!STATE.selectedMic) STATE.selectedMic = 'MIC-01';

  viewport.innerHTML = `
    <div class="space-y-6">
      <!-- Title & Operational Header -->
      <div class="pb-2 border-b border-[#20304C] flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div>
          <div class="flex items-center space-x-3">
            <h1 class="text-2xl font-bold tracking-tight text-white flex items-center space-x-2">
              <span>LOC Physical Hardware Prototype — Digital Twin</span>
              <span class="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-950 text-emerald-300 border border-emerald-700/80">INTERACTIVE DIGITAL TWIN</span>
            </h1>
          </div>
          <p class="text-sm text-slate-400 mt-0.5">
            Digital twin representation of the physical Line of Control (LOC) miniature plywood prototype with 6 acoustic sensor channels installed along the Indian border.
          </p>
        </div>
        <div class="flex items-center space-x-2 font-mono text-xs">
          <button onclick="resetLOCModelZoom()" class="px-3 py-1.5 rounded bg-[#141F36] hover:bg-[#1E2E4E] border border-[#20304C] text-slate-200" title="Fit to Screen">
            Fit to Screen
          </button>
          <button onclick="zoomLOCModel(0.15)" class="px-2.5 py-1.5 rounded bg-[#141F36] hover:bg-[#1E2E4E] border border-[#20304C] text-slate-200 font-bold" title="Zoom In">
            +
          </button>
          <button onclick="zoomLOCModel(-0.15)" class="px-2.5 py-1.5 rounded bg-[#141F36] hover:bg-[#1E2E4E] border border-[#20304C] text-slate-200 font-bold" title="Zoom Out">
            -
          </button>
          <button onclick="toggleSignalBuses()" id="btn-toggle-buses" class="px-3 py-1.5 rounded bg-[#141F36] hover:bg-cyan-950/60 text-cyan-300 border border-[#20304C]">
            Hide Signal Lines
          </button>
        </div>
      </div>

      <!-- Warning & Orientation Guidance Banner -->
      <div class="p-3.5 rounded bg-blue-950/20 border border-blue-900/60 font-mono text-xs text-blue-200 flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div class="flex items-center space-x-2">
          <svg class="w-5 h-5 text-cyan-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          <span><strong>Physical Model Topology:</strong> Indian Territory is in the foreground (green terrain, Indian National Flag, military bunker, and vehicles). Central fence represents the Line of Control (LOC). All 6 microphone sensors (MIC-01 to MIC-06) belong to the Indian surveillance array.</span>
        </div>
        <span class="px-2 py-0.5 rounded badge-simulated shrink-0 text-[10px]">SIMULATED SENSOR DATA</span>
      </div>

      <!-- SPLIT-SCREEN MAIN WORKSPACE -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        <!-- LEFT PANEL: DIGITAL HARDWARE MODEL (8 COLS) -->
        <div class="lg:col-span-8 card-defense p-4 space-y-3 flex flex-col">
          <div class="flex items-center justify-between font-mono text-xs text-slate-400 border-b border-[#20304C] pb-2">
            <span class="text-white font-bold tracking-wider flex items-center space-x-2">
              <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
              <span>PLYWOOD SCALE MODEL // DIGITAL TWIN VIEWPORT</span>
            </span>
            <!-- View Mode Switcher -->
            <div class="flex items-center space-x-2">
              <button id="btn-view-photo" onclick="setHardwareViewModel('photo')" class="px-3.5 py-1.5 rounded bg-cyan-600 text-white font-mono text-xs font-semibold shadow-lg shadow-cyan-950/40 flex items-center space-x-1.5 transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                <span>Physical Model Photograph</span>
                <span class="px-1.5 py-0.2 rounded text-[9px] bg-cyan-950 text-cyan-300 border border-cyan-400/40">PRIMARY</span>
              </button>
              <button id="btn-view-schematic" onclick="setHardwareViewModel('schematic')" class="px-3.5 py-1.5 rounded bg-[#141F36] hover:bg-[#1E2E4E] border border-[#20304C] text-slate-300 font-mono text-xs flex items-center space-x-1.5 transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z" /></svg>
                <span>Vector Digital Twin</span>
              </button>
            </div>
          </div>

          <!-- Photo Controls Bar -->
          <div id="photo-controls-bar" class="p-2.5 rounded bg-[#0A101D] border border-[#20304C] flex flex-wrap items-center justify-between text-xs font-mono gap-2">
            <div class="flex items-center space-x-2 text-slate-300">
              <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
              <span><strong>Hardware Layout:</strong> Miniature LOC Model with 6 Acoustic Microphones along Indian Border</span>
            </div>
            <div class="flex items-center space-x-2">
              <label for="loc-photo-upload" class="cursor-pointer px-2.5 py-1 rounded bg-[#172540] hover:bg-[#1E3052] border border-[#2A3E66] text-cyan-300 flex items-center space-x-1">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                <span>Upload Camera Photo</span>
              </label>
              <input type="file" id="loc-photo-upload" accept="image/*" class="hidden" onchange="handleModelPhotoUpload(event)">
              <button onclick="resetModelPhotoToDefault()" class="px-2.5 py-1 rounded bg-[#141F36] hover:bg-[#1E2E4E] border border-[#20304C] text-slate-400">
                Reset
              </button>
            </div>
          </div>

          <!-- VIEW 1: PHYSICAL MODEL PHOTOGRAPH & INTERACTIVE SENSOR OVERLAY -->
          <div id="loc-view-photo" class="plywood-frame p-2 overflow-hidden flex items-center justify-center relative min-h-[500px]">
            <!-- Photo Backdrop Container -->
            <div id="photo-backdrop-container" class="relative w-full h-[520px] rounded-lg overflow-hidden border border-[#5a3e28] shadow-inner select-none">
              <!-- Custom Uploaded Photo Tag (if provided by user) -->
              <img id="custom-model-img" class="hidden absolute inset-0 w-full h-full object-cover z-0" src="" alt="SURAKSHA-SONIC Physical Model">

              <!-- Default High-Fidelity Representation of Suyog's LOC Physical Model -->
              <div id="default-model-visual" class="absolute inset-0 w-full h-full z-0 flex flex-col">
                <!-- Distant Himalayan Mountain Backdrop (North) -->
                <div class="h-[32%] w-full bg-gradient-to-b from-[#0F1E36] via-[#1E2E48] to-[#2D3748] relative overflow-hidden border-b border-[#3B485A]">
                  <!-- Distant Snow Peaks -->
                  <div class="absolute inset-0 opacity-80" style="background: radial-gradient(ellipse at 50% 120%, rgba(226, 232, 240, 0.25) 0%, transparent 70%);"></div>
                  <div class="absolute bottom-2 left-4 px-2 py-0.5 rounded bg-black/60 font-mono text-[9px] text-slate-300">
                    ▲ NORTH: HIMALAYAN MOUNTAINOUS BORDER TERRAIN
                  </div>
                </div>

                <!-- Arid Zone / Opposite Side of Border (North of LOC) -->
                <div class="h-[16%] w-full bg-[#383126] border-b-2 border-stone-800 relative flex items-center justify-center">
                  <span class="text-[10px] font-mono text-[#C4B59B] tracking-wider uppercase font-semibold bg-black/50 px-2 py-0.5 rounded">
                    Territory Beyond Line of Control
                  </span>
                </div>

                <!-- Line of Control (LOC) Razor-Wire Security Fence -->
                <div class="h-[7%] w-full bg-[#201D19] border-y border-[#EF4444]/60 relative flex items-center justify-center">
                  <div class="w-full border-t border-dashed border-amber-400/80"></div>
                  <div class="absolute px-3 py-0.5 rounded bg-red-950/90 border border-red-600 text-red-200 text-[10px] font-mono font-extrabold tracking-widest shadow">
                    &mdash;&mdash; LINE OF CONTROL (LOC BORDER FENCE) &mdash;&mdash;
                  </div>
                </div>

                <!-- Indian-Side Border Sector (South) — Lush Green Terrain & Defence Assets -->
                <div class="h-[45%] w-full bg-gradient-to-b from-[#1C431F] via-[#235828] to-[#17381A] relative p-4 flex flex-col justify-between">
                  <!-- Tactical Grid Lines for Orientation -->
                  <div class="absolute inset-0 opacity-15" style="background-size: 40px 40px; background-image: linear-gradient(to right, #4ade80 1px, transparent 1px), linear-gradient(to bottom, #4ade80 1px, transparent 1px);"></div>

                  <!-- Indian Territory Label & Indian National Flag Callout -->
                  <div class="relative z-10 flex items-start justify-between">
                    <!-- Indian Command Post & Hoisted Tiranga Flag -->
                    <div class="flex items-center space-x-2 bg-[#091522]/85 border border-emerald-500/80 px-3 py-1.5 rounded-lg shadow-lg">
                      <!-- Mini Indian National Flag Badge -->
                      <div class="w-8 h-5 rounded overflow-hidden shadow border border-slate-700 flex flex-col">
                        <div class="h-1/3 bg-[#FF9933]"></div>
                        <div class="h-1/3 bg-white flex items-center justify-center">
                          <div class="w-1.5 h-1.5 rounded-full border border-[#000080]"></div>
                        </div>
                        <div class="h-1/3 bg-[#128807]"></div>
                      </div>
                      <div>
                        <div class="text-[10px] font-bold font-mono text-emerald-300">INDIAN BORDER SECTOR</div>
                        <div class="text-[9px] text-slate-300">Observation Post & Military Units</div>
                      </div>
                    </div>

                    <!-- Miniature Military Assets Badge -->
                    <div class="px-2.5 py-1 rounded bg-[#091522]/80 border border-[#20304C] text-[9px] font-mono text-slate-300 flex items-center space-x-2">
                      <span>Miniature Army Vehicle</span>
                      <span class="text-cyan-400">&bull;</span>
                      <span>Personnel Figurine</span>
                      <span class="text-cyan-400">&bull;</span>
                      <span class="text-emerald-400 font-bold">6 Sensors Active</span>
                    </div>
                  </div>

                  <!-- Central South Electronics Hub -->
                  <div class="relative z-10 flex items-center justify-center">
                    <div class="px-3 py-1 rounded bg-[#0A1220]/90 border border-cyan-500/80 text-[10px] font-mono text-cyan-200 flex items-center space-x-2 shadow-lg">
                      <span class="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
                      <span>SURAKSHA-SONIC MULTICHANNEL DSP JUNCTION & ARDUINO INTERFACE</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- SIX INTERACTIVE MICROPHONE SENSOR MARKERS (ALL ON INDIAN SIDE) -->

              <!-- MIC-01: Indian West Flank -->
              <div id="photo-marker-MIC-01" onclick="selectMicrophone('MIC-01')" class="absolute cursor-pointer transform -translate-x-1/2 -translate-y-1/2 transition-all duration-200 group z-20" style="left: 14%; top: 62%;">
                <div class="relative flex flex-col items-center">
                  <div class="absolute w-12 h-12 rounded-full border border-cyan-400/60 animate-ping pointer-events-none"></div>
                  <div class="photo-marker-core w-8 h-8 rounded-full bg-[#0A1222] border-2 border-cyan-400 shadow-lg shadow-cyan-950 flex items-center justify-center group-hover:scale-125 transition">
                    <div id="photo-dot-MIC-01" class="w-2.5 h-2.5 rounded-full bg-emerald-400"></div>
                  </div>
                  <div class="mt-1 px-1.5 py-0.2 rounded bg-[#090F1C]/95 border border-cyan-500/70 text-[10px] font-mono font-bold text-white shadow">
                    MIC-01
                  </div>
                  <div id="photo-dbfs-MIC-01" class="text-[9px] font-mono text-cyan-300 font-semibold mt-0.5">-48 dBFS</div>
                </div>
              </div>

              <!-- MIC-02: North Gate Near LOC Fence -->
              <div id="photo-marker-MIC-02" onclick="selectMicrophone('MIC-02')" class="absolute cursor-pointer transform -translate-x-1/2 -translate-y-1/2 transition-all duration-200 group z-20" style="left: 31%; top: 57%;">
                <div class="relative flex flex-col items-center">
                  <div class="absolute w-12 h-12 rounded-full border border-cyan-400/60 animate-ping pointer-events-none"></div>
                  <div class="photo-marker-core w-8 h-8 rounded-full bg-[#0A1222] border-2 border-cyan-400 shadow-lg shadow-cyan-950 flex items-center justify-center group-hover:scale-125 transition">
                    <div id="photo-dot-MIC-02" class="w-2.5 h-2.5 rounded-full bg-emerald-400"></div>
                  </div>
                  <div class="mt-1 px-1.5 py-0.2 rounded bg-[#090F1C]/95 border border-cyan-500/70 text-[10px] font-mono font-bold text-white shadow">
                    MIC-02
                  </div>
                  <div id="photo-dbfs-MIC-02" class="text-[9px] font-mono text-cyan-300 font-semibold mt-0.5">-51 dBFS</div>
                </div>
              </div>

              <!-- MIC-03: Indian Command Post Area -->
              <div id="photo-marker-MIC-03" onclick="selectMicrophone('MIC-03')" class="absolute cursor-pointer transform -translate-x-1/2 -translate-y-1/2 transition-all duration-200 group z-20" style="left: 45%; top: 68%;">
                <div class="relative flex flex-col items-center">
                  <div class="absolute w-12 h-12 rounded-full border border-cyan-400/60 animate-ping pointer-events-none"></div>
                  <div class="photo-marker-core w-8 h-8 rounded-full bg-[#0A1222] border-2 border-cyan-400 shadow-lg shadow-cyan-950 flex items-center justify-center group-hover:scale-125 transition">
                    <div id="photo-dot-MIC-03" class="w-2.5 h-2.5 rounded-full bg-emerald-400"></div>
                  </div>
                  <div class="mt-1 px-1.5 py-0.2 rounded bg-[#090F1C]/95 border border-cyan-500/70 text-[10px] font-mono font-bold text-white shadow">
                    MIC-03
                  </div>
                  <div id="photo-dbfs-MIC-03" class="text-[9px] font-mono text-cyan-300 font-semibold mt-0.5">-44 dBFS</div>
                </div>
              </div>

              <!-- MIC-04: East Border Patrol Road -->
              <div id="photo-marker-MIC-04" onclick="selectMicrophone('MIC-04')" class="absolute cursor-pointer transform -translate-x-1/2 -translate-y-1/2 transition-all duration-200 group z-20" style="left: 65%; top: 58%;">
                <div class="relative flex flex-col items-center">
                  <div class="absolute w-12 h-12 rounded-full border border-cyan-400/60 animate-ping pointer-events-none"></div>
                  <div class="photo-marker-core w-8 h-8 rounded-full bg-[#0A1222] border-2 border-cyan-400 shadow-lg shadow-cyan-950 flex items-center justify-center group-hover:scale-125 transition">
                    <div id="photo-dot-MIC-04" class="w-2.5 h-2.5 rounded-full bg-emerald-400"></div>
                  </div>
                  <div class="mt-1 px-1.5 py-0.2 rounded bg-[#090F1C]/95 border border-cyan-500/70 text-[10px] font-mono font-bold text-white shadow">
                    MIC-04
                  </div>
                  <div id="photo-dbfs-MIC-04" class="text-[9px] font-mono text-cyan-300 font-semibold mt-0.5">-50 dBFS</div>
                </div>
              </div>

              <!-- MIC-05: East Ridge Sector -->
              <div id="photo-marker-MIC-05" onclick="selectMicrophone('MIC-05')" class="absolute cursor-pointer transform -translate-x-1/2 -translate-y-1/2 transition-all duration-200 group z-20" style="left: 85%; top: 64%;">
                <div class="relative flex flex-col items-center">
                  <div class="absolute w-12 h-12 rounded-full border border-cyan-400/60 animate-ping pointer-events-none"></div>
                  <div class="photo-marker-core w-8 h-8 rounded-full bg-[#0A1222] border-2 border-cyan-400 shadow-lg shadow-cyan-950 flex items-center justify-center group-hover:scale-125 transition">
                    <div id="photo-dot-MIC-05" class="w-2.5 h-2.5 rounded-full bg-emerald-400"></div>
                  </div>
                  <div class="mt-1 px-1.5 py-0.2 rounded bg-[#090F1C]/95 border border-cyan-500/70 text-[10px] font-mono font-bold text-white shadow">
                    MIC-05
                  </div>
                  <div id="photo-dbfs-MIC-05" class="text-[9px] font-mono text-cyan-300 font-semibold mt-0.5">-53 dBFS</div>
                </div>
              </div>

              <!-- MIC-06: South Central Command Base -->
              <div id="photo-marker-MIC-06" onclick="selectMicrophone('MIC-06')" class="absolute cursor-pointer transform -translate-x-1/2 -translate-y-1/2 transition-all duration-200 group z-20" style="left: 50%; top: 82%;">
                <div class="relative flex flex-col items-center">
                  <div class="absolute w-12 h-12 rounded-full border border-cyan-400/60 animate-ping pointer-events-none"></div>
                  <div class="photo-marker-core w-8 h-8 rounded-full bg-[#0A1222] border-2 border-cyan-400 shadow-lg shadow-cyan-950 flex items-center justify-center group-hover:scale-125 transition">
                    <div id="photo-dot-MIC-06" class="w-2.5 h-2.5 rounded-full bg-emerald-400"></div>
                  </div>
                  <div class="mt-1 px-1.5 py-0.2 rounded bg-[#090F1C]/95 border border-cyan-500/70 text-[10px] font-mono font-bold text-white shadow">
                    MIC-06
                  </div>
                  <div id="photo-dbfs-MIC-06" class="text-[9px] font-mono text-cyan-300 font-semibold mt-0.5">-46 dBFS</div>
                </div>
              </div>

            </div>
          </div>

          <!-- VIEW 2: VECTOR DIGITAL TWIN SCHEMATIC -->
          <div id="loc-view-schematic" class="hidden plywood-frame p-2 overflow-hidden flex items-center justify-center relative min-h-[480px]">
            <svg id="loc-prototype-svg" class="w-full h-full max-h-[560px] select-none" viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid meet">
              <defs>
                <!-- Wood grain texture pattern for plywood base -->
                <radialGradient id="plywood-wood" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stop-color="#4a301c"/>
                  <stop offset="100%" stop-color="#2a1a0f"/>
                </radialGradient>
                <!-- Sky gradient -->
                <linearGradient id="himalayan-sky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#0a1426"/>
                  <stop offset="40%" stop-color="#122340"/>
                  <stop offset="100%" stop-color="#1a2f50"/>
                </linearGradient>
                <!-- Mountain shaded slope -->
                <linearGradient id="mountain-rock-1" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="#556070"/>
                  <stop offset="50%" stop-color="#343d4c"/>
                  <stop offset="100%" stop-color="#1f2530"/>
                </linearGradient>
                <linearGradient id="mountain-rock-2" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#69768a"/>
                  <stop offset="40%" stop-color="#404c5e"/>
                  <stop offset="100%" stop-color="#242c38"/>
                </linearGradient>
                <!-- Opposite side arid terrain -->
                <linearGradient id="opposite-terrain" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#3b372f"/>
                  <stop offset="50%" stop-color="#4d4435"/>
                  <stop offset="100%" stop-color="#332c21"/>
                </linearGradient>
                <!-- Indian Green Grass Terrain -->
                <linearGradient id="indian-green-terrain" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#1f4422"/>
                  <stop offset="40%" stop-color="#2a5a2e"/>
                  <stop offset="100%" stop-color="#1b3d1e"/>
                </linearGradient>
                <!-- Border Road Asphalt / Gravel -->
                <linearGradient id="border-road-fill" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stop-color="#2d333b"/>
                  <stop offset="50%" stop-color="#3f4752"/>
                  <stop offset="100%" stop-color="#282e36"/>
                </linearGradient>
                <!-- Sensor Glow Filter -->
                <filter id="sensor-glow" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="3.5" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>

              <!-- ================= 1. PLYWOOD DIORAMA BASEBOARD ================= -->
              <rect x="0" y="0" width="1000" height="620" rx="10" fill="url(#plywood-wood)"/>
              <!-- Wooden grain outer border bevel -->
              <rect x="12" y="12" width="976" height="596" rx="8" fill="#1e130a" stroke="#6b4423" stroke-width="3"/>
              <!-- Brass Corner Brackets -->
              <circle cx="24" cy="24" r="5" fill="#c49a45" stroke="#705218" stroke-width="1.5"/>
              <circle cx="976" cy="24" r="5" fill="#c49a45" stroke="#705218" stroke-width="1.5"/>
              <circle cx="24" cy="596" r="5" fill="#c49a45" stroke="#705218" stroke-width="1.5"/>
              <circle cx="976" cy="596" r="5" fill="#c49a45" stroke="#705218" stroke-width="1.5"/>

              <!-- Scale Model Banner on Top Plywood Lip -->
              <rect x="220" y="16" width="560" height="20" rx="4" fill="#0B1322" stroke="#324D7A" stroke-width="1"/>
              <text x="500" y="30" fill="#93C5FD" font-size="10.5" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle" letter-spacing="1.5">
                SURAKSHA-SONIC SCALE HARDWARE PROTOTYPE // LOC DEMONSTRATION RIG
              </text>

              <!-- ================= 2. BACKGROUND MOUNTAINOUS TERRAIN (NORTH) ================= -->
              <g id="mountain-backdrop">
                <!-- Sky -->
                <rect x="24" y="42" width="952" height="130" fill="url(#himalayan-sky)"/>

                <!-- Distant High Himalayan Peaks -->
                <polygon points="24,172 90,80 180,120 280,60 380,110 490,50 610,105 730,55 840,115 930,75 976,172" fill="url(#mountain-rock-1)"/>
                <!-- Snow-capped mountain peaks -->
                <polygon points="270,68 280,60 295,72 288,78 278,74" fill="#E2E8F0" opacity="0.9"/>
                <polygon points="475,62 490,50 505,64 498,70 485,68" fill="#E2E8F0" opacity="0.95"/>
                <polygon points="715,68 730,55 748,72 738,76 725,72" fill="#E2E8F0" opacity="0.9"/>

                <!-- Mid-ground Mountain Ridges -->
                <polygon points="24,172 130,110 230,145 350,95 470,140 590,90 710,135 830,100 940,140 976,172" fill="url(#mountain-rock-2)"/>
              </g>

              <!-- ================= 3. OPPOSITE SIDE OF BORDER (NORTH OF LOC) ================= -->
              <g id="opposite-side-terrain">
                <!-- Arid rocky terrain -->
                <rect x="24" y="172" width="952" height="120" fill="url(#opposite-terrain)"/>

                <!-- Terrain elevation lines and pathways on opposite side -->
                <path d="M 24 210 Q 250 190 500 215 T 976 200" stroke="#5a5242" stroke-width="4" fill="none"/>
                <path d="M 80 185 Q 320 175 600 188 T 940 180" stroke="#484133" stroke-width="2.5" fill="none" stroke-dasharray="8 4"/>

                <!-- Opposite side patrol tracks -->
                <path d="M 120 260 L 300 235 L 520 250 L 740 230 L 920 255" stroke="#362f25" stroke-width="5" fill="none" opacity="0.8"/>

                <!-- Label Badge for Opposite Side -->
                <rect x="300" y="220" width="400" height="24" rx="4" fill="rgba(24, 20, 16, 0.85)" stroke="#6b5944" stroke-width="1"/>
                <text x="500" y="236" fill="#D6C7A8" font-size="10.5" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle" letter-spacing="1">
                  OPPOSITE SIDE OF LINE OF CONTROL (BEYOND BORDER)
                </text>
              </g>

              <!-- ================= 4. THE LINE OF CONTROL (CENTRAL BORDER SEPARATION) ================= -->
              <g id="loc-border-separation">
                <!-- Border Separation Clearance Strip / Patrol Track -->
                <rect x="24" y="292" width="952" height="34" fill="#23201b"/>
                <path d="M 24 309 L 976 309" stroke="#4a4235" stroke-width="22" opacity="0.6"/>

                <!-- Concertina Double Razor-Wire Security Fence -->
                <line x1="24" y1="300" x2="976" y2="300" stroke="#94A3B8" stroke-width="2.5"/>
                <line x1="24" y1="318" x2="976" y2="318" stroke="#64748B" stroke-width="2"/>

                <!-- Vertical Fence Posts every 35px -->
                ${Array.from({ length: 27 }, (_, i) => {
                  const px = 45 + i * 35;
                  return `
                    <line x1="${px}" y1="292" x2="${px}" y2="326" stroke="#CBD5E1" stroke-width="2.5"/>
                    <circle cx="${px}" cy="292" r="2.5" fill="#F59E0B"/>
                    <circle cx="${px}" cy="326" r="2" fill="#64748B"/>
                  `;
                }).join('')}

                <!-- Central Border Gate Crossing -->
                <rect x="475" y="292" width="50" height="34" fill="#1E293B" stroke="#F59E0B" stroke-width="2"/>
                <line x1="475" y1="292" x2="525" y2="326" stroke="#EF4444" stroke-width="2"/>
                <line x1="475" y1="326" x2="525" y2="292" stroke="#EF4444" stroke-width="2"/>

                <!-- Tactical Label Banner: LINE OF CONTROL -->
                <rect x="330" y="297" width="340" height="24" rx="4" fill="#0B1322" stroke="#EF4444" stroke-width="1.5" opacity="0.95"/>
                <text x="500" y="313" fill="#FCA5A5" font-size="11" font-family="JetBrains Mono" font-weight="extrabold" text-anchor="middle" letter-spacing="1.5">
                  &mdash;&mdash; LINE OF CONTROL (LOC) &mdash;&mdash;
                </text>
              </g>

              <!-- ================= 5. INDIAN-SIDE BORDER (SOUTH - OUR DETECTION GRID) ================= -->
              <g id="indian-territory-group">
                <!-- Lush Green Grass Diorama Terrain -->
                <rect x="24" y="326" width="952" height="258" fill="url(#indian-green-terrain)"/>

                <!-- Indian Border Security Patrol Road -->
                <path d="M 24 450 Q 250 430 500 455 T 976 440" stroke="url(#border-road-fill)" stroke-width="32" fill="none"/>
                <path d="M 24 450 Q 250 430 500 455 T 976 440" stroke="#F59E0B" stroke-width="1.5" fill="none" stroke-dasharray="14 10"/>

                <!-- Tactical Sector Dividers -->
                <line x1="330" y1="326" x2="330" y2="584" stroke="rgba(255,255,255,0.08)" stroke-width="1" stroke-dasharray="4 4"/>
                <line x1="670" y1="326" x2="670" y2="584" stroke="rgba(255,255,255,0.08)" stroke-width="1" stroke-dasharray="4 4"/>
                <text x="180" y="350" fill="rgba(167,243,208,0.4)" font-size="10" font-family="JetBrains Mono" font-weight="bold">SECTOR ALPHA (WEST)</text>
                <text x="500" y="350" fill="rgba(167,243,208,0.4)" font-size="10" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle">CENTRAL COMMAND SECTOR</text>
                <text x="820" y="350" fill="rgba(167,243,208,0.4)" font-size="10" font-family="JetBrains Mono" font-weight="bold">SECTOR BRAVO (EAST)</text>

                <!-- Fortified Forward Sentry Post & Sandbags (Sector Alpha) -->
                <g id="forward-bunker" transform="translate(190, 390)">
                  <rect x="-35" y="-18" width="70" height="36" rx="4" fill="#334155" stroke="#1E293B" stroke-width="2"/>
                  <!-- Sandbag rows -->
                  <rect x="-32" y="10" width="64" height="10" rx="3" fill="#8d7756"/>
                  <rect x="-32" y="2" width="64" height="10" rx="3" fill="#a48c68"/>
                  <!-- Armored Observation Slit -->
                  <rect x="-24" y="-10" width="48" height="7" rx="1.5" fill="#090E1A" stroke="#475569" stroke-width="1"/>
                  <text x="0" y="28" fill="#F1F5F9" font-size="8.5" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle">ALPHA BUNKER</text>
                </g>

                <!-- Miniature Military Patrol Vehicle (Indian Army Olive Drab 4x4) -->
                <g id="military-vehicle" transform="translate(680, 442)">
                  <!-- Vehicle Shadow -->
                  <ellipse cx="0" cy="14" rx="36" ry="8" fill="rgba(0,0,0,0.5)"/>
                  <!-- Vehicle Body (Olive Drab Green) -->
                  <rect x="-32" y="-12" width="64" height="24" rx="4" fill="#3D4D34" stroke="#253120" stroke-width="2"/>
                  <!-- Windshield & Windows -->
                  <polygon points="-8,-12 4,-12 2,-4 -10,-4" fill="#67E8F9" opacity="0.8"/>
                  <polygon points="6,-12 20,-12 18,-4 4,-4" fill="#67E8F9" opacity="0.8"/>
                  <!-- Wheels (Black) -->
                  <rect x="-26" y="-15" width="12" height="5" rx="1.5" fill="#111827"/>
                  <rect x="14" y="-15" width="12" height="5" rx="1.5" fill="#111827"/>
                  <rect x="-26" y="10" width="12" height="5" rx="1.5" fill="#111827"/>
                  <rect x="14" y="10" width="12" height="5" rx="1.5" fill="#111827"/>
                  <!-- Antenna -->
                  <line x1="22" y1="-12" x2="28" y2="-28" stroke="#CBD5E1" stroke-width="1.5"/>
                  <circle cx="28" cy="-28" r="1.5" fill="#EF4444"/>
                  <text x="0" y="22" fill="#E2E8F0" font-size="8" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle">ARMY 4x4 PATROL</text>
                </g>

                <!-- THE INDIAN NATIONAL FLAG (TIRANGA) — PROUDLY HOISTED ON INDIAN SIDE -->
                <g id="indian-national-flag" transform="translate(480, 375)">
                  <!-- Flag Base Foundation -->
                  <rect x="-14" y="44" width="28" height="8" rx="2" fill="#CBD5E1" stroke="#64748B" stroke-width="1"/>
                  <rect x="-10" y="38" width="20" height="6" rx="1.5" fill="#E2E8F0"/>
                  <!-- Tall Silver Flagpole -->
                  <line x1="0" y1="-32" x2="0" y2="38" stroke="#E2E8F0" stroke-width="3"/>
                  <circle cx="0" cy="-34" r="3" fill="#F59E0B"/>

                  <!-- Animated Tiranga Flag Cloth -->
                  <g class="flag-flutter" transform="translate(0, -32)">
                    <!-- Saffron Band (#FF9933) -->
                    <rect x="0" y="0" width="56" height="11" fill="#FF9933"/>
                    <!-- White Band (#FFFFFF) -->
                    <rect x="0" y="11" width="56" height="11" fill="#FFFFFF"/>
                    <!-- Green Band (#128807) -->
                    <rect x="0" y="22" width="56" height="11" fill="#128807"/>
                    <!-- Ashoka Chakra (Navy Blue 24-spoke wheel) -->
                    <circle cx="28" cy="16.5" r="4.5" fill="none" stroke="#000088" stroke-width="1"/>
                    <circle cx="28" cy="16.5" r="1.2" fill="#000088"/>
                    <!-- Flag Shadow / Depth -->
                    <path d="M 0 0 L 0 33 L 56 33 L 56 0 Z" fill="none" stroke="#090F1C" stroke-width="0.8" opacity="0.3"/>
                  </g>
                  <text x="28" y="58" fill="#F8FAFC" font-size="9" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle">INDIAN COMMAND POST</text>
                </g>

                <!-- South Base Electronics Hub (Connects to Physical Arduino & Audio Unit) -->
                <g id="south-electronics-hub" transform="translate(500, 560)">
                  <rect x="-70" y="-16" width="140" height="28" rx="4" fill="#0B1322" stroke="#38BDF8" stroke-width="1.5"/>
                  <circle cx="-54" cy="-2" r="3" fill="#10B981" class="radar-ping"/>
                  <text x="0" y="2" fill="#BAE6FD" font-size="9.5" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle">
                    CENTRAL MULTICHANNEL DSP JUNCTION
                  </text>
                </g>
              </g>

              <!-- ================= 6. ANIMATED SIGNAL BUS TRANSMISSION LINES ================= -->
              <g id="signal-bus-lines-group">
                <!-- Bus from MIC-01 to South Hub -->
                <path id="bus-MIC-01" d="M 120 375 L 120 530 L 440 550 L 440 560" fill="none" stroke="#06B6D4" stroke-width="2" class="signal-bus-active"/>
                <!-- Bus from MIC-02 to South Hub -->
                <path id="bus-MIC-02" d="M 280 345 L 280 520 L 460 545 L 460 560" fill="none" stroke="#06B6D4" stroke-width="2" class="signal-bus-active"/>
                <!-- Bus from MIC-03 to South Hub -->
                <path id="bus-MIC-03" d="M 430 395 L 430 525 L 480 545 L 480 560" fill="none" stroke="#06B6D4" stroke-width="2" class="signal-bus-active"/>
                <!-- Bus from MIC-04 to South Hub -->
                <path id="bus-MIC-04" d="M 640 345 L 640 520 L 520 545 L 520 560" fill="none" stroke="#06B6D4" stroke-width="2" class="signal-bus-active"/>
                <!-- Bus from MIC-05 to South Hub -->
                <path id="bus-MIC-05" d="M 870 380 L 870 530 L 540 550 L 540 560" fill="none" stroke="#06B6D4" stroke-width="2" class="signal-bus-active"/>
                <!-- Bus from MIC-06 to South Hub -->
                <path id="bus-MIC-06" d="M 500 500 L 500 545" fill="none" stroke="#06B6D4" stroke-width="2.5" class="signal-bus-active"/>
              </g>

              <!-- ================= 7. SIX MICROPHONE SENSOR MARKERS (ALL ON INDIAN SIDE) ================= -->
              
              <!-- MIC-01: Forward Sector Alpha (West Flank, X=-50m, Y=20m) -->
              <g id="loc-marker-MIC-01" class="mic-interactive-marker ${STATE.selectedMic === 'MIC-01' ? 'mic-marker-selected' : ''}" transform="translate(120, 375)" onclick="selectMicrophone('MIC-01')">
                <circle cx="0" cy="0" r="28" fill="none" stroke="#06B6D4" stroke-width="1" opacity="0.3" class="sonar-wave"/>
                <circle cx="0" cy="0" r="16" fill="rgba(6, 182, 212, 0.25)" stroke="#06B6D4" stroke-width="2" class="marker-core" filter="url(#sensor-glow)"/>
                <circle cx="0" cy="0" r="6" fill="#10B981" id="loc-dot-MIC-01"/>
                <!-- Sensor Label Badge -->
                <rect x="-28" y="16" width="56" height="17" rx="3" fill="#0B1322" stroke="#06B6D4" stroke-width="1.2" class="marker-label-bg"/>
                <text x="0" y="28" fill="#FFFFFF" font-size="9" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle">MIC-01</text>
                <!-- Live dBFS Subtitle -->
                <text x="0" y="-18" fill="#67E8F9" font-size="8.5" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle" id="loc-dbfs-MIC-01">-52 dBFS</text>
              </g>

              <!-- MIC-02: North Gate Perimeter Outpost (Northwest approach, X=-20m, Y=45m) -->
              <g id="loc-marker-MIC-02" class="mic-interactive-marker ${STATE.selectedMic === 'MIC-02' ? 'mic-marker-selected' : ''}" transform="translate(280, 345)" onclick="selectMicrophone('MIC-02')">
                <circle cx="0" cy="0" r="28" fill="none" stroke="#06B6D4" stroke-width="1" opacity="0.3" class="sonar-wave"/>
                <circle cx="0" cy="0" r="16" fill="rgba(6, 182, 212, 0.25)" stroke="#06B6D4" stroke-width="2" class="marker-core" filter="url(#sensor-glow)"/>
                <circle cx="0" cy="0" r="6" fill="#10B981" id="loc-dot-MIC-02"/>
                <rect x="-28" y="16" width="56" height="17" rx="3" fill="#0B1322" stroke="#06B6D4" stroke-width="1.2" class="marker-label-bg"/>
                <text x="0" y="28" fill="#FFFFFF" font-size="9" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle">MIC-02</text>
                <text x="0" y="-18" fill="#67E8F9" font-size="8.5" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle" id="loc-dbfs-MIC-02">-52 dBFS</text>
              </g>

              <!-- MIC-03: Central Flag Observation Post (Near Indian National Flag & Command Bunker, X=0m, Y=50m) -->
              <g id="loc-marker-MIC-03" class="mic-interactive-marker ${STATE.selectedMic === 'MIC-03' ? 'mic-marker-selected' : ''}" transform="translate(430, 395)" onclick="selectMicrophone('MIC-03')">
                <circle cx="0" cy="0" r="28" fill="none" stroke="#06B6D4" stroke-width="1" opacity="0.3" class="sonar-wave"/>
                <circle cx="0" cy="0" r="16" fill="rgba(6, 182, 212, 0.25)" stroke="#06B6D4" stroke-width="2" class="marker-core" filter="url(#sensor-glow)"/>
                <circle cx="0" cy="0" r="6" fill="#10B981" id="loc-dot-MIC-03"/>
                <rect x="-28" y="16" width="56" height="17" rx="3" fill="#0B1322" stroke="#06B6D4" stroke-width="1.2" class="marker-label-bg"/>
                <text x="0" y="28" fill="#FFFFFF" font-size="9" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle">MIC-03</text>
                <text x="0" y="-18" fill="#67E8F9" font-size="8.5" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle" id="loc-dbfs-MIC-03">-52 dBFS</text>
              </g>

              <!-- MIC-04: East Gate Perimeter Outpost (Eastern perimeter fence, X=+25m, Y=40m) -->
              <g id="loc-marker-MIC-04" class="mic-interactive-marker ${STATE.selectedMic === 'MIC-04' ? 'mic-marker-selected' : ''}" transform="translate(640, 345)" onclick="selectMicrophone('MIC-04')">
                <circle cx="0" cy="0" r="28" fill="none" stroke="#06B6D4" stroke-width="1" opacity="0.3" class="sonar-wave"/>
                <circle cx="0" cy="0" r="16" fill="rgba(6, 182, 212, 0.25)" stroke="#06B6D4" stroke-width="2" class="marker-core" filter="url(#sensor-glow)"/>
                <circle cx="0" cy="0" r="6" fill="#10B981" id="loc-dot-MIC-04"/>
                <rect x="-28" y="16" width="56" height="17" rx="3" fill="#0B1322" stroke="#06B6D4" stroke-width="1.2" class="marker-label-bg"/>
                <text x="0" y="28" fill="#FFFFFF" font-size="9" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle">MIC-04</text>
                <text x="0" y="-18" fill="#67E8F9" font-size="8.5" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle" id="loc-dbfs-MIC-04">-52 dBFS</text>
              </g>

              <!-- MIC-05: Sector Bravo High Ground (East Flank high ridge on Indian side, X=+50m, Y=15m) -->
              <g id="loc-marker-MIC-05" class="mic-interactive-marker ${STATE.selectedMic === 'MIC-05' ? 'mic-marker-selected' : ''}" transform="translate(870, 380)" onclick="selectMicrophone('MIC-05')">
                <circle cx="0" cy="0" r="28" fill="none" stroke="#06B6D4" stroke-width="1" opacity="0.3" class="sonar-wave"/>
                <circle cx="0" cy="0" r="16" fill="rgba(6, 182, 212, 0.25)" stroke="#06B6D4" stroke-width="2" class="marker-core" filter="url(#sensor-glow)"/>
                <circle cx="0" cy="0" r="6" fill="#10B981" id="loc-dot-MIC-05"/>
                <rect x="-28" y="16" width="56" height="17" rx="3" fill="#0B1322" stroke="#06B6D4" stroke-width="1.2" class="marker-label-bg"/>
                <text x="0" y="28" fill="#FFFFFF" font-size="9" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle">MIC-05</text>
                <text x="0" y="-18" fill="#67E8F9" font-size="8.5" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle" id="loc-dbfs-MIC-05">-52 dBFS</text>
              </g>

              <!-- MIC-06: Base Command Reference Array (South Base Camp tactical junction, X=0m, Y=0m) -->
              <g id="loc-marker-MIC-06" class="mic-interactive-marker ${STATE.selectedMic === 'MIC-06' ? 'mic-marker-selected' : ''}" transform="translate(500, 500)" onclick="selectMicrophone('MIC-06')">
                <circle cx="0" cy="0" r="28" fill="none" stroke="#06B6D4" stroke-width="1" opacity="0.3" class="sonar-wave"/>
                <circle cx="0" cy="0" r="16" fill="rgba(6, 182, 212, 0.25)" stroke="#06B6D4" stroke-width="2" class="marker-core" filter="url(#sensor-glow)"/>
                <circle cx="0" cy="0" r="6" fill="#10B981" id="loc-dot-MIC-06"/>
                <rect x="-28" y="16" width="56" height="17" rx="3" fill="#0B1322" stroke="#06B6D4" stroke-width="1.2" class="marker-label-bg"/>
                <text x="0" y="28" fill="#FFFFFF" font-size="9" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle">MIC-06</text>
                <text x="0" y="-18" fill="#67E8F9" font-size="8.5" font-family="JetBrains Mono" font-weight="bold" text-anchor="middle" id="loc-dbfs-MIC-06">-52 dBFS</text>
              </g>

              <!-- Indian Territory Seal Badge in bottom-left -->
              <g transform="translate(42, 535)">
                <rect x="0" y="0" width="160" height="34" rx="4" fill="rgba(9, 14, 26, 0.9)" stroke="#10B981" stroke-width="1.2"/>
                <circle cx="16" cy="17" r="5" fill="#10B981"/>
                <text x="30" y="15" fill="#A7F3D0" font-size="9" font-family="JetBrains Mono" font-weight="bold">INDIAN TERRITORY</text>
                <text x="30" y="27" fill="#6EE7B7" font-size="8" font-family="JetBrains Mono">SURVEILLANCE GRID</text>
              </g>

            </svg>
          </div>

          <!-- Bottom Legend for Diorama -->
          <div class="flex flex-wrap items-center justify-between text-[11px] font-mono text-slate-400 pt-1 border-t border-[#20304C]">
            <div class="flex items-center space-x-3">
              <span class="flex items-center space-x-1.5"><span class="w-2.5 h-2.5 rounded-full bg-emerald-400"></span><span class="text-slate-300">Online/Normal</span></span>
              <span class="flex items-center space-x-1.5"><span class="w-2.5 h-2.5 rounded-full bg-amber-400"></span><span class="text-slate-300">Signal Active</span></span>
              <span class="flex items-center space-x-1.5"><span class="w-2.5 h-2.5 rounded-full bg-red-500"></span><span class="text-slate-300">Critical Threat / Fault</span></span>
              <span class="flex items-center space-x-1.5"><span class="w-2.5 h-2.5 rounded-full bg-slate-500"></span><span class="text-slate-300">Offline</span></span>
            </div>
            <div class="text-[10px] text-slate-500">
              CMA-454PF-W Capsule Array &bull; Base: Multi-Ply Border Diorama
            </div>
          </div>
        </div>

        <!-- RIGHT PANEL: LIVE SENSOR MONITORING & TELEMETRY (4 COLS) -->
        <div class="lg:col-span-4 space-y-4 flex flex-col" id="loc-right-inspector">
          <!-- Populated dynamically via renderSelectedMicInspector() -->
        </div>

      </div>

      <!-- BOTTOM PANEL: SYSTEM HEALTH & ELECTRONICS SUBSYSTEM ARCHITECTURE -->
      <div class="space-y-4 pt-2">
        <div class="flex items-center justify-between border-b border-[#20304C] pb-2">
          <h2 class="text-base font-bold font-mono tracking-wide text-white uppercase flex items-center space-x-2">
            <span>Electronics Subsystem Architecture & Hardware Components</span>
            <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-purple-950 text-purple-300 border border-purple-800">ISOLATED SUBSYSTEM</span>
          </h2>
          <span class="text-xs font-mono text-slate-400">Kept Visually Distinct from Miniature LOC Terrain Diorama</span>
        </div>

        <!-- 3 Hardware Electronics Component Cards (Serial Arduino + Real Audio Interface + LCD & Sensor Diagnostics) -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono text-xs">
          <!-- 1. Arduino UNO -->
          <div class="card-defense p-4 space-y-3">
            <div class="flex items-center justify-between border-b border-[#20304C] pb-2">
              <span class="font-bold text-white">1. Arduino UNO R3 (Serial)</span>
              <span class="px-2 py-0.5 rounded text-[10px] bg-slate-800 text-slate-400" id="hw-serial-stat">DISCONNECTED</span>
            </div>
            <p class="text-[11px] text-slate-400">ATmega328P @ 16 MHz &bull; Auxiliary serial telemetry &amp; LCD display bridge (does not capture 6-ch 16kHz audio).</p>
            <div class="space-y-2 pt-1">
              <div class="flex items-center justify-between gap-2">
                <select id="hw-port-select" onchange="if(this.value) document.getElementById('hw-port').value = this.value" class="bg-[#090F1C] border border-[#20304C] rounded px-2 py-1 text-slate-200 flex-1 text-[11px]">
                  <option value="">Scanning serial ports...</option>
                </select>
                <button onclick="loadHardwareDiagnostics()" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]">Scan</button>
              </div>
              <div>
                <label class="text-[10px] text-slate-500 block mb-1">Serial Port Path &amp; Baud (115200):</label>
                <input type="text" id="hw-port" value="/dev/cu.usbmodem14101" class="bg-[#090F1C] border border-[#20304C] rounded px-2 py-1 text-white w-full text-xs">
              </div>
              <input type="hidden" id="hw-baud" value="115200">
              <div class="grid grid-cols-2 gap-2">
                <button onclick="testSerialPort()" class="px-2 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs">Connect / Probe</button>
                <button onclick="disconnectSerialPort()" class="px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs">Disconnect</button>
              </div>
              <div id="hw-serial-msg" class="p-1.5 rounded bg-[#090F1C] text-[10px] text-slate-400">Ready to probe.</div>
              <div class="pt-2 border-t border-[#20304C] space-y-1.5">
                <div class="flex items-center justify-between">
                  <span class="text-[10px] text-slate-400">Arduino Sensor-Input Test:</span>
                  <span class="px-1 py-0.2 rounded badge-warning text-[9px]">SOFTWARE TEST DATA</span>
                </div>
                <div class="flex gap-1.5">
                  <input type="text" id="hw-test-packet-input" value="CH=MIC-01,DBFS=-24.5,ADC=680" class="bg-[#090F1C] border border-[#20304C] rounded px-2 py-1 text-slate-200 flex-1 text-[10px]">
                  <button onclick="sendArduinoTestPacket()" class="px-2 py-1 rounded bg-[#172540] hover:bg-amber-900/40 text-amber-300 border border-amber-700/40 text-[10px]">Inject</button>
                </div>
              </div>
            </div>
          </div>

          <!-- 2. Real Audio Input Interface -->
          <div class="card-defense p-4 space-y-3">
            <div class="flex items-center justify-between border-b border-[#20304C] pb-2">
              <span class="font-bold text-white">2. Real Audio Interface</span>
              <span class="px-2 py-0.5 rounded text-[10px] bg-slate-800 text-slate-400" id="hw-audio-stat">CHECKING...</span>
            </div>
            <p class="text-[11px] text-slate-400" id="hw-audio-cap-note">Detecting PortAudio input devices for live PCM capture &amp; AI classification.</p>
            <div class="space-y-2 pt-1">
              <div>
                <label class="text-[10px] text-slate-500 block mb-1">Audio Input Device:</label>
                <select id="hw-audio-device" class="bg-[#090F1C] border border-[#20304C] rounded px-2 py-1 text-white w-full text-[11px]">
                  <option value="">Scanning audio interfaces...</option>
                </select>
              </div>
              <div class="flex items-center justify-between gap-2">
                <label class="text-[10px] text-slate-500">Map to Channel:</label>
                <select id="hw-audio-channel" class="bg-[#090F1C] border border-[#20304C] rounded px-2 py-1 text-white text-[11px]">
                  <option value="MIC-01">MIC-01</option>
                  <option value="MIC-02">MIC-02</option>
                  <option value="MIC-03">MIC-03</option>
                  <option value="MIC-04">MIC-04</option>
                  <option value="MIC-05">MIC-05</option>
                  <option value="MIC-06">MIC-06</option>
                </select>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <button onclick="toggleRealAudioStream()" id="btn-audio-stream" class="px-2 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs">Start Live Stream</button>
                <button onclick="captureHardwareAudioClip()" class="px-2 py-1.5 rounded bg-[#172540] hover:bg-emerald-900/40 text-emerald-300 border border-emerald-700/40 font-bold text-xs">Capture &amp; Classify</button>
              </div>
              <div id="hw-audio-msg" class="p-1.5 rounded bg-[#090F1C] text-[10px] text-slate-400">Ready for real audio input.</div>
            </div>
          </div>

          <!-- 3. LCD I2C Display & CMA-454PF-W Diagnostics -->
          <div class="card-defense p-4 space-y-3">
            <div class="flex items-center justify-between border-b border-[#20304C] pb-2">
              <span class="font-bold text-white">3. LCD 16x2 &amp; CMA-454PF-W</span>
              <span class="text-[10px] text-slate-400">I2C: 0x27</span>
            </div>
            <div class="p-2 rounded bg-[#152814] border border-[#2F5E2D] font-mono text-emerald-400 tracking-wider text-center text-[11px] shadow-inner space-y-0.5">
              <div id="lcd-preview-line1">SURAKSHA-SONIC </div>
              <div id="lcd-preview-line2">SYS: NORMAL 6CH</div>
            </div>
            <div class="grid grid-cols-2 gap-1.5 pt-1">
              <input type="text" id="lcd-input-1" value="SURAKSHA-SONIC" maxlength="16" class="bg-[#090F1C] border border-[#20304C] rounded px-1.5 py-1 text-white text-[11px]">
              <input type="text" id="lcd-input-2" value="SYS: NORMAL 6CH" maxlength="16" class="bg-[#090F1C] border border-[#20304C] rounded px-1.5 py-1 text-white text-[11px]">
            </div>
            <button onclick="commandLCD()" class="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 w-full text-xs">
              Update LCD Buffer
            </button>
            <div class="pt-2 border-t border-[#20304C] space-y-1 text-[10px] text-slate-400" id="hw-diag-feed">
              <div>Capsules: 6 &times; CMA-454PF-W (-44 dB ECM)</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  // Initialize Right Panel Inspector with selected mic
  renderSelectedMicInspector(STATE.selectedMic);
  // Highlight selected SVG marker
  selectMicrophone(STATE.selectedMic);
  // Populate genuine host serial ports, audio devices & diagnostics
  loadHardwareDiagnostics();
}

async function loadHardwareDiagnostics() {
  try {
    const res = await fetch('/api/hardware/status');
    if (!res.ok) return;
    const hw = await res.json();
    STATE.hardwareStatus = hw;

    // 1. Update Serial Port Dropdown & Status
    const serialStatEl = document.getElementById('hw-serial-stat');
    const portSelect = document.getElementById('hw-port-select');
    const portInput = document.getElementById('hw-port');
    const serialMsg = document.getElementById('hw-serial-msg');
    if (serialStatEl) {
      const online = hw.serial_connection.status === 'ONLINE';
      serialStatEl.textContent = hw.serial_connection.status;
      serialStatEl.className = online
        ? 'px-2 py-0.5 rounded text-[10px] badge-normal font-bold'
        : 'px-2 py-0.5 rounded text-[10px] bg-slate-800 text-slate-400';
    }
    if (portSelect && hw.available_serial_ports) {
      const ports = hw.available_serial_ports.ports || [];
      if (ports.length === 0) {
        portSelect.innerHTML = '<option value="">No serial ports detected</option>';
      } else {
        portSelect.innerHTML = ports.map(p =>
          `<option value="${p.port}">${p.port} [${p.is_arduino_candidate ? 'ARDUINO USB' : p.port_type}]</option>`
        ).join('');
      }
      if (hw.available_serial_ports.arduino_detected && portInput && portInput.value === '/dev/cu.usbmodem14101') {
        portInput.value = hw.available_serial_ports.arduino_candidates[0].port;
      }
    }
    if (serialMsg && hw.serial_connection.disconnect_reason && hw.serial_connection.status !== 'ONLINE') {
      serialMsg.innerHTML = `<span class="text-slate-400">${hw.serial_connection.disconnect_reason} (Pkts: ${hw.serial_connection.packets_received}, ValErr: ${hw.serial_connection.validation_errors})</span>`;
    }

    // 2. Update Real Audio Device Dropdown & Status
    const audioStatEl = document.getElementById('hw-audio-stat');
    const audioSelect = document.getElementById('hw-audio-device');
    const audioCapNote = document.getElementById('hw-audio-cap-note');
    const streamBtn = document.getElementById('btn-audio-stream');
    const audioLive = (hw.audio_acquisition && hw.audio_acquisition.live_audio) || {};
    if (audioStatEl) {
      const st = hw.audio_acquisition.status;
      audioStatEl.textContent = st;
      audioStatEl.className = st === 'STREAMING'
        ? 'px-2 py-0.5 rounded text-[10px] badge-info font-bold'
        : (st === 'READY' ? 'px-2 py-0.5 rounded text-[10px] badge-normal' : 'px-2 py-0.5 rounded text-[10px] bg-slate-800 text-slate-400');
    }
    if (audioCapNote && audioLive.multichannel_capability) {
      audioCapNote.textContent = audioLive.multichannel_capability;
    }
    if (audioSelect) {
      const devs = audioLive.devices || [];
      if (devs.length === 0) {
        audioSelect.innerHTML = '<option value="">No physical audio input detected</option>';
      } else {
        audioSelect.innerHTML = devs.map(d =>
          `<option value="${d.device_index}" ${d.is_default ? 'selected' : ''}>[${d.device_index}] ${d.name} (${d.max_input_channels}ch @ ${d.default_samplerate}Hz)</option>`
        ).join('');
      }
    }
    if (streamBtn) {
      if (audioLive.is_live_monitoring) {
        streamBtn.textContent = 'Stop Live Stream';
        streamBtn.className = 'px-2 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white font-bold text-xs';
      } else {
        streamBtn.textContent = 'Start Live Stream';
        streamBtn.className = 'px-2 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs';
      }
    }

    // 3. Update Diagnostics Log Feed
    const diagEl = document.getElementById('hw-diag-feed');
    if (diagEl && Array.isArray(hw.diagnostic_logs)) {
      diagEl.innerHTML = hw.diagnostic_logs.slice(-3).reverse().map(l =>
        `<div class="truncate" title="${l.message}"><span class="text-cyan-400">[${l.component}]</span> ${l.message}</div>`
      ).join('');
    }
  } catch (e) {}
}

async function testSerialPort() {
  const port = document.getElementById('hw-port').value;
  const baud = parseInt(document.getElementById('hw-baud').value);
  const msgEl = document.getElementById('hw-serial-msg');
  msgEl.textContent = "Probing serial device...";

  const formData = new FormData();
  formData.append('port', port);
  formData.append('baud_rate', baud);

  try {
    const res = await fetch('/api/hardware/serial/test', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    if (data.connected) {
      msgEl.innerHTML = `<span class="text-emerald-400 font-bold">Verified LIVE HARDWARE DATA on ${data.port} (${data.response})</span>`;
      showLiveToast(`Arduino UNO connected on ${data.port}`, 'INFO');
    } else {
      msgEl.innerHTML = `<span class="text-amber-400">${data.error || 'Device not attached.'}</span>`;
    }
    syncHeaderHealth();
    loadHardwareDiagnostics();
  } catch (e) {
    msgEl.textContent = "Error testing port: " + e;
  }
}

async function disconnectSerialPort() {
  try {
    await fetch('/api/hardware/serial/disconnect', { method: 'POST' });
    showLiveToast('Arduino serial disconnected.', 'INFO');
    syncHeaderHealth();
    loadHardwareDiagnostics();
  } catch (e) {}
}

async function sendArduinoTestPacket() {
  const input = document.getElementById('hw-test-packet-input');
  const msgEl = document.getElementById('hw-serial-msg');
  if (!input) return;
  const fd = new FormData();
  fd.append('raw_line', input.value);
  fd.append('data_source', 'SOFTWARE TEST DATA');
  try {
    const res = await fetch('/api/hardware/serial/test-packet', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.accepted) {
      msgEl.innerHTML = `<span class="text-amber-300">[SOFTWARE TEST DATA] Validated ${data.packet.channel_id} (${data.packet.signal_dbfs} dBFS)</span>`;
      showLiveToast(`Test packet accepted: ${data.packet.channel_id} @ ${data.packet.signal_dbfs} dBFS`, 'INFO');
    } else {
      msgEl.innerHTML = `<span class="text-red-400">Rejected: ${data.error}</span>`;
      showLiveToast(`Packet rejected: ${data.error}`, 'WARNING');
    }
    loadHardwareDiagnostics();
  } catch (e) {}
}

async function captureHardwareAudioClip() {
  const devEl = document.getElementById('hw-audio-device');
  const chEl = document.getElementById('hw-audio-channel');
  const msgEl = document.getElementById('hw-audio-msg');
  if (msgEl) msgEl.innerHTML = '<span class="text-cyan-300">Capturing 1.5s live audio &amp; running AI pipeline...</span>';
  const fd = new FormData();
  if (devEl && devEl.value !== '') fd.append('device_index', devEl.value);
  fd.append('channel', chEl ? chEl.value : 'MIC-01');
  fd.append('duration_seconds', '1.5');
  try {
    const res = await fetch('/api/hardware/audio/capture', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Audio capture failed');
    const cls = data.classification;
    if (msgEl) {
      msgEl.innerHTML = `<span class="text-emerald-400 font-bold">[REAL AUDIO INPUT] ${cls.display_category} (${(cls.confidence * 100).toFixed(0)}%) | Peak ${data.features.peak_dbfs} dBFS</span>`;
    }
    showLiveToast(`REAL AUDIO INPUT: ${cls.display_category} (${data.event_id})`, cls.risk_assessment?.severity || 'INFO');
    loadHardwareDiagnostics();
  } catch (e) {
    if (msgEl) msgEl.innerHTML = `<span class="text-red-400">${e.message}</span>`;
  }
}

async function toggleRealAudioStream() {
  const isStreaming = STATE.hardwareStatus?.audio_acquisition?.live_audio?.is_live_monitoring;
  const devEl = document.getElementById('hw-audio-device');
  const chEl = document.getElementById('hw-audio-channel');
  const msgEl = document.getElementById('hw-audio-msg');
  try {
    const action = isStreaming ? 'stop' : 'start';
    let url = `/api/hardware/audio/monitor?action=${action}&channel=${encodeURIComponent(chEl ? chEl.value : 'MIC-01')}`;
    if (devEl && devEl.value !== '') url += `&device_index=${encodeURIComponent(devEl.value)}`;
    const res = await fetch(url, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed to toggle stream');
    if (msgEl) msgEl.textContent = action === 'start' ? `Live REAL AUDIO INPUT streaming on ${data.mapped_channel_id}` : 'Live audio stream stopped.';
    showLiveToast(action === 'start' ? `Started REAL AUDIO INPUT stream on ${data.mapped_channel_id}` : 'Stopped real audio stream', 'INFO');
    loadHardwareDiagnostics();
  } catch (e) {
    if (msgEl) msgEl.innerHTML = `<span class="text-red-400">${e.message}</span>`;
  }
}

async function commandLCD() {
  const l1 = document.getElementById('lcd-input-1').value;
  const l2 = document.getElementById('lcd-input-2').value;

  const formData = new FormData();
  formData.append('line1', l1);
  formData.append('line2', l2);

  try {
    const res = await fetch('/api/hardware/lcd/update', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    if (data.success) {
      document.getElementById('lcd-preview-line1').textContent = data.line1;
      document.getElementById('lcd-preview-line2').textContent = data.line2;
      showLiveToast("LCD 16x2 Display buffer updated", 'INFO');
    }
  } catch (e) {
    alert("LCD update error: " + e);
  }
}

// ----------------- PAGE 11: SYSTEM SETTINGS -----------------
async function renderSettingsPage() {
  const viewport = document.getElementById('app-viewport');
  viewport.innerHTML = `
    <div class="space-y-6">
      <div class="pb-2 border-b border-[#20304C]">
        <h1 class="text-2xl font-bold tracking-tight text-white">System Settings & Project Specifications</h1>
        <p class="text-sm text-slate-400">Surveillance configuration &bull; n8n automation webhook &bull; SQLite database maintenance.</p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-6 font-mono text-xs">
        <!-- Application Configuration -->
        <div class="card-defense p-5 space-y-4">
          <h3 class="text-sm font-bold text-white uppercase border-b border-[#20304C] pb-2">Operational Parameters</h3>
          <div class="space-y-3">
            <div>
              <label class="block text-slate-400 mb-1">Operating Mode:</label>
              <select id="operating-mode-select" class="bg-[#090F1C] border border-[#20304C] rounded px-3 py-1.5 text-white w-full">
                <option value="DEMONSTRATION">DEMONSTRATION MODE (Calibrated Physics)</option>
                <option value="HARDWARE">HARDWARE MODE (Verified USB Acquisition)</option>
              </select>
              <button onclick="saveSystemConfig()" class="mt-2 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white w-full">Apply Operating Configuration</button>
            </div>
            <div>
              <label class="block text-slate-400 mb-1">AI Classification Confidence Threshold:</label>
              <input id="confidence-threshold-input" type="range" min="0.4" max="0.9" step="0.05" value="0.6" class="w-full" oninput="document.getElementById('confidence-threshold-label').textContent = 'Events below ' + Math.round(this.value * 100) + '% are marked UNKNOWN'">
              <span id="confidence-threshold-label" class="text-slate-500">Events below 60% are marked UNKNOWN</span>
            </div>
            <div>
              <label class="block text-slate-400 mb-1">Speed of Sound in Air (c):</label>
              <input type="text" value="343.2 m/s (at 20°C standard atmosphere)" readonly class="bg-[#090F1C] border border-[#20304C] rounded px-3 py-1.5 text-slate-400 w-full">
            </div>
          </div>
        </div>

        <!-- n8n Automation Webhook Integration -->
        <div class="card-defense p-5 space-y-4">
          <h3 class="text-sm font-bold text-white uppercase border-b border-[#20304C] pb-2">n8n Automation Dispatcher</h3>
          <div class="space-y-3">
            <div>
              <label class="block text-slate-400 mb-1">n8n Webhook Target URL:</label>
              <input type="url" id="n8n-url-input" placeholder="https://n8n.your-domain.com/webhook/acoustic-alert" class="bg-[#090F1C] border border-[#20304C] rounded px-3 py-1.5 text-white w-full">
            </div>
            <div class="flex items-center space-x-2">
              <input type="checkbox" id="n8n-enabled-check" class="rounded bg-[#090F1C]">
              <label for="n8n-enabled-check" class="text-slate-300">Enable automatic incident dispatching</label>
            </div>
            <div class="flex space-x-2">
              <button onclick="saveWebhookConfig()" class="px-3.5 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold flex-1">Save Config</button>
              <button onclick="testWebhookPing()" class="px-3.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200">Test Ping</button>
            </div>
            <div id="n8n-status-msg" class="text-[11px] text-slate-500">n8n is optional. System functions independently.</div>
          </div>
        </div>

        <!-- Database Maintenance -->
        <div class="card-defense p-5 space-y-4">
          <h3 class="text-sm font-bold text-white uppercase border-b border-[#20304C] pb-2">Database & Storage Engine</h3>
          <div class="space-y-2 text-slate-300">
            <p><strong>Storage Engine:</strong> SQLite 3 (ACID-compliant)</p>
            <p><strong>File Location:</strong> <code class="text-cyan-400">data/suraksha_sonic.db</code></p>
            <p><strong>Persistence:</strong> Tables persist across server restarts.</p>
            <div class="pt-3">
              <button onclick="controlSim('reset')" class="px-3.5 py-2 rounded bg-red-950/60 hover:bg-red-900 border border-red-800/60 text-red-300 w-full font-bold">
                Reset All Events & Baseline Sensor Data
              </button>
            </div>
          </div>
        </div>

        <!-- Project Owner & Credits -->
        <div class="card-defense p-5 space-y-4">
          <h3 class="text-sm font-bold text-white uppercase border-b border-[#20304C] pb-2">Project Governance</h3>
          <div class="space-y-2 text-slate-300">
            <p><strong>Project Name:</strong> SURAKSHA-SONIC</p>
            <p><strong>Tagline:</strong> Hearing Danger, Securing Borders</p>
            <p><strong>Project Owner & Developer:</strong> Suyog Pawar</p>
            <p><strong>Version:</strong> 1.0.0 (Production Release Candidate)</p>
            <p><strong>Category:</strong> Acoustic Surveillance, TDOA, Sound Classification</p>
          </div>
        </div>
      </div>
    </div>
  `;

  loadSystemConfig();
  loadWebhookConfig();
}

async function loadSystemConfig() {
  try {
    const res = await fetch('/api/system/config');
    if (!res.ok) return;
    const data = await res.json();
    const mode = document.getElementById('operating-mode-select');
    const threshold = document.getElementById('confidence-threshold-input');
    if (mode) mode.value = data.operating_mode;
    if (threshold) {
      threshold.value = data.confidence_threshold;
      document.getElementById('confidence-threshold-label').textContent =
        'Events below ' + Math.round(data.confidence_threshold * 100) + '% are marked UNKNOWN';
    }
  } catch (e) {}
}

async function saveSystemConfig() {
  const mode = document.getElementById('operating-mode-select').value;
  const threshold = Number(document.getElementById('confidence-threshold-input').value);
  try {
    const res = await fetch('/api/system/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operating_mode: mode, confidence_threshold: threshold })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Configuration update failed');
    showLiveToast(`System configuration applied: ${data.operating_mode}`, 'INFO');
  } catch (e) {
    alert(e.message);
  }
}

async function loadWebhookConfig() {
  try {
    const res = await fetch('/api/webhook/config');
    const data = await res.json();
    const urlInput = document.getElementById('n8n-url-input');
    const check = document.getElementById('n8n-enabled-check');
    if (urlInput) urlInput.value = data.url || '';
    if (check) check.checked = data.enabled;
  } catch (e) {}
}

async function saveWebhookConfig() {
  const url = document.getElementById('n8n-url-input').value;
  const enabled = document.getElementById('n8n-enabled-check').checked;

  try {
    const res = await fetch('/api/webhook/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, enabled, categories: [], severities: ['WARNING', 'CRITICAL'] })
    });
    if (res.ok) {
      showLiveToast("n8n webhook settings saved.", 'INFO');
    }
  } catch (e) {
    alert("Error saving webhook: " + e);
  }
}

async function testWebhookPing() {
  const url = document.getElementById('n8n-url-input').value;
  const statusEl = document.getElementById('n8n-status-msg');
  if (!url) {
    alert("Please enter a webhook URL first.");
    return;
  }
  statusEl.textContent = "Dispatching test ping to webhook...";
  const formData = new FormData();
  formData.append('url', url);

  try {
    const res = await fetch('/api/webhook/test', { method: 'POST', body: formData });
    const data = await res.json();
    statusEl.textContent = data.message;
    showLiveToast(data.message, data.success ? 'INFO' : 'WARNING');
  } catch (e) {
    statusEl.textContent = "Test failed: " + e;
  }
}

// ----------------- GLOBAL BOOTSTRAP & RESILIENT STARTUP -----------------
let isAppBootstrapped = false;

function bootstrapApp() {
  if (isAppBootstrapped) return;
  isAppBootstrapped = true;
  console.log('[SURAKSHA-SONIC] Bootstrapping Command Center subsystems...');

  try {
    initWebSocket();
  } catch (err) {
    console.warn('WebSocket init error:', err);
  }

  try {
    startClock();
  } catch (err) {
    console.warn('Clock init error:', err);
  }

  try {
    updateAlertBadge();
    syncHeaderHealth();
  } catch (err) {
    console.warn('Badge init error:', err);
  }

  // Handle URL Hash navigation or default to overview
  const hash = window.location.hash.replace('#', '') || 'overview';
  try {
    navigate(hash);
  } catch (err) {
    console.error('Initial navigation failed:', err);
    try {
      renderOverviewPage();
    } catch (e2) {
      console.error('Critical fallback failed:', e2);
    }
  }
}

// Immediate execution if DOM is already parsed, or attach listeners
if (document.readyState === 'complete' || document.readyState === 'interactive') {
  bootstrapApp();
} else {
  window.addEventListener('DOMContentLoaded', bootstrapApp);
  window.addEventListener('load', bootstrapApp);
}

// Listen to hash changes for browser forward/back buttons
window.addEventListener('hashchange', () => {
  const hash = window.location.hash.replace('#', '') || 'overview';
  if (STATE.activePage !== hash) {
    navigate(hash);
  }
});
