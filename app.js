// Find a time: a small group availability poll.
// Every time slot is stored as a UTC timestamp (milliseconds), so each person
// sees the same moments laid out in their own time zone.

const CFG = window.POLL_CONFIG || {};
const SITE = CFG.siteName || 'Find a time';
const MAX_SLOTS = 2000;
const REFRESH_MS = 5000;

const app = document.getElementById('app');
const pad = (n) => String(n).padStart(2, '0');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } },
};

/* ------------------------------------------------------------------ */
/* Time zones                                                          */
/* ------------------------------------------------------------------ */

const fmtCache = new Map();
function zoneFmt(tz) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    fmtCache.set(tz, f);
  }
  return f;
}
function partsIn(ms, tz) {
  const o = {};
  for (const p of zoneFmt(tz).formatToParts(new Date(ms))) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: (+o.hour) % 24, min: +o.minute };
}
const keyOf = (p) => `${p.y}-${pad(p.m)}-${pad(p.d)}`;
function offsetMs(ms, tz) {
  const p = partsIn(ms, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - (ms - (ms % 60000));
}
// Wall-clock time in a zone -> UTC milliseconds. `mins` may run past 1440 (next day).
function zonedToUtc(y, m, d, mins, tz) {
  const guess = Date.UTC(y, m - 1, d, 0, mins);
  const o1 = offsetMs(guess, tz);
  let utc = guess - o1;
  const o2 = offsetMs(utc, tz);
  if (o2 !== o1) utc = guess - o2;
  return utc;
}
function isValidTz(tz) {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return !!tz; } catch { return false; }
}
function detectTz() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}
function gmtLabel(tz, ms = Date.now()) {
  const off = Math.round(offsetMs(ms, tz) / 60000);
  if (off === 0) return 'GMT';
  const a = Math.abs(off);
  return `GMT${off < 0 ? '-' : '+'}${Math.floor(a / 60)}${a % 60 ? ':' + pad(a % 60) : ''}`;
}
const tzName = (tz) => tz.replace(/_/g, ' ');
function allZones(extra) {
  let list = [];
  try { list = Intl.supportedValuesOf('timeZone'); } catch { /* older browser */ }
  if (!list.length) list = ['UTC', 'Europe/Dublin', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney'];
  const set = new Set(list);
  for (const z of extra) if (z && isValidTz(z)) set.add(z);
  return [...set].sort();
}

/* ------------------------------------------------------------------ */
/* Time zone search                                                    */
/* ------------------------------------------------------------------ */

// Extra names people search for that aren't in the zone IDs themselves.
const ZONE_ALIASES = {
  'Europe/Dublin': ['Ireland', 'Cork', 'Galway', 'Limerick', 'Belfast'],
  'Europe/London': ['United Kingdom', 'UK', 'Britain', 'England', 'Scotland', 'Wales', 'Manchester', 'Edinburgh', 'Glasgow', 'Birmingham', 'Bristol'],
  'Europe/Warsaw': ['Poland', 'Krakow', 'Wroclaw', 'Gdansk', 'Poznan', 'Czocha'],
  'Europe/Berlin': ['Germany', 'Munich', 'Hamburg', 'Frankfurt', 'Cologne'],
  'Europe/Paris': ['France', 'Lyon', 'Marseille'],
  'Europe/Madrid': ['Spain', 'Barcelona', 'Valencia', 'Seville'],
  'Europe/Rome': ['Italy', 'Milan', 'Naples', 'Florence'],
  'Europe/Amsterdam': ['Netherlands', 'Holland', 'Rotterdam', 'The Hague', 'Utrecht'],
  'Europe/Brussels': ['Belgium', 'Antwerp'],
  'Europe/Stockholm': ['Sweden', 'Gothenburg'],
  'Europe/Oslo': ['Norway'],
  'Europe/Copenhagen': ['Denmark'],
  'Europe/Helsinki': ['Finland'],
  'Europe/Prague': ['Czechia', 'Czech Republic'],
  'Europe/Vienna': ['Austria'],
  'Europe/Zurich': ['Switzerland', 'Geneva', 'Basel'],
  'Europe/Lisbon': ['Portugal', 'Porto'],
  'Europe/Athens': ['Greece'],
  'Europe/Budapest': ['Hungary'],
  'Europe/Bucharest': ['Romania'],
  'Europe/Kiev': ['Ukraine', 'Kyiv'],
  'Europe/Kyiv': ['Ukraine', 'Kiev'],
  'Europe/Vilnius': ['Lithuania'],
  'Europe/Riga': ['Latvia'],
  'Europe/Tallinn': ['Estonia'],
  'Atlantic/Reykjavik': ['Iceland'],
  'America/New_York': ['USA Eastern', 'US Eastern', 'Boston', 'Washington DC', 'Philadelphia', 'Atlanta', 'Miami', 'Orlando', 'Pittsburgh', 'Baltimore', 'Charlotte'],
  'America/Chicago': ['USA Central', 'US Central', 'Dallas', 'Houston', 'Austin', 'San Antonio', 'Minneapolis', 'Nashville', 'New Orleans', 'St Louis', 'Kansas City'],
  'America/Denver': ['USA Mountain', 'US Mountain', 'Salt Lake City', 'Boulder', 'Albuquerque'],
  'America/Phoenix': ['Arizona'],
  'America/Los_Angeles': ['USA Pacific', 'US Pacific', 'California', 'San Francisco', 'Seattle', 'Portland', 'San Diego', 'Las Vegas', 'Sacramento'],
  'America/Anchorage': ['Alaska'],
  'Pacific/Honolulu': ['Hawaii'],
  'America/Toronto': ['Canada Eastern', 'Ottawa', 'Montreal', 'Quebec'],
  'America/Vancouver': ['Canada Pacific', 'British Columbia'],
  'America/Edmonton': ['Calgary', 'Alberta'],
  'America/Halifax': ['Nova Scotia'],
  'America/Mexico_City': ['Mexico'],
  'America/Sao_Paulo': ['Brazil', 'Rio de Janeiro'],
  'America/Buenos_Aires': ['Argentina'],
  'America/Argentina/Buenos_Aires': ['Argentina'],
  'America/Bogota': ['Colombia'],
  'America/Santiago': ['Chile'],
  'America/Lima': ['Peru'],
  'America/Port-au-Prince': ['Haiti'],
  'Asia/Kolkata': ['India', 'Mumbai', 'Delhi', 'New Delhi', 'Bangalore', 'Bengaluru', 'Chennai', 'Hyderabad'],
  'Asia/Calcutta': ['India', 'Mumbai', 'Delhi', 'New Delhi', 'Bangalore', 'Bengaluru', 'Chennai', 'Hyderabad', 'Kolkata'],
  'Asia/Tokyo': ['Japan', 'Osaka', 'Kyoto'],
  'Asia/Shanghai': ['China', 'Beijing', 'Shenzhen', 'Guangzhou'],
  'Asia/Hong_Kong': ['Hong Kong'],
  'Asia/Seoul': ['South Korea', 'Korea'],
  'Asia/Singapore': ['Singapore'],
  'Asia/Manila': ['Philippines'],
  'Asia/Jakarta': ['Indonesia'],
  'Asia/Bangkok': ['Thailand'],
  'Asia/Ho_Chi_Minh': ['Vietnam'],
  'Asia/Saigon': ['Vietnam', 'Ho Chi Minh City'],
  'Asia/Dubai': ['United Arab Emirates', 'UAE', 'Abu Dhabi'],
  'Asia/Jerusalem': ['Israel', 'Tel Aviv'],
  'Europe/Istanbul': ['Turkey', 'Ankara'],
  'Africa/Accra': ['Ghana'],
  'Africa/Lagos': ['Nigeria', 'Abuja'],
  'Africa/Nairobi': ['Kenya'],
  'Africa/Johannesburg': ['South Africa', 'Cape Town'],
  'Africa/Cairo': ['Egypt'],
  'Australia/Sydney': ['Australia Eastern', 'Canberra', 'New South Wales'],
  'Australia/Melbourne': ['Victoria'],
  'Australia/Brisbane': ['Queensland'],
  'Australia/Perth': ['Western Australia'],
  'Pacific/Auckland': ['New Zealand', 'Wellington', 'Christchurch'],
  'UTC': ['Coordinated Universal Time', 'Zulu'],
};
const POPULAR_ZONES = ['Europe/Dublin', 'Europe/London', 'Europe/Warsaw', 'Europe/Berlin', 'Europe/Paris', 'Europe/Amsterdam', 'Europe/Madrid', 'Europe/Rome', 'Europe/Stockholm', 'Europe/Prague', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Toronto', 'America/Sao_Paulo', 'Asia/Kolkata', 'Asia/Calcutta', 'Asia/Tokyo', 'Asia/Shanghai', 'Asia/Singapore', 'Australia/Sydney', 'Pacific/Auckland', 'UTC'];

// "GMT-5", "UTC+5:30", "+1" -> a single searchable token like "gmtm5", "gmtp5:30", "gmtp1".
const offsetToken = (s) => String(s).replace(/(?:\b(?:utc|gmt)\s*)?([+\-\u2212])\s*(\d{1,2}(?::\d{2})?)\b/gi, (_, sign, n) => ` gmt${sign === '+' ? 'p' : 'm'}${n} `);
const fold = (s) => offsetToken(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[_/,.()-]+/g, ' ').replace(/\s+/g, ' ').trim();

let zoneIndex = null;
function getZoneIndex() {
  if (zoneIndex) return zoneIndex;
  const now = Date.now();
  const nameOf = (tz, style) => {
    try { return new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: style }).formatToParts(now).find((p) => p.type === 'timeZoneName')?.value || ''; } catch { return ''; }
  };
  zoneIndex = allZones([detectTz(), 'UTC']).map((tz) => {
    const parts = tz.split('/');
    const city = tz === 'UTC' ? 'UTC' : tzName(parts[parts.length - 1]);
    const region = parts.length > 1 ? tzName(parts.slice(0, -1).join(' / ')) : '';
    const long = nameOf(tz, 'long');
    const short = nameOf(tz, 'short');
    const gmt = gmtLabel(tz, now);
    const aliases = ZONE_ALIASES[tz] || [];
    const pop = POPULAR_ZONES.indexOf(tz);
    return {
      tz, city, region, long, short, gmt, aliases,
      pop: pop === -1 ? 999 : pop,
      fCity: fold(city), fAliases: aliases.map(fold), fLong: fold(long), fShort: fold(short), fGmt: fold(gmt),
      hay: fold([city, region, tz, long, short, gmt, ...aliases].join(' ')),
    };
  });
  return zoneIndex;
}

function searchZones(query) {
  const idx = getZoneIndex();
  const q = fold(String(query).replace(/\butc\b/gi, 'gmt'));
  if (!q) {
    return idx.slice().sort((a, b) => a.pop - b.pop || a.city.localeCompare(b.city)).map((z) => ({ z }));
  }
  const terms = q.split(' ');
  const out = [];
  for (const z of idx) {
    if (!terms.every((t) => z.hay.includes(t))) continue;
    const alias = z.fAliases.findIndex((a) => a === q || a.startsWith(q));
    let score = 6;
    if (z.fCity === q) score = 0;
    else if (alias !== -1 && z.fAliases[alias] === q) score = 1;
    else if (z.fShort === q || z.fGmt === q) score = 2;
    else if (z.fCity.startsWith(q)) score = 3;
    else if (alias !== -1) score = 4;
    else if (z.fLong.startsWith(q) || z.fLong.includes(' ' + q)) score = 5;
    const viaIdx = z.fAliases.findIndex((a) => terms.every((t) => a.includes(t)));
    const via = viaIdx !== -1 && !terms.every((t) => z.fCity.includes(t)) ? z.aliases[viaIdx] : null;
    out.push({ z, score, via });
  }
  return out.sort((a, b) => a.score - b.score || a.z.pop - b.z.pop || a.z.city.localeCompare(b.z.city));
}

const zoneDisplay = (tz) => {
  const z = getZoneIndex().find((x) => x.tz === tz);
  return z ? `${z.city} (${gmtLabel(tz)})` : tzName(tz);
};

let pickerCount = 0;
// A search box for picking a time zone. Calls onChange(tz) when someone picks one.
function tzPicker(host, value, onChange, inputId) {
  const id = `tzp-${++pickerCount}`;
  host.classList.add('tz-picker');
  host.innerHTML = `
    <input type="text" id="${inputId || id + '-input'}" role="combobox" aria-autocomplete="list" aria-expanded="false"
      aria-controls="${id}-list" autocomplete="off" spellcheck="false" placeholder="Type a city, country or time zone">
    <ul class="tz-list" id="${id}-list" role="listbox" hidden></ul>`;
  const input = host.querySelector('input');
  const list = host.querySelector('ul');
  let current = value;
  let results = [];
  let active = -1;
  input.value = zoneDisplay(current);

  const timeIn = (tz) => { try { return new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date()); } catch { return ''; } };

  function render() {
    const shown = results.slice(0, 60);
    if (!shown.length) {
      list.innerHTML = '<li class="tz-empty">No matching time zones. Try a nearby big city, like Lisbon or Chicago.</li>';
    } else {
      list.innerHTML = shown.map(({ z, via }, i) => `
        <li role="option" id="${id}-o${i}" data-i="${i}" class="tz-opt${i === active ? ' active' : ''}" aria-selected="${z.tz === current}">
          <span class="tz-main">
            <strong>${esc(z.city)}</strong>
            <span class="tz-sub">${esc(via ? `${via} uses this time zone. ` : '')}${esc(z.long || z.region)} (${esc(z.gmt)})</span>
          </span>
          <span class="tz-now">${esc(timeIn(z.tz))}</span>
        </li>`).join('');
    }
    if (active >= 0) {
      input.setAttribute('aria-activedescendant', `${id}-o${active}`);
      const el = list.querySelector('.tz-opt.active');
      if (el) el.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  }
  function open(q) {
    results = searchZones(q);
    active = q ? (results.length ? 0 : -1) : Math.max(0, results.findIndex((r) => r.z.tz === current));
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    render();
  }
  function close(restore = true) {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    if (restore) input.value = zoneDisplay(current);
  }
  function choose(i) {
    const r = results[i];
    if (!r) return;
    current = r.z.tz;
    close();
    onChange(current);
  }

  input.addEventListener('focus', () => { input.select(); open(''); });
  input.addEventListener('click', () => { if (list.hidden) open(''); });
  input.addEventListener('input', () => open(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (list.hidden) { open(''); return; }
      const n = Math.min(results.length, 60);
      if (!n) return;
      active = e.key === 'ArrowDown' ? (active + 1) % n : (active - 1 + n) % n;
      render();
    } else if (e.key === 'Enter') {
      if (!list.hidden) { e.preventDefault(); choose(active); }
    } else if (e.key === 'Escape') {
      if (!list.hidden) { e.preventDefault(); close(); input.select(); }
    }
  });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) close(); }, 120));
  list.addEventListener('pointerdown', (e) => e.preventDefault()); // keep focus in the box
  list.addEventListener('click', (e) => {
    const li = e.target.closest('.tz-opt');
    if (li) choose(+li.dataset.i);
  });

  return { set(tz) { current = tz; input.value = zoneDisplay(tz); } };
}

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
const fmtTime = (mins) => timeFmt.format(new Date(Date.UTC(2000, 0, 1, 0, mins)));
function fmtDay(key, opts) {
  const [y, m, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...opts }).format(new Date(Date.UTC(y, m - 1, d)));
}

/* ------------------------------------------------------------------ */
/* Storage: Supabase (shared) or this browser only (demo)              */
/* ------------------------------------------------------------------ */

/* Sign-in for poll owners: Supabase Auth with an emailed sign-in link. */
function makeAuth({ url, key }) {
  const base = url.replace(/\/+$/, '').replace(/\/rest\/v1$/, '') + '/auth/v1';
  const STORE = 'findatime:session';
  let session = ls.get(STORE, null);
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  async function req(path, opts = {}) {
    const res = await fetch(base + path, { ...opts, headers: { ...headers, ...(opts.headers || {}) } });
    const text = await res.text();
    let j = null;
    try { j = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) throw new Error((j && (j.msg || j.error_description || j.message || j.error)) || `${res.status}`);
    return j;
  }
  const save = (s2) => { session = s2; if (s2) ls.set(STORE, s2); else ls.del(STORE); };
  const fromToken = (j) => ({
    access_token: j.access_token, refresh_token: j.refresh_token,
    expires_at: Date.now() + (j.expires_in || 3600) * 1000,
    user: j.user ? { id: j.user.id, email: j.user.email, name: (j.user.user_metadata && j.user.user_metadata.name) || '' } : null,
  });

  return {
    enabled: true,
    user: () => (session && session.user) || null,
    // After someone clicks the emailed link, Supabase sends them back with the session in the
    // address (#access_token=...). Keep it and tidy the address bar. Returns an error message, if any.
    async fromRedirect() {
      const hash = location.hash.startsWith('#') ? new URLSearchParams(location.hash.slice(1)) : null;
      if (!hash || (!hash.get('access_token') && !hash.get('error_description'))) return null;
      history.replaceState(null, '', location.pathname + location.search);
      if (hash.get('error_description')) return hash.get('error_description').replace(/\+/g, ' ');
      const s2 = fromToken({ access_token: hash.get('access_token'), refresh_token: hash.get('refresh_token'), expires_in: +hash.get('expires_in') });
      try {
        const u = await req('/user', { headers: { Authorization: `Bearer ${s2.access_token}` } });
        s2.user = { id: u.id, email: u.email, name: (u.user_metadata && u.user_metadata.name) || '' };
        save(s2);
        return null;
      } catch (err) { return err.message; }
    },
    // A current access token, refreshed when it's about to expire; null when signed out.
    async token() {
      if (!session) return null;
      if (Date.now() > session.expires_at - 60000) {
        try { save(fromToken(await req('/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }) }))); }
        catch { save(null); return null; }
      }
      return session.access_token;
    },
    // Sign in and sign up are the same: Supabase emails a link, and makes the account if it's new.
    async sendLink(email, name) {
      const back = location.origin + location.pathname;
      const body = { email, create_user: true };
      if (name) body.data = { name };
      await req(`/otp?redirect_to=${encodeURIComponent(back)}`, { method: 'POST', body: JSON.stringify(body) });
    },
    async signOut() {
      const t = session && session.access_token;
      save(null);
      if (t) { try { await req('/logout', { method: 'POST', headers: { Authorization: `Bearer ${t}` } }); } catch { /* already signed out */ } }
    },
  };
}

// Demo mode has no accounts: you're always the owner of everything on this device.
const demoAuth = {
  enabled: false,
  user: () => ({ id: 'demo', email: 'demo mode' }),
  async fromRedirect() { return null; },
  async token() { return null; },
  async sendLink() { throw new Error('sign-in needs Supabase details in config.js'); },
  async signOut() {},
};

function makeSupabaseStore({ url, key }, auth) {
  const base = url.replace(/\/+$/, '').replace(/\/rest\/v1$/, '') + '/rest/v1';
  const headers = { apikey: key, 'Content-Type': 'application/json' };

  async function call(path, opts = {}) {
    const token = await auth.token();
    const authz = token ? { Authorization: `Bearer ${token}` } : key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {};
    const res = await fetch(base + path, { ...opts, headers: { ...headers, ...authz, ...(opts.headers || {}) } });
    if (!res.ok) {
      let msg = `${res.status}`;
      try { const j = await res.json(); msg = j.message || j.hint || msg; } catch { /* no body */ }
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }
  const fromRow = (r) => ({ id: r.id, name: r.name, tz: r.tz, slots: (r.slots || []).map(Number), updatedAt: r.updated_at });
  const pollArgs = (p) => ({ p_title: p.title, p_tz: p.tz, p_dates: p.dates, p_start: p.startMin, p_end: p.endMin, p_step: p.step, p_slots: p.slots });
  const missingSetup = (err) => err.status === 404 || /could not find the function|schema cache/i.test(err.message);
  const rpc = async (fn, body) => {
    try { return await call(`/rpc/${fn}`, { method: 'POST', body: JSON.stringify(body) }); } catch (err) {
      if (missingSetup(err)) throw new Error('the database needs updating. Run supabase-setup.sql again in Supabase');
      throw err;
    }
  };

  return {
    mode: 'supabase',
    async createPoll(id, p) { await rpc('create_poll', { p_id: id, ...pollArgs(p) }); },
    async updatePoll(id, p) { await rpc('update_poll', { p_id: id, ...pollArgs(p) }); },
    async deletePoll(id) { await rpc('delete_poll', { p_id: id }); },
    // Your own polls (the database only returns polls you own).
    async listPolls() {
      if (!auth.user()) return [];
      const rows = await call('/polls?select=id,title,dates,created_at&order=created_at.desc&limit=200');
      return (rows || []).map((r) => ({ id: r.id, title: r.title, dates: r.dates || [] }));
    },
    async getPoll(id) {
      const r = await rpc('get_poll', { p_id: id });
      if (!r) return null;
      return { title: r.title, tz: r.tz, dates: r.dates, startMin: r.start_min, endMin: r.end_min, step: r.step, slots: (r.slots || []).map(Number), createdAt: r.created_at, isOwner: !!r.is_owner, hasOwner: !!r.has_owner };
    },
    // Polls nobody owns yet (made before sign-in existed), for creators to claim.
    async listUnclaimed() {
      if (!auth.user()) return [];
      return ((await rpc('list_unclaimed_polls', {})) || []).map((r) => ({ id: r.id, title: r.title, dates: r.dates || [] }));
    },
    async claimPoll(id) { return rpc('claim_poll', { p_id: id }); },
    async listResponses(pollId) { return ((await rpc('list_responses', { p_poll: pollId })) || []).map(fromRow); },
    async saveResponse(pollId, rid, d) { await rpc('save_response', { p_poll: pollId, p_id: rid, p_name: d.name, p_tz: d.tz, p_slots: d.slots }); },
    async deleteResponse(pollId, rid) { await rpc('delete_response', { p_poll: pollId, p_id: rid }); },
  };
}

function makeLocalStore() {
  const rkey = (id) => 'findatime:resp:' + id;
  return {
    mode: 'local',
    async createPoll(id, p) { const all = ls.get('findatime:polls', {}); all[id] = p; ls.set('findatime:polls', all); },
    async updatePoll(id, p) {
      const all = ls.get('findatime:polls', {});
      if (!all[id]) throw new Error('this poll no longer exists');
      all[id] = { ...all[id], ...p };
      ls.set('findatime:polls', all);
    },
    async deletePoll(id) {
      const all = ls.get('findatime:polls', {});
      delete all[id];
      ls.set('findatime:polls', all);
      ls.del(rkey(id));
    },
    async getPoll(id) { const p = ls.get('findatime:polls', {})[id]; return p ? { ...p, isOwner: true, hasOwner: true } : null; },
    async listUnclaimed() { return []; },
    async claimPoll() { return 'already_yours'; },
    async listPolls() { return Object.entries(ls.get('findatime:polls', {})).map(([id, p]) => ({ id, title: p.title, dates: p.dates || [] })); },
    async listResponses(id) { return Object.values(ls.get(rkey(id), {})); },
    async saveResponse(id, rid, d) { const all = ls.get(rkey(id), {}); all[rid] = { id: rid, ...d, updatedAt: Date.now() }; ls.set(rkey(id), all); },
    async deleteResponse(id, rid) { const all = ls.get(rkey(id), {}); delete all[rid]; ls.set(rkey(id), all); },
  };
}

/* ------------------------------------------------------------------ */
/* Poll maths                                                          */
/* ------------------------------------------------------------------ */

function buildSlots(dates, startMin, endMin, step, tz) {
  const out = new Set();
  for (const k of dates) {
    const [y, m, d] = k.split('-').map(Number);
    for (let t = startMin; t < endMin; t += step) out.add(zonedToUtc(y, m, d, t, tz));
  }
  return [...out].sort((a, b) => a - b);
}

// Lay the poll's UTC slots out as a grid of local dates x local times.
// If the hours wrap past midnight in this zone (an evening poll, or a big time
// difference), the grid starts after the longest quiet gap, so late-night
// times stay in the same column as the evening they belong to.
function prevDayKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
// `startAt` (minutes) forces where each column's day begins, e.g. the start of the viewer's chosen hours.
function buildLayout(slots, tz, step, startAt = null) {
  const local = slots.map((ms) => { const p = partsIn(ms, tz); return { ms, key: keyOf(p), tod: p.h * 60 + p.min }; });
  const tods = [...new Set(local.map((s) => s.tod))].sort((a, b) => a - b);
  let dayStart = 0;
  if (startAt != null) dayStart = startAt;
  else if (tods.length > 1) {
    let best = -1, bestIdx = tods.length - 1;
    tods.forEach((t, i) => {
      const gap = i < tods.length - 1 ? tods[i + 1] - t : tods[0] + 1440 - t;
      if (gap > best) { best = gap; bestIdx = i; }
    });
    // Only shift the day for a real overnight break; near round-the-clock polls use plain calendar days.
    dayStart = best >= 180 ? tods[(bestIdx + 1) % tods.length] : 0;
  }
  const colSet = new Set();
  const rowSet = new Set();
  const placed = [];
  for (const s of local) {
    const col = s.tod < dayStart ? prevDayKey(s.key) : s.key;
    const row = (s.tod - dayStart + 1440) % 1440; // minutes since the grid's first row
    colSet.add(col); rowSet.add(row);
    placed.push({ ms: s.ms, col, row });
  }
  const cols = [...colSet].sort();
  const rows = [...rowSet].sort((a, b) => a - b);
  const ci = new Map(cols.map((c, i) => [c, i]));
  const ri = new Map(rows.map((r, i) => [r, i]));
  const ms = rows.map(() => cols.map(() => null));
  const pos = new Map();
  for (const s of placed) {
    const r = ri.get(s.row), c = ci.get(s.col);
    ms[r][c] = s.ms;
    pos.set(s.ms, { r, c });
  }
  // Mark columns that don't follow straight on from the day before.
  const dayNum = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
  const gapBefore = cols.map((k, i) => i > 0 && dayNum(k) - dayNum(cols[i - 1]) > 1);
  return { cols, rows, ms, pos, step, dayStart, gapBefore };
}

function bestTimes(slots, people, step) {
  if (!people.length) return [];
  const len = step * 60000;
  const blocks = [];
  let cur = null;
  for (const ms of slots) {
    const avail = people.filter((p) => p.set.has(ms));
    const sig = avail.map((p) => p.id).join('\u0000');
    if (cur && ms === cur.end && sig === cur.sig) cur.end = ms + len;
    else {
      if (cur) blocks.push(cur);
      cur = { start: ms, end: ms + len, sig, avail };
    }
  }
  if (cur) blocks.push(cur);
  return blocks
    .filter((b) => b.avail.length > 0)
    .sort((a, b) => b.avail.length - a.avail.length || (b.end - b.start) - (a.end - a.start) || a.start - b.start)
    .slice(0, 6);
}

function rangeLabel(start, end, tz) {
  const a = partsIn(start, tz), b = partsIn(end, tz);
  const aMin = a.h * 60 + a.min, bMin = b.h * 60 + b.min;
  const nextDay = keyOf(a) !== keyOf(b) && bMin !== 0;
  return {
    day: fmtDay(keyOf(a), { weekday: 'short', day: 'numeric', month: 'short' }),
    time: `${fmtTime(aMin)} – ${bMin === 0 ? 'midnight' : fmtTime(bMin)}${nextDay ? ' (next day)' : ''}`,
  };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function newId() {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return [...bytes].map((b) => chars[b % chars.length]).join('');
}
let auth = demoAuth; // set in main()
function forgetPoll(id) {
  ls.del('findatime:me:' + id);
  ls.set('findatime:recent', ls.get('findatime:recent', []).filter((r) => r.id !== id));
}
const nameKey = (name) => 'p_' + name.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[\/\\?#&%]/g, '-').slice(0, 60);
function addRecent(id, title) {
  const list = ls.get('findatime:recent', []).filter((r) => r.id !== id);
  list.unshift({ id, title, at: Date.now() });
  ls.set('findatime:recent', list.slice(0, 8));
}
function savedTz() {
  const t = ls.get('findatime:tz', null);
  return t && isValidTz(t) ? t : detectTz();
}
function messageView(title, body) {
  return `<section class="message"><h1>${esc(title)}</h1><p>${body}</p></section>`;
}

// Arrow-key movement across a grid of cells, skipping empty positions.
function moveFocus(els, r, c, dr, dc) {
  let nr = r + dr, nc = c + dc;
  while (nr >= 0 && nr < els.length && nc >= 0 && nc < els[0].length) {
    if (els[nr][nc]) return els[nr][nc];
    nr += dr; nc += dc;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Create a poll                                                       */
/* ------------------------------------------------------------------ */

// `edit` is { id, poll } when editing an existing poll.
function showCreate(store, edit = null) {
  const poll = edit && edit.poll;
  const tz = poll ? poll.tz : detectTz();
  const now = partsIn(Date.now(), tz);
  const todayKey = keyOf(now);
  const selected = new Set(poll ? poll.dates : []);
  const firstSel = [...selected].sort()[0];
  const minMonth = firstSel && firstSel < todayKey
    ? { y: +firstSel.slice(0, 4), m: +firstSel.slice(5, 7) }
    : { y: now.y, m: now.m };
  let month = firstSel ? { y: +firstSel.slice(0, 4), m: +firstSel.slice(5, 7) } : { y: now.y, m: now.m };
  if (month.y * 12 + month.m < minMonth.y * 12 + minMonth.m) month = { ...minMonth };

  const startSel = poll ? poll.startMin : 540;
  const endSel = poll ? (poll.endMin > 1440 ? poll.endMin - 1440 : poll.endMin) : 1260;
  const stepSel = poll ? poll.step : 30;

  const hourOpts = (from, to, sel) => {
    let h = '';
    for (let t = from; t <= to; t += 30) h += `<option value="${t}"${t === sel ? ' selected' : ''}>${t === 1440 ? 'Midnight' : fmtTime(t)}</option>`;
    return h;
  };
  const stepOpts = [[15, '15 minutes'], [30, '30 minutes'], [60, '1 hour']]
    .map(([v, l]) => `<option value="${v}"${v === stepSel ? ' selected' : ''}>${l}</option>`).join('');

  app.innerHTML = `
    <section class="create">
      <div class="create-intro">
        ${edit
          ? `<h1>Edit poll</h1>
             <p class="lede">Changes show up for everyone straight away. People's answers are kept for any times still in the poll.</p>
             <p><a href="?poll=${esc(edit.id)}">Back to the poll</a></p>`
          : `<h1>Find a time that works for everyone</h1>
             <p class="lede">Pick the days and hours you're considering. Everyone marks when they're free, and each person sees the times in their own time zone.</p>`}
      </div>
      <form class="card create-form" novalidate>
        <label class="field">
          <span>What's it for?</span>
          <input name="title" maxlength="100" placeholder="Session planning" autocomplete="off" required value="${poll ? esc(poll.title) : ''}">
        </label>

        <fieldset class="field">
          <legend>Which days?</legend>
          <div class="cal" aria-label="Choose dates"></div>
          <p class="hint"><span class="date-count"></span> Click or drag across days to pick them. They don't need to be next to each other.</p>
        </fieldset>

        <div class="field-row">
          <label class="field"><span>From</span><select name="start">${hourOpts(0, 1410, startSel)}</select></label>
          <label class="field"><span>Until</span><select name="end">${hourOpts(30, 1440, endSel)}</select></label>
          <label class="field"><span>Slots of</span><select name="step">${stepOpts}</select></label>
        </div>
        <p class="hint overnight" hidden>The end time is before the start, so each day runs past midnight.</p>
        <p class="hint step-warning" hidden>Changing the slot length means people who already answered will need to mark their times again.</p>

        <div class="field">
          <label for="create-tz">Those hours are in</label>
          <div class="tz-host"></div>
          <input type="hidden" name="tz" value="${esc(tz)}">
        </div>

        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary" type="submit">${edit ? 'Save changes' : 'Create poll'}</button>

        ${edit ? `
          <div class="manage-extra">
            <div>
              <button type="button" class="link-btn danger" data-act="delete">Delete this poll</button>
              <p class="hint">Deletes the poll and everyone's answers. This can't be undone.</p>
            </div>
          </div>` : ''}
      </form>
      ${edit ? '' : '<aside class="recent" aria-live="polite" hidden><div class="claim-box" hidden></div><div class="mine-list"></div></aside>'}
    </section>`;
  if (!edit) {
    const aside = app.querySelector('.recent');
    const reload = () => fillPollList(store, aside);
    reload();
    fillClaims(store, aside, reload);
  }

  const form = app.querySelector('form');
  const cal = app.querySelector('.cal');
  const countEl = app.querySelector('.date-count');
  const errEl = app.querySelector('.form-error');
  const overnightEl = app.querySelector('.overnight');
  const stepWarn = app.querySelector('.step-warning');
  tzPicker(app.querySelector('.create-form .tz-host'), tz, (z) => { form.tz.value = z; }, 'create-tz');

  const updateCount = () => {
    countEl.textContent = selected.size ? `${selected.size} day${selected.size === 1 ? '' : 's'} picked.` : 'No days picked yet.';
  };
  const updateOvernight = () => { overnightEl.hidden = +form.end.value > +form.start.value; };
  form.start.addEventListener('change', updateOvernight);
  form.end.addEventListener('change', updateOvernight);
  form.step.addEventListener('change', () => { stepWarn.hidden = !edit || +form.step.value === poll.step; });
  updateCount();
  updateOvernight();

  function renderCal() {
    const { y, m } = month;
    const first = new Date(Date.UTC(y, m - 1, 1));
    const lead = (first.getUTCDay() + 6) % 7;
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const atStart = y * 12 + m <= minMonth.y * 12 + minMonth.m;
    const wk = [];
    for (let i = 0; i < 7; i++) wk.push(fmtDay(`2024-01-${pad(1 + i)}`, { weekday: 'short' })); // 1 Jan 2024 was a Monday
    let cells = '';
    for (let i = 0; i < lead; i++) cells += '<span></span>';
    for (let d = 1; d <= days; d++) {
      const k = `${y}-${pad(m)}-${pad(d)}`;
      const off = k < todayKey && !selected.has(k);
      cells += `<button type="button" class="day${selected.has(k) ? ' on' : ''}${k === todayKey ? ' today' : ''}" data-key="${k}" ${off ? 'disabled' : ''} aria-pressed="${selected.has(k)}">${d}</button>`;
    }
    cal.innerHTML = `
      <div class="cal-head">
        <button type="button" class="icon-btn" data-nav="-1" ${atStart ? 'disabled' : ''} aria-label="Previous month">‹</button>
        <strong>${fmtDay(`${y}-${pad(m)}-01`, { month: 'long', year: 'numeric' })}</strong>
        <button type="button" class="icon-btn" data-nav="1" aria-label="Next month">›</button>
      </div>
      <div class="cal-grid">${wk.map((w) => `<span class="wk">${esc(w)}</span>`).join('')}${cells}</div>`;
  }

  let dragMode = null;
  const setDay = (btn, on) => {
    const k = btn.dataset.key;
    if (on) selected.add(k); else selected.delete(k);
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on);
    updateCount();
  };
  cal.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      let { y, m } = month;
      m += +nav.dataset.nav;
      if (m < 1) { m = 12; y--; }
      if (m > 12) { m = 1; y++; }
      month = { y, m };
      renderCal();
      return;
    }
    const day = e.target.closest('.day');
    if (day && e.detail === 0) setDay(day, !selected.has(day.dataset.key)); // keyboard
  });
  cal.addEventListener('pointerdown', (e) => {
    const day = e.target.closest('.day:not([disabled])');
    if (!day || e.button > 0) return;
    e.preventDefault();
    cal.setPointerCapture(e.pointerId);
    dragMode = !selected.has(day.dataset.key);
    setDay(day, dragMode);
  });
  cal.addEventListener('pointermove', (e) => {
    if (dragMode === null) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const day = el && el.closest && el.closest('.day:not([disabled])');
    if (day && cal.contains(day)) setDay(day, dragMode);
  });
  const endDrag = () => { dragMode = null; };
  cal.addEventListener('pointerup', endDrag);
  cal.addEventListener('pointercancel', endDrag);

  renderCal();

  const fail = (msg) => { errEl.textContent = msg; errEl.hidden = false; };

  if (edit) {
    let armed = false;
    app.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]');
      if (!act) return;
      if (act.dataset.act === 'delete') {
        if (!armed) {
          armed = true;
          act.textContent = 'Click again to delete the poll and all answers';
          setTimeout(() => { armed = false; if (act.isConnected) act.textContent = 'Delete this poll'; }, 5000);
          return;
        }
        act.disabled = true;
        act.textContent = 'Deleting…';
        try {
          await store.deletePoll(edit.id);
          forgetPoll(edit.id);
          location.href = './';
        } catch (err) {
          console.error(err);
          act.disabled = false;
          act.textContent = 'Delete this poll';
          fail(`The poll wasn't deleted: ${err.message}.`);
        }
      }
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.hidden = true;
    const title = form.title.value.trim();
    if (!title) { form.title.focus(); return fail('Give the poll a name so people know what it is.'); }
    if (!selected.size) return fail('Pick at least one day.');
    const start = +form.start.value;
    let end = +form.end.value;
    if (end <= start) end += 1440;
    const step = +form.step.value;
    const zone = form.tz.value;
    const dates = [...selected].sort();
    const slots = buildSlots(dates, start, end, step, zone);
    if (slots.length > MAX_SLOTS) return fail(`That's ${slots.length.toLocaleString()} time slots, and the limit is ${MAX_SLOTS.toLocaleString()}. Pick fewer days, a shorter time range or longer slots.`);
    const btn = form.querySelector('button[type=submit]');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = edit ? 'Saving…' : 'Creating poll…';
    const data = { title, tz: zone, dates, startMin: start, endMin: end, step, slots };
    try {
      if (edit) {
        await store.updatePoll(edit.id, data);
        addRecent(edit.id, title);
        location.href = `?poll=${edit.id}`;
      } else {
        const id = newId();
        await store.createPoll(id, { ...data, createdAt: Date.now() });
        addRecent(id, title);
        location.href = `?poll=${id}`;
      }
    } catch (err) {
      console.error(err);
      btn.disabled = false;
      btn.textContent = label;
      fail(`${edit ? "The changes weren't saved" : "The poll wasn't created"}: ${err.message}.`);
    }
  });
}

// Home page lists. Signed in: your own polls from the database, on any device.
// Signed out: polls opened in this browser, so people can find polls they've answered.
function pollListHtml(polls, heading, canEdit) {
  const today = keyOf(partsIn(Date.now(), detectTz()));
  const last = (p) => (p.dates && p.dates.length ? p.dates[p.dates.length - 1] : null);
  const first = (p) => (p.dates && p.dates.length ? p.dates[0] : '');
  const upcoming = polls.filter((p) => !last(p) || last(p) >= today).sort((a, b) => first(a).localeCompare(first(b)));
  const past = polls.filter((p) => last(p) && last(p) < today).sort((a, b) => last(b).localeCompare(last(a)));
  const short = (k) => fmtDay(k, { day: 'numeric', month: 'short' });
  const range = (p) => (!p.dates || !p.dates.length ? '' : p.dates.length === 1 || first(p) === last(p) ? short(first(p)) : `${short(first(p))} – ${short(last(p))}`);
  const item = (p) => `
    <li>
      <a href="?poll=${esc(p.id)}">${esc(p.title)}</a>
      <span class="poll-dates">${esc(range(p))}</span>
      ${canEdit ? `<a class="recent-edit" href="?poll=${esc(p.id)}&amp;edit=1">Edit</a>` : ''}
    </li>`;
  return `
    <h2>${heading}</h2>
    ${upcoming.length ? `<ul>${upcoming.map(item).join('')}</ul>` : '<p class="hint">No upcoming polls.</p>'}
    ${past.length ? `<details class="past"><summary>Past polls (${past.length})</summary><ul>${past.map(item).join('')}</ul></details>` : ''}`;
}
async function fillPollList(store, aside) {
  if (!aside) return;
  const el = aside.querySelector('.mine-list');
  try {
    const mine = await store.listPolls();
    el.innerHTML = mine.length
      ? pollListHtml(mine, 'Your polls', true)
      : '<h2>Your polls</h2><p class="hint">Polls you create show up here, on any device you sign in on.</p>';
  } catch (err) {
    console.error(err);
    el.innerHTML = `<h2>Your polls</h2><p class="hint error">Your polls didn't load: ${esc(err.message)}.</p>`;
  }
  aside.hidden = false;
}
// Polls from before sign-in have no owner. Creators claim their own, on trust.
async function fillClaims(store, aside, onClaim) {
  const box = aside && aside.querySelector('.claim-box');
  if (!box) return;
  let polls = [];
  try { polls = await store.listUnclaimed(); } catch (err) { console.error(err); return; }
  if (!polls.length) { box.hidden = true; return; }
  const short = (k) => fmtDay(k, { day: 'numeric', month: 'short' });
  const range = (p) => (!p.dates.length ? '' : p.dates.length === 1 ? short(p.dates[0]) : `${short(p.dates[0])} – ${short(p.dates[p.dates.length - 1])}`);
  box.innerHTML = `
    <h2>Did you make any of these?</h2>
    <p class="hint">These polls were made before accounts existed, so nobody owns them yet. Claim yours to add them to Your polls. After that, only you can see them in a list, edit them or copy their link.</p>
    <ul>${polls.map((p) => `
      <li>
        <a href="?poll=${esc(p.id)}">${esc(p.title)}</a>
        <span class="poll-dates">${esc(range(p))}</span>
        <button type="button" class="btn claim-btn" data-claim="${esc(p.id)}">This is mine</button>
      </li>`).join('')}</ul>`;
  box.hidden = false;
  aside.hidden = false;
  box.querySelectorAll('[data-claim]').forEach((btn) => btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = 'Claiming…';
    try {
      const result = await store.claimPoll(btn.dataset.claim);
      const li = btn.closest('li');
      if (result === 'claimed' || result === 'already_yours') li.remove();
      else { btn.replaceWith(Object.assign(document.createElement('span'), { className: 'poll-dates', textContent: 'Someone else just claimed this one' })); }
      if (!box.querySelector('li [data-claim]')) box.hidden = true;
      onClaim();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'This is mine';
      alertIn(box, `That didn't work: ${err.message}.`);
    }
  }));
}
function alertIn(el, msg) {
  let p = el.querySelector('.form-error');
  if (!p) { p = document.createElement('p'); p.className = 'form-error'; p.setAttribute('role', 'alert'); el.appendChild(p); }
  p.textContent = msg;
}
function fillRecentList(el) {
  const recent = ls.get('findatime:recent', []).map((r) => ({ id: r.id, title: r.title, dates: null }));
  if (!el || !recent.length) return;
  el.innerHTML = pollListHtml(recent, 'Polls you opened on this device', false);
  el.hidden = false;
}

/* ------------------------------------------------------------------ */
/* Sign in (poll owners only)                                          */
/* ------------------------------------------------------------------ */

function showSignIn(store, error, mode = 'signin') {
  const join = mode === 'join';
  app.innerHTML = `
    <section class="create signin-view">
      <div class="create-intro">
        <h1>Find a time that works for everyone</h1>
        <p class="lede">Creators sign in to make polls and see the ones they've made. To answer a poll, just open the link you were sent. No account needed.</p>
      </div>
      <div class="card create-form signin-card">
        <div class="auth-tabs" role="tablist">
          <button type="button" role="tab" data-mode="signin" aria-selected="${!join}">Sign in</button>
          <button type="button" role="tab" data-mode="join" aria-selected="${join}">Create creator account</button>
        </div>
        <form class="signin-form" novalidate>
          ${join ? `
          <label class="field">
            <span>Your name</span>
            <input name="name" autocomplete="name" maxlength="60" placeholder="What your friends call you" enterkeyhint="next" required>
          </label>` : ''}
          <label class="field">
            <span>Your email</span>
            <input type="email" name="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" placeholder="you@example.com" enterkeyhint="send" required>
          </label>
          <p class="form-error" role="alert"${error ? '' : ' hidden'}>${error ? `Sign-in didn't work: ${esc(error)}. Request a new link below.` : ''}</p>
          <button class="btn primary" type="submit">${join ? 'Create my account' : 'Email me a sign-in link'}</button>
          <p class="hint">${join
            ? "We'll email you a link to confirm your account. Open it on this device and you're in. No password needed."
            : "We'll email you a link. Open it on this device to sign in. No password needed. New here? Use Create creator account."}</p>
        </form>
      </div>
      <aside class="recent" hidden></aside>
    </section>`;
  fillRecentList(app.querySelector('.recent'));
  app.querySelectorAll('.auth-tabs [data-mode]').forEach((t) => t.addEventListener('click', () => {
    if (t.dataset.mode !== mode) {
      history.replaceState(null, '', t.dataset.mode === 'join' ? '?join=1' : location.pathname);
      showSignIn(store, null, t.dataset.mode);
    }
  }));
  const form = app.querySelector('.signin-form');
  const errEl = form.querySelector('.form-error');
  // On phones, don't open the keyboard by itself; when it opens, keep the box being typed in visible.
  const touch = matchMedia('(pointer: coarse)').matches;
  if (!touch) (join ? form.name : form.email).focus({ preventScroll: true });
  const keepVisible = () => {
    const el = document.activeElement;
    if (el && form.contains(el) && el.matches('input')) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  form.addEventListener('focusin', () => { if (touch) setTimeout(keepVisible, 300); });
  if (touch && window.visualViewport) visualViewport.addEventListener('resize', keepVisible);
  if (join) form.name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); form.email.focus(); } });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = form.email.value.trim();
    const name = join ? form.name.value.trim().replace(/\s+/g, ' ') : '';
    const fail = (m, field) => { errEl.textContent = m; errEl.hidden = false; if (field) field.focus(); };
    if (join && !name) return fail('Add your name so people know whose poll it is.', form.name);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Enter the email address you want to sign in with.', form.email);
    const btn = form.querySelector('button[type=submit]');
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Sending…';
    try {
      await auth.sendLink(email, name);
      form.innerHTML = `
        <h2>Check your email</h2>
        <p>We sent a link to <strong>${esc(email)}</strong>. Open it on this device and you'll come straight back here, signed in.</p>
        <p class="hint">Nothing there after a few minutes? Check your spam folder, or <a href="">try again</a>.</p>`;
    } catch (err) {
      btn.disabled = false; btn.textContent = label;
      fail(/rate|seconds|too many/i.test(err.message)
        ? `Too many sign-in emails just now (${err.message}). Wait a little and try again.`
        : `The email wasn't sent: ${err.message}.`);
    }
  });
}

function renderAccount() {
  const el = document.getElementById('account');
  if (!el || !auth.enabled) return;
  const u = auth.user();
  el.innerHTML = u
    ? `<span class="account-email" title="${esc(u.email)}">${esc(u.name || u.email)}</span><button type="button" class="link-btn" data-auth="signout">Sign out</button>`
    : (new URLSearchParams(location.search).get('poll') ? '<a href="./">Sign in</a><a href="./?join=1">Create creator account</a>' : '');
  el.hidden = !el.innerHTML;
  const out = el.querySelector('[data-auth=signout]');
  if (out) out.addEventListener('click', async () => { await auth.signOut(); location.href = './'; });
}

/* ------------------------------------------------------------------ */
/* Edit a poll: check this browser can manage it first                 */
/* ------------------------------------------------------------------ */

async function showEdit(store, id) {
  app.innerHTML = '<p class="loading">Loading poll…</p>';
  let poll;
  try { poll = await store.getPoll(id); } catch (err) {
    app.innerHTML = messageView("This poll didn't load", `The database said: ${esc(err.message)}. Check your connection and reload the page.`);
    return;
  }
  if (!poll) {
    forgetPoll(id);
    app.innerHTML = messageView('There is no poll at this link', 'It may have been deleted. <a href="./">Create a new poll</a>.');
    return;
  }
  if (!poll.isOwner) {
    app.innerHTML = auth.user()
      ? messageView('Only the person who made this poll can edit it', `You're signed in as ${esc(auth.user().email)}. <a href="?poll=${esc(id)}">Back to the poll</a>.`)
      : messageView('Sign in to edit this poll', `Only the person who made a poll can edit it. <a href="./">Sign in</a>, then open the poll again.`);
    return;
  }
  document.title = `Edit ${poll.title} | ${SITE}`;
  showCreate(store, { id, poll });
}

/* ------------------------------------------------------------------ */
/* View and answer a poll                                              */
/* ------------------------------------------------------------------ */

async function showPoll(store, id) {
  app.innerHTML = '<p class="loading">Loading poll…</p>';
  let poll;
  try { poll = await store.getPoll(id); } catch (err) {
    console.error(err);
    app.innerHTML = messageView("This poll didn't load", `The database said: ${esc(err.message)}. Check your connection and reload the page.`);
    return;
  }
  if (!poll) {
    forgetPoll(id);
    app.innerHTML = messageView('There is no poll at this link', 'It may have been deleted. Check the link you were sent, or <a href="./">create a new poll</a>.');
    return;
  }
  addRecent(id, poll.title);
  document.title = `${poll.title} | ${SITE}`;

  const S = {
    id, poll,
    step: poll.step,
    slots: poll.slots.slice().sort((a, b) => a - b),
    tz: savedTz(),
    responses: [],
    loaded: false,
    me: ls.get('findatime:me:' + id, null),
    mine: new Set(),
    mineLoaded: false,
    L: null,
    mineEls: [], groupEls: [], groupByMs: new Map(),
    hover: null,
    removeArmed: false,
    hours: ls.get('findatime:hours:' + id, null), // { from, to } in the viewer's own clock, minutes
    answeredOnly: ls.get('findatime:answered:' + id, false),
    mineRows: new Set(),
  };

  app.innerHTML = `
    <section class="poll">
      <div class="poll-head">
        <h1 class="poll-title">${esc(poll.title)}</h1>
        ${poll.isOwner ? `
        <div class="head-actions">
          <button class="btn" type="button" data-act="copy">Copy link</button>
          <button class="btn" type="button" data-act="edit">Edit poll</button>
        </div>` : auth.enabled && auth.user() && !poll.hasOwner ? `
        <div class="head-actions">
          <button class="btn" type="button" data-act="claim" title="This poll was made before accounts existed">This is my poll</button>
        </div>` : ''}
      </div>
      <div class="tzline">
        <label for="tz-input">Showing times in</label>
        <div class="tz-host"></div>
        <span class="tz-note"></span>
      </div>
      <div class="hours-line">
        <label for="hours-from">Show</label>
        <select id="hours-from" aria-label="Show hours from"></select>
        <span>to</span>
        <select id="hours-to" aria-label="Show hours until"></select>
        <span class="hours-note"></span>
      </div>

      <div class="tabs" role="tablist">
        <button type="button" role="tab" data-tab="mine" aria-selected="true">Your availability</button>
        <button type="button" role="tab" data-tab="group" aria-selected="false">Group</button>
      </div>

      <div class="board" data-tab="mine">
        <section class="panel mine-panel" aria-labelledby="mine-h">
          <div class="panel-head">
            <h2 id="mine-h">Your availability</h2>
            <div class="me-line"></div>
          </div>
          <div class="mine-body"></div>
        </section>

        <section class="panel group-panel" aria-labelledby="group-h">
          <div class="panel-head">
            <h2 id="group-h">Group availability</h2>
            <div class="legend" aria-hidden="true"><span class="legend-lo">0</span><span class="legend-bar"></span><span class="legend-hi">0</span></div>
          </div>
          <label class="toggle"><input type="checkbox" class="answered-only"${S.answeredOnly ? ' checked' : ''}> Only show hours someone can make</label>
          <div class="day-nav" hidden><button type="button" class="btn day-prev" aria-label="Earlier days">‹ Earlier</button><span class="day-nav-hint">More days this way. Swipe or tap.</span><button type="button" class="btn day-next" aria-label="Later days">Later ›</button></div>
          <div class="grid-wrap"><div class="grid group-grid"></div></div>
          <p class="grid-empty group-empty" hidden></p>
        </section>

        <button type="button" class="btn see-results" data-act="see-results">See results</button>
        <aside class="side">
          <div class="side-block">
            <h2>Best times</h2>
            <ol class="best"></ol>
          </div>
          <div class="side-block">
            <h2 class="people-h">Responses</h2>
            <ul class="people"></ul>
          </div>
        </aside>
      </div>
    </section>`;

  const $ = (s) => app.querySelector(s);
  const board = $('.board');
  const mineBody = $('.mine-body');
  const meLine = $('.me-line');
  const groupGrid = $('.group-grid');
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  tip.setAttribute('role', 'status');
  document.body.appendChild(tip);

  /* ---- share a chosen time in everyone's time zone ---- */
  const pick = document.createElement('dialog');
  pick.className = 'pick';
  pick.setAttribute('aria-labelledby', 'pick-title');
  document.body.appendChild(pick);
  pick.addEventListener('click', (e) => { if (e.target === pick) pick.close(); }); // click outside the card
  let picked = null;

  const MIN = 60000;
  // The span of the poll on the day (column) a time belongs to, so Start can move anywhere in it.
  function dayWindow(ms) {
    const col = (S.L.pos.get(ms) || {}).c;
    const day = S.slots.filter((x) => (S.L.pos.get(x) || {}).c === col);
    if (!day.length) return { from: ms, to: ms + S.step * MIN };
    return { from: day[0], to: day[day.length - 1] + S.step * MIN };
  }

  function personRange(start, end, tz) {
    const a = partsIn(start, tz), b = partsIn(end, tz);
    const aMin = a.h * 60 + a.min, bMin = b.h * 60 + b.min;
    const day = fmtDay(keyOf(a), { weekday: 'short', day: 'numeric', month: 'short' });
    const nextDay = keyOf(a) !== keyOf(b) && bMin !== 0;
    return { day, time: `${fmtTime(aMin)} – ${bMin === 0 ? 'midnight' : fmtTime(bMin)}${nextDay ? ' (next day)' : ''}` };
  }
  const cityOf = (tz) => (getZoneIndex().find((z) => z.tz === tz) || { city: tzName(tz) }).city;

  function pickData() {
    const { start, end } = picked;
    const inRange = S.slots.filter((ms) => ms < end && ms + S.step * MIN > start); // any slot the event touches
    const P = people();
    const rows = P.map((p) => {
      const n = inRange.filter((ms) => p.set.has(ms)).length;
      const status = n === inRange.length && n > 0 ? 'free' : n === 0 ? 'busy' : 'part';
      const tz = p.tz && isValidTz(p.tz) ? p.tz : S.tz;
      return { name: p.name, me: p.me, tz, status, ...personRange(start, end, tz) };
    });
    const order = { free: 0, part: 1, busy: 2 };
    rows.sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
    // One line per local time, west to east, with the people who share it.
    const groups = new Map();
    for (const r of rows) {
      const off = offsetMs(start, r.tz);
      const key = `${off}|${r.day}|${r.time}`;
      if (!groups.has(key)) groups.set(key, { off, day: r.day, time: r.time, gmt: gmtLabel(r.tz, start), cities: [], people: [] });
      const g = groups.get(key);
      const city = cityOf(r.tz);
      if (!g.cities.includes(city)) g.cities.push(city);
      g.people.push(r);
    }
    const lines = [...groups.values()].sort((a, b) => a.off - b.off);
    return { rows, lines, free: rows.filter((r) => r.status === 'free').length, total: rows.length, mine: personRange(start, end, S.tz) };
  }

  function renderPick() {
    const d = pickData();
    const lenMin = Math.round((picked.end - picked.start) / MIN);
    const lens = [...new Set([15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480, lenMin])].sort((a, b) => a - b);
    const lenLabel = (m) => (m < 60 ? `${m} minutes` : m % 60 === 0 ? `${m / 60} hour${m === 60 ? '' : 's'}` : `${Math.floor(m / 60)} h ${m % 60} min`);
    const w = picked.window;
    const firstDay = keyOf(partsIn(w.from, S.tz));
    const starts = [];
    for (let t = w.from; t < w.to; t += 15 * MIN) starts.push(t);
    if (!starts.includes(picked.start)) { starts.push(picked.start); starts.sort((a, b) => a - b); }
    const startLabel = (t) => {
      const p = partsIn(t, S.tz);
      return `${fmtTime(p.h * 60 + p.min)}${keyOf(p) !== firstDay ? ' (next day)' : ''}`;
    };
    const blockNote = picked.block && picked.block.end - picked.block.start > 60 * MIN
      ? (() => { const r = personRange(picked.block.start, picked.block.end, S.tz); return ` Best stretch: ${r.time}.`; })()
      : '';
    const statusText = { free: 'Free', part: 'Free for part', busy: 'Not free' };
    pick.innerHTML = `
      <div class="pick-card">
        <div class="pick-head">
          <img class="pick-logo" src="logo.png" alt="" width="40" height="40">
          <div>
            <p class="pick-poll">${esc(poll.title)}</p>
            <h2 id="pick-title">${esc(d.mine.day)}, ${esc(d.mine.time)}</h2>
            <p class="pick-sub">${esc(cityOf(S.tz))} time (${esc(gmtLabel(S.tz, picked.start))}). ${d.total ? `${d.free} of ${d.total} free for the whole time.` : 'Nobody has answered yet.'}${esc(blockNote)}</p>
          </div>
        </div>
        ${d.total ? `
        <table class="pick-table">
          <thead><tr><th scope="col">Local time</th><th scope="col">Who</th></tr></thead>
          <tbody>${d.lines.map((g) => `
            <tr>
              <th scope="row">
                <span class="pick-time">${esc(g.time)}</span>
                <span class="pick-zone">${esc(g.day)}, ${esc(g.cities.join(', '))} (${esc(g.gmt)})</span>
              </th>
              <td><ul class="pick-people">${g.people.map((r) => `
                <li class="${r.status}"><span class="pick-name">${esc(r.name)}${r.me ? ' <span class="you">(you)</span>' : ''}</span>
                  <span class="pick-status ${r.status}">${statusText[r.status]}</span></li>`).join('')}
              </ul></td>
            </tr>`).join('')}
          </tbody>
        </table>` : ''}
      </div>
      <div class="pick-actions">
        <span class="pick-controls">
          <label class="pick-len">Start
            <select name="start">${starts.map((t) => `<option value="${t}"${t === picked.start ? ' selected' : ''}>${esc(startLabel(t))}</option>`).join('')}</select>
          </label>
          <label class="pick-len">Length
            <select name="len">${lens.map((m) => `<option value="${m}"${m === lenMin ? ' selected' : ''}>${lenLabel(m)}</option>`).join('')}</select>
          </label>
        </span>
        <span class="pick-btns">
          <button type="button" class="btn primary" data-pick="copy">Copy as text</button>
          <button type="button" class="btn" data-pick="close">Close</button>
        </span>
      </div>`;
    pick.querySelectorAll('.pick-actions select').forEach((sel) => sel.addEventListener('change', () => {
      const len = +pick.querySelector('select[name=len]').value * MIN;
      picked.start = +pick.querySelector('select[name=start]').value;
      picked.end = picked.start + len;
      renderPick();
      pick.querySelector(`select[name=${sel.name}]`).focus(); // keep keyboard place after redrawing
    }));
  }

  function pickText() {
    const d = pickData();
    const statusText = { free: 'free', part: 'free for part of it', busy: "can't make it" };
    const lines = [
      poll.title,
      `${d.mine.day}, ${d.mine.time} (${cityOf(S.tz)} time, ${gmtLabel(S.tz, picked.start)})`,
      d.total ? `${d.free} of ${d.total} free for the whole time` : '',
      '',
      ...d.lines.map((g) => `${g.time}, ${g.day}, ${g.cities.join(', ')} (${g.gmt}): ${g.people.map((r) => `${r.name}${r.status === 'free' ? '' : ` (${statusText[r.status]})`}`).join(', ')}`),
      '',
      `Poll: ${location.origin}${location.pathname}?poll=${id}`,
    ];
    return lines.filter((l, i) => l !== '' || (i > 0 && lines[i - 1] !== '')).join('\n').trim();
  }

  pick.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    if (b.dataset.pick === 'close') pick.close();
    if (b.dataset.pick === 'copy') {
      const text = pickText();
      try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; }
      catch { window.prompt('Copy this text:', text); }
      setTimeout(() => { if (b.isConnected) b.textContent = 'Copy as text'; }, 2000);
    }
  });

  // Opens on 1 hour from the chosen time. From a best-times block, it starts at the block and
  // remembers the block so you can slide the hour around inside it.
  function openPick(start, blockEnd) {
    hideTip();
    const len = Math.min(60 * MIN, blockEnd ? blockEnd - start : 60 * MIN);
    picked = { start, end: start + len, window: dayWindow(start), block: blockEnd ? { start, end: blockEnd } : null };
    renderPick();
    if (!pick.open) pick.showModal();
  }

  /* ---- people, counts ---- */
  function people() {
    const list = S.responses
      .filter((r) => !S.me || r.id !== S.me.key)
      .map((r) => ({ id: r.id, name: r.name, tz: r.tz, set: new Set(r.slots) }));
    if (S.me) {
      const saved = S.responses.some((r) => r.id === S.me.key);
      if (saved || S.mine.size) list.push({ id: S.me.key, name: S.me.name, tz: S.tz, set: S.mine, me: true });
    }
    return list;
  }

  /* ---- which rows and days each grid shows ---- */
  const realTod = (r) => (S.L.rows[r] + S.L.dayStart) % 1440;
  function inHours(t) {
    const h = S.hours;
    if (!h || (h.from === 0 && h.to === 1440)) return true;
    return h.from < h.to ? t >= h.from && t < h.to : t >= h.from || t < h.to;
  }
  // Rows (by index into S.L.rows) and columns a grid should show.
  function visible(kind, counts) {
    const L = S.L;
    let R = L.rows.map((_, r) => r).filter((r) => inHours(realTod(r)));
    if (kind === 'group' && S.answeredOnly && counts) R = R.filter((r) => L.ms[r].some((ms) => ms != null && counts.get(ms) > 0));
    const C = L.cols.map((_, c) => c).filter((c) => R.some((r) => L.ms[r][c] != null));
    return { R, C };
  }
  const dayNum = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
  const gapsFor = (C) => C.map((c, i) => i > 0 && dayNum(S.L.cols[c]) - dayNum(S.L.cols[C[i - 1]]) > 1);

  /* ---- grid markup shared by both grids ---- */
  function gridHtml(kind, R, C) {
    const L = S.L;
    const gaps = gapsFor(C);
    let h = '<div class="corner"></div>';
    C.forEach((c, i) => {
      if (gaps[i]) h += '<div class="day-gap head" aria-hidden="true"></div>';
      const col = L.cols[c];
      h += `<div class="colhead"><span class="dow">${esc(fmtDay(col, { weekday: 'short' }))}</span><span class="dom">${esc(fmtDay(col, { day: 'numeric', month: 'short' }))}</span></div>`;
    });
    let anchor = L.rows[R[0]];
    R.forEach((r, i) => {
      const off = L.rows[r];
      if (i > 0 && off - L.rows[R[i - 1]] > S.step) {
        h += '<div class="gap" aria-hidden="true"></div>';
        anchor = off;
      }
      const tod = (off + L.dayStart) % 1440;
      const nextDay = off + L.dayStart >= 1440;
      const label = (off - anchor) % 60 === 0 ? fmtTime(tod) : '';
      const hourEnd = (off + S.step - anchor) % 60 === 0;
      h += `<div class="tl${nextDay && label ? ' next' : ''}"${nextDay && label ? ' title="Next day"' : ''}>${esc(label)}</div>`;
      C.forEach((c, j) => {
        if (gaps[j]) h += '<div class="day-gap" aria-hidden="true"></div>';
        if (L.ms[r][c] == null) { h += '<div class="cell off" aria-hidden="true"></div>'; return; }
        const realDay = nextDay ? keyOf(partsIn(L.ms[r][c], S.tz)) : L.cols[c];
        const aria = `${fmtDay(realDay, { weekday: 'long', day: 'numeric', month: 'long' })}, ${fmtTime(tod)}`;
        h += `<button type="button" class="cell${hourEnd ? ' hr' : ''}" data-r="${r}" data-c="${c}" tabindex="-1" aria-label="${esc(aria)}"${kind === 'mine' ? ' aria-pressed="false"' : ''}></button>`;
      });
    });
    return h;
  }
  function collect(grid) {
    const els = S.L.rows.map(() => S.L.cols.map(() => null));
    grid.querySelectorAll('.cell[data-r]').forEach((el) => { els[+el.dataset.r][+el.dataset.c] = el; });
    const first = grid.querySelector('.cell[data-r]');
    if (first) first.tabIndex = 0;
    return els;
  }
  // Column tracks, plus a row height that keeps long polls from getting huge.
  function sizeGrid(grid, R, C) {
    const tracks = ['var(--tl-w)'];
    gapsFor(C).forEach((g) => {
      if (g) tracks.push('var(--day-gap)');
      tracks.push('minmax(var(--cell-min), 1fr)');
    });
    grid.style.gridTemplateColumns = tracks.join(' ');
    const base = ({ 15: 1.2, 30: 1.75, 60: 2.6 })[S.step] || 1.75;
    const h = Math.max(1.15, Math.min(base, 38 / Math.max(R.length, 1)));
    grid.style.setProperty('--cell-h', `${h.toFixed(2)}rem`);
  }

  /* ---- buttons for days that don't fit on screen ---- */
  function wireDayNav(wrap) {
    const nav = wrap.previousElementSibling;
    if (!nav || !nav.classList.contains('day-nav') || wrap.dataset.nav) return;
    wrap.dataset.nav = '1';
    const prev = nav.querySelector('.day-prev'), next = nav.querySelector('.day-next');
    const update = () => {
      const over = wrap.scrollWidth > wrap.clientWidth + 2;
      nav.hidden = !over;
      prev.disabled = wrap.scrollLeft <= 2;
      next.disabled = wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 2;
    };
    const page = (dir) => {
      const tl = wrap.querySelector('.corner');
      const by = wrap.clientWidth - (tl ? tl.offsetWidth : 0) - 8;
      wrap.scrollBy({ left: dir * Math.max(by, 60), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    prev.addEventListener('click', () => page(-1));
    next.addEventListener('click', () => page(1));
    wrap.addEventListener('scroll', update, { passive: true });
    if ('ResizeObserver' in window) new ResizeObserver(update).observe(wrap);
    update();
  }

  /* ---- your availability ---- */
  function renderMine() {
    if (!S.me) {
      meLine.innerHTML = '';
      mineBody.innerHTML = `
        <form class="name-form">
          <label class="field">
            <span>Type your name to add your times</span>
            <input name="name" maxlength="60" autocomplete="name" placeholder="Your name" required>
          </label>
          <button class="btn primary" type="submit">Continue</button>
          <p class="hint">Already answered? Type the same name to edit your times.</p>
        </form>`;
      const f = mineBody.querySelector('form');
      f.name.focus({ preventScroll: true });
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = f.name.value.trim().replace(/\s+/g, ' ');
        if (!name) return;
        S.me = { name, key: nameKey(name) };
        ls.set('findatime:me:' + id, S.me);
        S.mine = new Set();
        S.mineLoaded = false;
        loadMyResponse();
        renderMine();
        renderGroup();
      });
      return;
    }
    meLine.innerHTML = `
      <span>Marking as <strong>${esc(S.me.name)}</strong></span>
      <button type="button" class="link-btn" data-act="change-name">Not you?</button>`;
    mineBody.innerHTML = `
      <p class="hint">Drag up or down a day to mark when you're free, or tap single slots. Drag over marked times to clear them.</p>
      <div class="day-nav" hidden><button type="button" class="btn day-prev" aria-label="Earlier days">‹ Earlier</button><span class="day-nav-hint">More days this way. Swipe or tap.</span><button type="button" class="btn day-next" aria-label="Later days">Later ›</button></div>
      <div class="grid-wrap"><div class="grid mine-grid"></div></div>
      <div class="mine-foot">
        <span class="save-status" aria-live="polite"></span>
        <button type="button" class="link-btn danger" data-act="remove">Remove my response</button>
      </div>`;
    const grid = mineBody.querySelector('.mine-grid');
    const { R, C } = visible('mine');
    S.mineRows = new Set(R);
    if (!R.length) {
      grid.outerHTML = '<p class="grid-empty">None of this poll\'s times fall within the hours you\'re showing. <button type="button" class="link-btn" data-act="hours-all">Show all hours</button></p>';
      S.mineEls = [];
      return;
    }
    sizeGrid(grid, R, C);
    grid.innerHTML = gridHtml('mine', R, C);
    S.mineEls = collect(grid);
    paintMine();
    wireMineGrid(grid);
    wireDayNav(grid.closest('.grid-wrap'));
  }

  function paintMine(preview) {
    S.mineEls.forEach((row, r) => row.forEach((el, c) => {
      if (!el) return;
      const ms = S.L.ms[r][c];
      let on = S.mine.has(ms);
      if (preview && r >= preview.rMin && r <= preview.rMax && c >= preview.cMin && c <= preview.cMax) on = preview.add;
      el.classList.toggle('on', on);
      el.setAttribute('aria-pressed', on);
    }));
  }

  function wireMineGrid(grid) {
    let drag = null;
    const rect = () => ({
      rMin: Math.min(drag.r0, drag.r1), rMax: Math.max(drag.r0, drag.r1),
      cMin: Math.min(drag.c0, drag.c1), cMax: Math.max(drag.c0, drag.c1), add: drag.add,
    });
    // Mouse: press and drag marks times straight away.
    // Touch: wait to see which way the finger goes. Sideways scrolls the days,
    // up or down marks times, and a tap without moving toggles one slot.
    const wrap = grid.closest('.grid-wrap');
    let pending = null;
    let pan = null;
    const startDrag = (r, c) => {
      drag = { r0: r, c0: c, r1: r, c1: c, add: !S.mine.has(S.L.ms[r][c]) };
      paintMine(rect());
    };
    const cellAt = (x, y) => {
      const el = document.elementFromPoint(x, y);
      const cell = el && el.closest && el.closest('.cell[data-r]');
      return cell && grid.contains(cell) ? cell : null;
    };
    grid.addEventListener('pointerdown', (e) => {
      const cell = e.target.closest('.cell[data-r]');
      if (!cell || e.button > 0) return;
      e.preventDefault();
      grid.setPointerCapture(e.pointerId);
      const r = +cell.dataset.r, c = +cell.dataset.c;
      if (e.pointerType === 'mouse') startDrag(r, c);
      else pending = { x: e.clientX, y: e.clientY, r, c };
    });
    grid.addEventListener('pointermove', (e) => {
      if (pan) { wrap.scrollLeft = pan.left - (e.clientX - pan.x); return; }
      if (pending) {
        const dx = e.clientX - pending.x, dy = e.clientY - pending.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
        if (Math.abs(dx) > Math.abs(dy)) pan = { x: pending.x, left: wrap.scrollLeft };
        else startDrag(pending.r, pending.c);
        pending = null;
        if (pan) { wrap.scrollLeft = pan.left - dx; return; }
      }
      if (!drag) return;
      const cell = cellAt(e.clientX, e.clientY);
      if (!cell) return;
      // Each drag stays in the day it started on: only the time moves.
      const r = +cell.dataset.r;
      if (r === drag.r1) return;
      drag.r1 = r;
      paintMine(rect());
    });
    const finish = () => {
      if (pan) { pan = null; return; }
      if (pending) { startDrag(pending.r, pending.c); pending = null; } // a tap
      if (!drag) return;
      const R = rect();
      for (let r = R.rMin; r <= R.rMax; r++) for (let c = R.cMin; c <= R.cMax; c++) {
        if (!S.mineRows.has(r)) continue; // skip hours that are hidden
        const ms = S.L.ms[r][c];
        if (ms == null) continue;
        if (R.add) S.mine.add(ms); else S.mine.delete(ms);
      }
      drag = null;
      paintMine();
      mineChanged();
    };
    grid.addEventListener('pointerup', finish);
    grid.addEventListener('pointercancel', () => { drag = null; pending = null; pan = null; paintMine(); });
    grid.addEventListener('lostpointercapture', finish);
    grid.addEventListener('click', (e) => {
      const cell = e.target.closest('.cell[data-r]');
      if (!cell || e.detail !== 0) return; // keyboard activation only
      const ms = S.L.ms[+cell.dataset.r][+cell.dataset.c];
      if (S.mine.has(ms)) S.mine.delete(ms); else S.mine.add(ms);
      paintMine();
      mineChanged();
    });
    grid.addEventListener('keydown', (e) => gridKeys(e, S.mineEls));
  }

  function gridKeys(e, els) {
    const cell = e.target.closest('.cell[data-r]');
    if (!cell) return;
    const dirs = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const d = dirs[e.key];
    if (!d) return;
    e.preventDefault();
    const next = moveFocus(els, +cell.dataset.r, +cell.dataset.c, d[0], d[1]);
    if (next) { cell.tabIndex = -1; next.tabIndex = 0; next.focus(); }
  }

  let saveTimer = null;
  function mineChanged() {
    renderGroup();
    setStatus('Saving…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 600);
  }
  async function save() {
    if (!S.me) return;
    const me = S.me;
    try {
      await store.saveResponse(id, me.key, { name: me.name, tz: S.tz, slots: [...S.mine].sort((a, b) => a - b) });
      const existing = S.responses.find((r) => r.id === me.key);
      if (existing) existing.slots = [...S.mine];
      else S.responses.push({ id: me.key, name: me.name, tz: S.tz, slots: [...S.mine] });
      setStatus(S.mine.size ? 'Saved' : 'Saved with no times marked');
    } catch (err) {
      console.error(err);
      setStatus(`Not saved: ${err.message}. Your changes will retry on your next edit.`, true);
    }
  }
  function setStatus(text, isError) {
    const el = mineBody.querySelector('.save-status');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('error', !!isError);
  }

  function loadMyResponse() {
    if (!S.me || S.mineLoaded || !S.loaded) return;
    const r = S.responses.find((x) => x.id === S.me.key);
    if (r) {
      S.me.name = r.name;
      S.mine = new Set(r.slots.filter((ms) => S.L.pos.has(ms)));
    }
    S.mineLoaded = true;
  }

  /* ---- group availability ---- */
  function renderGroup() {
    const P = people();
    const N = P.length;
    const counts = new Map(S.slots.map((ms) => [ms, P.reduce((a, p) => a + (p.set.has(ms) ? 1 : 0), 0)]));
    const { R, C } = visible('group', counts);
    const sig = `${S.tz}|${R.join(',')}|${C.join(',')}`;
    if (groupGrid.dataset.sig !== sig) {
      groupGrid.dataset.sig = sig;
      hideTip();
      S.groupByMs = new Map();
      S.groupEls = [];
      const empty = $('.group-empty');
      if (!R.length) {
        groupGrid.innerHTML = '';
        groupGrid.style.gridTemplateColumns = '';
        empty.innerHTML = S.answeredOnly && N === 0
          ? 'Nobody has added their times yet.'
          : S.answeredOnly
            ? 'Nobody can make any of the hours you\'re showing. <button type="button" class="link-btn" data-act="answered-off">Show every hour</button>'
            : 'None of this poll\'s times fall within the hours you\'re showing. <button type="button" class="link-btn" data-act="hours-all">Show all hours</button>';
        empty.hidden = false;
      } else {
        empty.hidden = true;
        sizeGrid(groupGrid, R, C);
        groupGrid.innerHTML = gridHtml('group', R, C);
        S.groupEls = collect(groupGrid);
        S.groupEls.forEach((row, r) => row.forEach((el, c) => { if (el) S.groupByMs.set(S.L.ms[r][c], el); }));
      }
      if (!groupGrid.dataset.wired) { wireGroupGrid(); wireDayNav(groupGrid.closest('.grid-wrap')); groupGrid.dataset.wired = '1'; }
      groupGrid.closest('.grid-wrap').dispatchEvent(new Event('scroll'));
    }
    for (const [ms, el] of S.groupByMs) {
      const n = counts.get(ms) || 0;
      el.style.setProperty('--hp', N ? `${Math.round((n / N) * 100)}%` : '0%');
      el.classList.toggle('all', N > 0 && n === N);
      el.dataset.n = n;
      const base = el.getAttribute('aria-label').replace(/, \d+ of \d+ free$/, '');
      el.setAttribute('aria-label', `${base}, ${n} of ${N} free`);
    }
    $('.legend-hi').textContent = `${N} of ${N} free`;
    $('.legend-lo').textContent = '0';
    renderSide(P);
  }

  function wireGroupGrid() {
    const msOf = (cell) => S.L.ms[+cell.dataset.r][+cell.dataset.c];
    groupGrid.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const cell = e.target.closest('.cell[data-r]');
      if (!cell) { hideTip(); return; }
      showTip(msOf(cell), { x: e.clientX, y: e.clientY });
    });
    groupGrid.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hideTip(); });
    groupGrid.addEventListener('pointerdown', (e) => { S.lastPointer = e.pointerType; });
    groupGrid.addEventListener('click', (e) => {
      const cell = e.target.closest('.cell[data-r]');
      if (!cell) return;
      const ms = msOf(cell);
      // On touch screens, tapping the same time twice opens the share card.
      if (S.lastPointer !== 'mouse' && e.detail !== 0 && S.hover === ms && !tip.hidden) { openPick(ms); return; }
      showTip(ms, { el: cell });
    });
    groupGrid.addEventListener('dblclick', (e) => {
      const cell = e.target.closest('.cell[data-r]');
      if (cell) openPick(msOf(cell));
    });
    groupGrid.addEventListener('keydown', (e) => {
      const cell = e.target.closest('.cell[data-r]');
      if (cell && e.key === 'Enter') { e.preventDefault(); openPick(msOf(cell)); }
    });
    groupGrid.addEventListener('focusin', (e) => {
      const cell = e.target.closest('.cell[data-r]');
      if (cell && cell.matches(':focus-visible')) showTip(msOf(cell), { el: cell });
    });
    groupGrid.addEventListener('focusout', () => hideTip());
    groupGrid.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); else gridKeys(e, S.groupEls); });
    document.addEventListener('pointerdown', (e) => { if (!groupGrid.contains(e.target)) hideTip(); });
    window.addEventListener('scroll', () => { if (S.tipAt && S.tipAt.el) hideTip(); }, { passive: true });
  }

  function tipHtml() {
    const P = people();
    const N = P.length;
    const lbl = rangeLabel(S.hover, S.hover + S.step * 60000, S.tz);
    const yes = P.filter((p) => p.set.has(S.hover));
    const no = P.filter((p) => !p.set.has(S.hover));
    const list = (arr) => arr.map((p) => `<li>${esc(p.name)}</li>`).join('') || '<li class="none">Nobody</li>';
    return `
      <p class="tip-when"><span>${esc(lbl.day)}</span> <strong>${esc(lbl.time)}</strong></p>
      ${N ? `<p class="tip-count">${yes.length} of ${N} can make it</p>
      <div class="tip-cols">
        <div><h3>Free</h3><ul>${list(yes)}</ul></div>
        <div><h3>Not free</h3><ul>${list(no)}</ul></div>
      </div>` : '<p class="tip-count">Nobody has answered yet</p>'}
      <p class="tip-hint">${S.lastPointer && S.lastPointer !== 'mouse' ? 'Tap again' : 'Double-click'} to share this time in everyone's time zone</p>`;
  }
  function showTip(ms, at) {
    S.hover = ms;
    S.tipAt = at;
    tip.innerHTML = tipHtml();
    tip.hidden = false;
    let x, y;
    if (at.el) { const r = at.el.getBoundingClientRect(); x = r.right; y = r.top; }
    else { x = at.x; y = at.y; }
    const w = tip.offsetWidth, h = tip.offsetHeight, pad = 8, off = at.el ? 6 : 16;
    let left = x + off, top = y + (at.el ? 0 : off);
    if (left + w > innerWidth - pad) left = (at.el ? at.el.getBoundingClientRect().left : x) - w - off;
    if (top + h > innerHeight - pad) top = innerHeight - h - pad;
    tip.style.left = `${Math.max(pad, left)}px`;
    tip.style.top = `${Math.max(pad, top)}px`;
  }
  function hideTip() { tip.hidden = true; S.hover = null; S.tipAt = null; }
  function refreshTip() { if (!tip.hidden && S.hover != null) tip.innerHTML = tipHtml(); }

  function renderSide(P) {
    refreshTip();
    const N = P.length;
    const best = bestTimes(S.slots, P, S.step);
    const bestEl = $('.best');
    if (!N) {
      bestEl.innerHTML = '<li class="best-empty">Nobody has added their times yet. Copy the link and send it to your group, and the best times will show up here.</li>';
    } else {
      bestEl.innerHTML = best.map((b, i) => {
        const lbl = rangeLabel(b.start, b.end, S.tz);
        const missing = P.filter((p) => !b.avail.includes(p));
        const who = missing.length === 0 ? 'Everyone can make it'
          : missing.length <= 3 ? `Everyone except ${missing.map((p) => esc(p.name)).join(', ')}`
          : `${b.avail.map((p) => esc(p.name)).join(', ')}`;
        return `
          <li data-i="${i}" tabindex="0" role="button" title="Share this time in everyone's time zone">
            <div class="best-main">
              <span class="best-day">${esc(lbl.day)}</span>
              <span class="best-time">${esc(lbl.time)}</span>
              <span class="best-who">${who}</span>
            </div>
            <span class="best-n${b.avail.length === N ? ' full' : ''}" aria-label="${b.avail.length} of ${N} free">${b.avail.length}/${N}</span>
          </li>`;
      }).join('') || '<li class="best-empty">No overlapping times yet.</li>';
      bestEl.querySelectorAll('li[data-i]').forEach((li) => {
        const b = best[+li.dataset.i];
        const on = () => highlight(b.start, b.end, true);
        const off = () => highlight(b.start, b.end, false);
        li.addEventListener('pointerenter', on);
        li.addEventListener('pointerleave', off);
        li.addEventListener('focus', on);
        li.addEventListener('blur', off);
        li.addEventListener('click', () => openPick(b.start, b.end));
        li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPick(b.start, b.end); } });
      });
    }
    $('.people-h').textContent = `Responses (${N})`;
    $('.see-results').textContent = `See results (${N} ${N === 1 ? 'response' : 'responses'})`;
    $('.people').innerHTML = P.length
      ? P.map((p) => `<li><span class="person">${esc(p.name)}${p.me ? ' <span class="you">(you)</span>' : ''}</span><span class="person-tz">${esc(p.tz ? tzName(p.tz.split('/').pop()) : '')}</span></li>`).join('')
      : '<li class="none">No responses yet.</li>';
  }

  function highlight(start, end, on) {
    for (const [ms, el] of S.groupByMs) if (ms >= start && ms < end) el.classList.toggle('hl', on);
  }

  /* ---- time zone ---- */
  function applyTz() {
    S.L = buildLayout(S.slots, S.tz, S.step);
    const detected = detectTz();
    $('.tz-note').innerHTML = [
      S.tz !== poll.tz ? `The poll was set up in ${esc(zoneDisplay(poll.tz))}.` : '',
      S.tz !== detected ? `<button type="button" class="link-btn" data-act="tz-mine">Use my time zone (${esc(zoneDisplay(detected))})</button>` : '',
    ].filter(Boolean).join(' ');
    renderHours();
    relayout();
    delete groupGrid.dataset.sig;
    renderMine();
    renderGroup();
  }

  /* ---- which hours to show ---- */
  // Nobody has chosen yet: long polls start on 7:00 to midnight in your own time.
  function effectiveHours() {
    if (S.hours) return S.hours;
    const spanH = (S.L.rows.length * S.step) / 60;
    return spanH > 16 ? { from: 420, to: 1440, auto: true } : { from: 0, to: 1440 };
  }
  function renderHours() {
    S.hours = effectiveHours();
    const from = $('#hours-from'), to = $('#hours-to');
    let fo = '', to_ = '';
    for (let t = 0; t < 1440; t += 60) fo += `<option value="${t}"${t === S.hours.from ? ' selected' : ''}>${fmtTime(t)}</option>`;
    for (let t = 60; t <= 1440; t += 60) to_ += `<option value="${t}"${t === S.hours.to ? ' selected' : ''}>${t === 1440 ? 'Midnight' : fmtTime(t)}</option>`;
    from.innerHTML = fo;
    to.innerHTML = to_;
    const shown = S.L.rows.filter((_, r) => inHours(realTod(r))).length;
    const hidden = ((S.L.rows.length - shown) * S.step) / 60;
    const fmtH = (h) => `${Number.isInteger(h) ? h : h.toFixed(1)} hour${h === 1 ? '' : 's'}`;
    $('.hours-note').innerHTML = hidden > 0
      ? `${S.hours.auto ? 'This poll runs long, so hours outside your day are hidden' : `${fmtH(hidden)} of the poll hidden`}. <button type="button" class="link-btn" data-act="hours-all">Show all hours</button>`
      : 'in your time';
  }
  function relayout() {
    const h = S.hours;
    const filtered = h && !(h.from === 0 && h.to === 1440);
    S.L = buildLayout(S.slots, S.tz, S.step, filtered ? h.from : null);
  }
  function setHours(h) {
    S.hours = h;
    ls.set('findatime:hours:' + id, h);
    relayout();
    renderHours();
    delete groupGrid.dataset.sig;
    renderMine();
    renderGroup();
  }
  const readHours = () => ({ from: +$('#hours-from').value, to: +$('#hours-to').value });
  $('#hours-from').addEventListener('change', () => setHours(readHours()));
  $('#hours-to').addEventListener('change', () => setHours(readHours()));
  $('.answered-only').addEventListener('change', (e) => {
    S.answeredOnly = e.target.checked;
    ls.set('findatime:answered:' + id, S.answeredOnly);
    renderGroup();
  });
  function setTz(z) {
    S.tz = z;
    ls.set('findatime:tz', S.tz);
    picker.set(z);
    applyTz();
    if (S.me && S.mineLoaded && S.responses.some((r) => r.id === S.me.key)) save(); // keep their listed zone current
  }
  const picker = tzPicker($('.tzline .tz-host'), S.tz, setTz, 'tz-input');

  /* ---- actions ---- */
  app.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const a = act.dataset.act;
    if (a === 'copy') {
      const url = `${location.origin}${location.pathname}?poll=${id}`;
      try { await navigator.clipboard.writeText(url); act.textContent = 'Link copied'; }
      catch { window.prompt('Copy this link:', url); }
      setTimeout(() => { act.textContent = 'Copy link'; }, 2000);
    }
    if (a === 'edit') location.href = `?poll=${id}&edit=1`;
    if (a === 'claim') {
      act.disabled = true;
      act.textContent = 'Claiming…';
      try {
        const r = await store.claimPoll(id);
        if (r === 'taken') { act.textContent = 'Someone else claimed it'; return; }
        location.reload();
      } catch (err) {
        act.disabled = false;
        act.textContent = 'This is my poll';
        window.alert(`That didn't work: ${err.message}.`);
      }
    }
    if (a === 'tz-mine') setTz(detectTz());
    if (a === 'see-results') {
      switchTab('group');
      $('.tabs').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    if (a === 'hours-all') setHours({ from: 0, to: 1440 });
    if (a === 'answered-off') { $('.answered-only').checked = false; S.answeredOnly = false; ls.set('findatime:answered:' + id, false); renderGroup(); }
    if (a === 'change-name') {
      clearTimeout(saveTimer);
      S.me = null; S.mine = new Set(); S.mineLoaded = false;
      ls.del('findatime:me:' + id);
      renderMine(); renderGroup();
    }
    if (a === 'remove') {
      if (!S.removeArmed) {
        S.removeArmed = true;
        act.textContent = 'Click again to remove your times';
        setTimeout(() => { S.removeArmed = false; if (act.isConnected) act.textContent = 'Remove my response'; }, 4000);
        return;
      }
      S.removeArmed = false;
      clearTimeout(saveTimer);
      try {
        await store.deleteResponse(id, S.me.key);
        S.responses = S.responses.filter((r) => r.id !== S.me.key);
        S.me = null; S.mine = new Set(); S.mineLoaded = false;
        ls.del('findatime:me:' + id);
        renderMine(); renderGroup();
      } catch (err) {
        setStatus(`Not removed: ${err.message}`, true);
      }
    }
  });

  function switchTab(name) {
    board.dataset.tab = name;
    app.querySelectorAll('.tabs [data-tab]').forEach((x) => x.setAttribute('aria-selected', x.dataset.tab === name));
  }
  app.querySelectorAll('.tabs [data-tab]').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));

  /* ---- live refresh ---- */
  async function refresh() {
    try {
      const list = await store.listResponses(id);
      // Keep local edits that haven't been saved yet.
      S.responses = list;
      S.loaded = true;
      if (S.me && !S.mineLoaded) { loadMyResponse(); renderMine(); }
      renderGroup();
    } catch (err) {
      console.error(err);
      $('.best').innerHTML = `<li class="best-empty error">Couldn't load answers: ${esc(err.message)}</li>`;
    }
  }

  applyTz();
  await refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.addEventListener('storage', (e) => { if (store.mode === 'local' && e.key === 'findatime:resp:' + id) refresh(); });
}

/* ------------------------------------------------------------------ */

async function main() {
  document.title = SITE;
  document.querySelectorAll('[data-site-name]').forEach((el) => { el.textContent = SITE; });
  const sb = CFG.supabase || {};
  let store;
  if (sb.url && sb.key) {
    auth = makeAuth(sb);
    store = makeSupabaseStore(sb, auth);
  } else {
    store = makeLocalStore();
    document.getElementById('demo-banner').hidden = false;
  }
  const signInError = await auth.fromRedirect();
  renderAccount();
  const params = new URLSearchParams(location.search);
  const id = (params.get('poll') || '').trim();
  if (id && params.get('edit')) await showEdit(store, id);
  else if (id) await showPoll(store, id);
  else if (auth.enabled && !auth.user()) showSignIn(store, signInError, params.get('join') ? 'join' : 'signin');
  else showCreate(store);
}

main();
