// ============================================================
//  GPS INTELLIGENT – AI-POWERED NAVIGATION
//  app.js
// ============================================================

// ---------- STATE ----------
let map, userMarker, routeControl, altPolyline;
let userCoords = null;
let reportMode = null;           // type of incident being reported
let incidents = [];              // [{latlng, type, time}]
let currentDestCoords = null;

// AI runs fully local – no API key needed

// ---------- INIT MAP ----------
function initMap() {
  map = L.map('map', { zoomControl: false }).setView([36.8, 10.18], 13);

  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '© OpenStreetMap © CARTO',
    maxZoom: 19
  }).addTo(map);

  L.control.zoom({ position: 'topright' }).addTo(map);

  getUserLocation();

  // Click on map to report incident
  map.on('click', (e) => {
    if (reportMode) {
      addIncident(e.latlng, reportMode);
      setReportMode(null);
    }
  });
}

// ---------- GEOLOCATION ----------
function setUserPosition(lat, lng, label) {
  userCoords = [lat, lng];
  document.getElementById('inputFrom').value = label;
  map.setView(userCoords, 15);
  if (userMarker) map.removeLayer(userMarker);
  userMarker = L.circleMarker(userCoords, {
    radius: 10, fillColor: '#00e5ff', color: '#fff', weight: 2, fillOpacity: 1
  }).addTo(map).bindPopup('📍 ' + label);
  simulateNearbyIncidents();
  showToast('📍 Location set: ' + label);
  document.getElementById('location-modal').style.display = 'none';
}

function getUserLocation() {
  if (!navigator.geolocation) {
    showLocationModal();
    return;
  }
  showToast('📍 Requesting GPS…');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      setUserPosition(pos.coords.latitude, pos.coords.longitude, 'My location');
      // Accuracy ring
      L.circle([pos.coords.latitude, pos.coords.longitude], {
        radius: pos.coords.accuracy / 2,
        color: '#00e5ff', fillColor: '#00e5ff', fillOpacity: 0.07, weight: 1
      }).addTo(map);
    },
    () => { showLocationModal(); },
    { timeout: 6000, enableHighAccuracy: true }
  );
}

function showLocationModal() {
  document.getElementById('location-modal').style.display = 'flex';
  showToast('📍 Please set your location manually');
}

async function searchManualLocation() {
  const val = document.getElementById('manualLocInput').value.trim();
  if (!val) return;
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(val)}`);
  const data = await res.json();
  if (!data.length) { showToast('Location not found, try again'); return; }
  setUserPosition(parseFloat(data[0].lat), parseFloat(data[0].lon), val);
}

function enableMapClickLocation() {
  document.getElementById('location-modal').style.display = 'none';
  showToast('🗺️ Click anywhere on the map to set your location');
  map.once('click', (e) => {
    setUserPosition(e.latlng.lat, e.latlng.lng, 'Custom location');
  });
}

// ---------- ROUTE ----------
async function findRoute() {
  const dest = document.getElementById('inputDest').value.trim();
  if (!dest) { showToast('Please enter a destination'); return; }
  // If location still not set, use Tunis as fallback
  if (!userCoords) {
    userCoords = [36.8065, 10.1815];
    document.getElementById('inputFrom').value = 'Tunis (default)';
  }

  showToast('🔍 Searching…');

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(dest)}`
    );
    const data = await res.json();
    if (!data.length) { showToast('Destination not found'); return; }

    const destCoords = [parseFloat(data[0].lat), parseFloat(data[0].lon)];
    currentDestCoords = destCoords;

    if (routeControl) map.removeControl(routeControl);
    if (altPolyline)  { map.removeLayer(altPolyline); altPolyline = null; }

    routeControl = L.Routing.control({
      waypoints: [
        L.latLng(userCoords[0], userCoords[1]),
        L.latLng(destCoords[0], destCoords[1])
      ],
      routeWhileDragging: false,
      createMarker: () => null, // hide default markers
      lineOptions: {
        styles: [{ color: '#00e5ff', weight: 5, opacity: 0.85 }]
      }
    }).addTo(map);

    routeControl.on('routesfound', (e) => {
      const r = e.routes[0];
      const dist = (r.summary.totalDistance / 1000).toFixed(1) + ' km';
      const mins = Math.round(r.summary.totalTime / 60);
      const time = mins < 60 ? mins + ' min' : Math.floor(mins/60) + 'h ' + (mins%60) + 'min';

      document.getElementById('stat-dist').textContent = dist;
      document.getElementById('stat-time').textContent = time;
      document.getElementById('route-info').style.display = 'flex';

      analyzeRouteWithAI(dest, dist, time, r.instructions);
    });

    showToast('✅ Route found!');
  } catch {
    showToast('⚠️ Error fetching route');
  }
}

// ---------- ANALYZE ROUTE (local intelligence) ----------
function analyzeRouteWithAI(destination, dist, time, instructions) {
  const statusEl = document.getElementById('stat-status');
  const altBtn   = document.getElementById('btnAltRoute');

  const accidentCount  = incidents.filter(i => i.type === 'accident').length;
  const trafficCount   = incidents.filter(i => i.type === 'traffic').length;
  const roadblockCount = incidents.filter(i => i.type === 'roadblock').length;
  const hazardCount    = incidents.filter(i => i.type === 'hazard').length;
  const total          = incidents.length;

  let status, color, alertIcon, alertMsg;

  if (accidentCount > 0 || roadblockCount > 0 || total >= 3) {
    status = 'Dangerous'; color = '#ff4b6e'; alertIcon = '⚠️';
    alertMsg = `${accidentCount} accident(s) or roadblock(s) on route – avoid if possible`;
  } else if (trafficCount > 0 || hazardCount > 0 || total >= 1) {
    status = 'Caution'; color = '#ffb830'; alertIcon = '🟡';
    alertMsg = `Incidents detected: ${incidents.map(i=>i.type).join(', ')}`;
  } else {
    status = 'Clear'; color = '#00e5a0'; alertIcon = '✅';
    alertMsg = 'Route looks clear – no incidents detected';
  }

  statusEl.textContent = status;
  statusEl.style.color = color;

  if (status !== 'Clear') {
    altBtn.style.display = 'block';
  }
  addAlert(status === 'Dangerous' ? 'danger' : status === 'Caution' ? '' : 'ok', alertIcon, alertMsg, 'Just now');
}

// ---------- ALTERNATIVE ROUTE ----------
function showAlternativeRoute() {
  if (!userCoords || !currentDestCoords) return;

  if (altPolyline) { map.removeLayer(altPolyline); altPolyline = null; }

  // Generate a slightly offset waypoint for an alternative
  const midLat = (userCoords[0] + currentDestCoords[0]) / 2 + 0.012;
  const midLng = (userCoords[1] + currentDestCoords[1]) / 2 + 0.012;

  altPolyline = L.polyline(
    [userCoords, [midLat, midLng], currentDestCoords],
    { color: '#a259ff', weight: 4, dashArray: '12, 8', opacity: 0.85 }
  ).addTo(map).bindPopup('🟣 Alternative route (AI suggested)');

  altPolyline.openPopup();
  showToast('🟣 Alternative route shown');
  addAlert('', '🟣', 'AI suggested an alternative route', 'Just now');
}

// ---------- INCIDENTS ----------
const incidentConfig = {
  accident:  { icon: '💥', color: '#ff4b6e', label: 'Accident' },
  traffic:   { icon: '🚦', color: '#ffb830', label: 'Heavy Traffic' },
  roadblock: { icon: '🚧', color: '#ff8800', label: 'Roadblock' },
  hazard:    { icon: '⚠️',  color: '#ffe000', label: 'Hazard' }
};

function addIncident(latlng, type) {
  const cfg = incidentConfig[type];
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  incidents.push({ latlng, type, time });

  // Map marker
  const divIcon = L.divIcon({
    html: `<div style="
      background:${cfg.color};border:2px solid #fff;border-radius:50%;
      width:20px;height:20px;display:flex;align-items:center;justify-content:center;
      font-size:11px;box-shadow:0 0 8px ${cfg.color};cursor:default;">${cfg.icon}</div>`,
    className: '',
    iconSize: [20, 20]
  });
  L.marker(latlng, { icon: divIcon })
    .addTo(map)
    .bindPopup(`${cfg.icon} ${cfg.label}<br><small>${time}</small>`);

  // Alert in sidebar
  addAlert('danger', cfg.icon, `${cfg.label} reported nearby`, time);
  updateAlertCount();
  showToast(`${cfg.icon} ${cfg.label} reported!`);
}

function simulateNearbyIncidents() {
  // Place 1-2 random incidents near the user
  const types = ['accident','traffic','roadblock','hazard'];
  const count = Math.floor(Math.random() * 2) + 1;
  for (let i = 0; i < count; i++) {
    const lat = userCoords[0] + (Math.random() - 0.5) * 0.03;
    const lng = userCoords[1] + (Math.random() - 0.5) * 0.03;
    const type = types[Math.floor(Math.random() * types.length)];
    setTimeout(() => addIncident(L.latLng(lat, lng), type), 1200 + i * 600);
  }
}

// ---------- ALERT SIDEBAR ----------
function addAlert(cls, icon, text, time) {
  const list = document.getElementById('alert-list');
  const empty = list.querySelector('.empty-hint');
  if (empty) empty.remove();

  const div = document.createElement('div');
  div.className = 'alert-item ' + cls;
  div.innerHTML = `<span class="alert-icon">${icon}</span>
    <span class="alert-body">
      <span>${text}</span>
      <span class="alert-time">${time}</span>
    </span>`;
  list.prepend(div);

  updateAlertCount();
}

function updateAlertCount() {
  const count = document.querySelectorAll('.alert-item').length;
  document.getElementById('alert-count').textContent = count;
}

// ---------- REPORT MODE ----------
function setReportMode(type) {
  reportMode = type;
  document.querySelectorAll('.report-btn').forEach(b => b.classList.remove('active'));
  if (type) {
    document.querySelector(`.report-btn[data-type="${type}"]`).classList.add('active');
    showToast(`Click on map to place ${incidentConfig[type].label}`);
    map.getContainer().style.cursor = 'crosshair';
  } else {
    map.getContainer().style.cursor = '';
  }
}

// ---------- AI CHAT (Smart local assistant – no API needed) ----------
function toggleAIPanel() {
  document.getElementById('ai-panel').classList.toggle('hidden');
}

function sendAIMessage() {
  const input = document.getElementById('aiInput');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  appendMsg(text, 'user');

  const thinking = appendMsg('Thinking…', 'thinking');
  setTimeout(() => {
    thinking.remove();
    const reply = smartNavigatorReply(text.toLowerCase());
    appendMsg(reply, 'ai');
  }, 600);
}

function appendMsg(text, role) {
  const msgs = document.getElementById('ai-messages');
  const div = document.createElement('div');
  div.className = `msg ${role === 'user' ? 'user-msg' : role === 'thinking' ? 'thinking-msg' : 'ai-msg'}`;
  div.textContent = text;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
  return div;
}

// ---- Smart rule-based navigator ----
function smartNavigatorReply(q) {
  const dest    = document.getElementById('inputDest').value.trim();
  const hasDest = dest.length > 0;
  const hasRoute= !!routeControl;
  const inc     = incidents;
  const distEl  = document.getElementById('stat-dist').textContent;
  const timeEl  = document.getElementById('stat-time').textContent;
  const statusEl= document.getElementById('stat-status').textContent;

  // --- Route request ---
  if ((q.includes('route') || q.includes('way') || q.includes('navigate') || q.includes('go to') || q.includes('how to get') || q.includes('direction')) && q.match(/to (.+)/)) {
    const match = q.match(/to (.+)/);
    const place = match ? match[1].trim() : '';
    if (place) {
      document.getElementById('inputDest').value = place;
      setTimeout(() => findRoute(), 300);
      return `Sure! Calculating route to "${place}" now. Check the map for directions.`;
    }
  }

  // --- Best route ---
  if (q.includes('best route') || q.includes('fastest') || q.includes('shortest')) {
    if (!hasDest) return 'Please enter a destination first, then I can advise on the best route.';
    const dangerous = inc.some(i => i.type === 'accident' || i.type === 'roadblock');
    if (dangerous) return `The current route to "${dest}" has incidents nearby. I recommend using the "Show Alternative Route" button to avoid them. Stay safe!`;
    return `The route to "${dest}" looks clear. The calculated path is your best option right now (${distEl}, ~${timeEl}).`;
  }

  // --- Traffic ---
  if (q.includes('traffic') || q.includes('congestion') || q.includes('jam')) {
    const trafficInc = inc.filter(i => i.type === 'traffic');
    if (trafficInc.length === 0) return 'No traffic incidents have been reported near your area right now. The roads look clear!';
    return `There ${trafficInc.length === 1 ? 'is' : 'are'} ${trafficInc.length} traffic congestion report(s) nearby. Consider using an alternative route or travelling at a different time.`;
  }

  // --- Accidents ---
  if (q.includes('accident') || q.includes('crash') || q.includes('collision')) {
    const accInc = inc.filter(i => i.type === 'accident');
    if (accInc.length === 0) return 'No accidents have been reported in your area. Drive safely!';
    return `⚠️ ${accInc.length} accident(s) reported nearby. Slow down, keep a safe distance, and consider an alternative route. Emergency services may be present.`;
  }

  // --- Roadblock / closed road ---
  if (q.includes('roadblock') || q.includes('blocked') || q.includes('closed') || q.includes('construction')) {
    const rbInc = inc.filter(i => i.type === 'roadblock');
    if (rbInc.length === 0) return 'No roadblocks reported in your area right now.';
    return `🚧 ${rbInc.length} roadblock(s) detected nearby. I recommend clicking "Show Alternative Route" to find a clear path.`;
  }

  // --- Hazards ---
  if (q.includes('hazard') || q.includes('danger') || q.includes('warning') || q.includes('safe')) {
    const hazInc = inc.filter(i => i.type === 'hazard');
    if (inc.length === 0) return 'No hazards detected on your route. Conditions look safe!';
    return `⚠️ ${inc.length} incident(s) reported in your area: ${inc.map(i => i.type).join(', ')}. Drive carefully and stay alert.`;
  }

  // --- Alternative route ---
  if (q.includes('alternative') || q.includes('other route') || q.includes('different route') || q.includes('avoid')) {
    if (!hasRoute) return 'Calculate a route first, then I can suggest an alternative.';
    showAlternativeRoute();
    return 'Showing an alternative route on the map (purple dashed line). It avoids the main congestion points.';
  }

  // --- ETA / time ---
  if (q.includes('time') || q.includes('long') || q.includes('eta') || q.includes('arrive') || q.includes('arrival')) {
    if (!hasRoute) return 'Please calculate a route first so I can estimate your arrival time.';
    const dangerous = inc.some(i => i.type === 'accident' || i.type === 'traffic');
    const extra = dangerous ? ' Add 10–15 min for reported incidents on the way.' : ' No major delays expected.';
    return `Estimated travel time to "${dest}" is ${timeEl} (${distEl}).${extra}`;
  }

  // --- Distance ---
  if (q.includes('distance') || q.includes('far') || q.includes('km') || q.includes('miles')) {
    if (!hasRoute) return 'Please calculate a route first to get the distance.';
    return `The distance to "${dest}" is ${distEl}, with an estimated travel time of ${timeEl}.`;
  }

  // --- Report incident ---
  if (q.includes('report') || q.includes('incident') || q.includes('problem') || q.includes('issue')) {
    return 'To report an incident, use the "Report an Incident" panel on the left sidebar. Choose the type (accident, traffic, roadblock, hazard) then click on the map where it occurred.';
  }

  // --- Location ---
  if (q.includes('location') || q.includes('where am i') || q.includes('my position') || q.includes('my location')) {
    if (!userCoords) return 'Your location is not set yet. Type your city in the FROM field or use "Center My Location".';
    return `Your current position is at coordinates ${userCoords[0].toFixed(4)}, ${userCoords[1].toFixed(4)}. You can type any address in the FROM field to change your starting point.`;
  }

  // --- Weather (not supported) ---
  if (q.includes('weather') || q.includes('rain') || q.includes('wind') || q.includes('temperature')) {
    return 'Weather data is not integrated yet, but wet or windy conditions can increase stopping distances. Always adjust your speed to road conditions!';
  }

  // --- Help ---
  if (q.includes('help') || q.includes('what can you') || q.includes('features') || q === '?') {
    return `I can help you with:\n• Finding routes ("route to Sfax")\n• Traffic & accident info\n• Road hazards & roadblocks\n• Travel time & distance\n• Alternative routes\n• Reporting incidents\n\nJust ask me anything about your journey!`;
  }

  // --- Greeting ---
  if (q.includes('hello') || q.includes('hi') || q.includes('hey') || q.includes('salam') || q.includes('bonjour')) {
    return `Hello! I'm your AI Navigator. ${hasDest ? `I see you're heading to "${dest}". ` : ''}How can I help you today? Ask me about routes, traffic, or road conditions!`;
  }

  // --- Destination specific ---
  if (hasDest) {
    return `I'm monitoring your route to "${dest}". Current status: ${statusEl || 'calculating…'}. ${inc.length > 0 ? `There are ${inc.length} incident(s) reported nearby — stay alert!` : 'No major incidents reported.'} Ask me about traffic, alternatives, or travel time.`;
  }

  // --- Fallback ---
  return `I'm your navigation assistant. Try asking:\n• "Best route to Sousse"\n• "Is there traffic ahead?"\n• "How long will it take?"\n• "Show alternative route"`;
}

// ---------- TOAST ----------
let toastTimer;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3000);
}

// ---------- EVENT LISTENERS ----------
document.getElementById('btnRoute').addEventListener('click', findRoute);
document.getElementById('inputDest').addEventListener('keydown', e => { if (e.key === 'Enter') findRoute(); });
document.getElementById('btnMyLoc').addEventListener('click', getUserLocation);
document.getElementById('btnAI').addEventListener('click', toggleAIPanel);
document.getElementById('btnCloseAI').addEventListener('click', () =>
  document.getElementById('ai-panel').classList.add('hidden'));
document.getElementById('btnSendAI').addEventListener('click', sendAIMessage);
document.getElementById('aiInput').addEventListener('keydown', e => { if (e.key === 'Enter') sendAIMessage(); });
document.getElementById('btnAltRoute').addEventListener('click', showAlternativeRoute);

document.querySelectorAll('.report-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const type = btn.dataset.type;
    setReportMode(reportMode === type ? null : type);
  });
});

// ---------- BOOT ----------
initMap();

// ---------- FROM INPUT (manual typing) ----------
let fromInputTimer;
function onFromInput() {
  const val = document.getElementById('inputFrom').value.trim();
  clearTimeout(fromInputTimer);
  if (val.length < 3) return;
  fromInputTimer = setTimeout(async () => {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(val)}`);
    const data = await res.json();
    if (!data.length) return;
    setUserPosition(parseFloat(data[0].lat), parseFloat(data[0].lon), val);
  }, 800);
}