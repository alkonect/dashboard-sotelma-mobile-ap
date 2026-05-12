/**
 * SOTELMA SEE — Core Authentication & Data Layer
 * Standardized for professional supervision.
 */

// ─── STORAGE KEYS ────────────────────────────────────────────────────────────
const DB_KEY         = 'sotelma_db_users';
const SESSION_KEY    = 'isLoggedSotelma';
const USER_KEY       = 'currentUser';
const LOG_KEY        = 'sotelma_audit_log';
const ALERT_KEY      = 'sotelma_alerts';
const SITES_KEY      = 'sotelma_sites';
const ROOMS_KEY      = 'sotelma_rooms';
const SENSORS_KEY    = 'sotelma_sensors';
const THRESHOLDS_KEY = 'sotelma_thresholds';

// ─── ROLES & PERMISSIONS ─────────────────────────────────────────────────────
const ROLES = { SUPER_ADMIN:'SUPER_ADMIN', ADMIN:'ADMIN', SUPERVISEUR:'SUPERVISEUR', TECHNICIEN:'TECHNICIEN', LECTEUR:'LECTEUR' };

const ROLE_META = {
    SUPER_ADMIN: { label:'Super Admin',    color:'#7C3AED', icon:'⚡' },
    ADMIN:       { label:'Administrateur', color:'#FF7A00', icon:'🔴' },
    SUPERVISEUR: { label:'Superviseur',    color:'#F59E0B', icon:'🟠' },
    TECHNICIEN:  { label:'Technicien',     color:'#38BDF8', icon:'🔵' },
    LECTEUR:     { label:'Lecteur',        color:'#94A3B8', icon:'⚪' },
};

const PERMISSIONS = {
    view_dashboard:       ['ADMIN','SUPERVISEUR','TECHNICIEN','LECTEUR'],
    view_sensors:         ['ADMIN','SUPERVISEUR','TECHNICIEN','LECTEUR'],
    view_sites:           ['ADMIN','SUPERVISEUR','TECHNICIEN','LECTEUR'],
    manage_sensors:       ['ADMIN','SUPERVISEUR'],
    manage_sites:         ['ADMIN','SUPERVISEUR'],
    acknowledge_alert:    ['ADMIN','SUPERVISEUR','TECHNICIEN'],
    log_intervention:     ['ADMIN','SUPERVISEUR','TECHNICIEN'],
    export_reports:       ['ADMIN','SUPERVISEUR'],
    view_users:           ['ADMIN','SUPERVISEUR'],
    manage_users:         ['ADMIN'], 
    view_audit_log:       ['ADMIN','SUPERVISEUR'],
    system_debug:         ['SUPER_ADMIN'],
};

// ─── INITIAL DATA ────────────────────────────────────────────────────────────
const DEFAULT_SITES = ['SouleymaneBougou','Bamako Centre','Kati','Koulikoro'];
const DEFAULT_ROOMS = [
    { id: 1, name: 'Salle Serveurs', site: 'SouleymaneBougou' },
    { id: 2, name: 'Salle Batteries', site: 'SouleymaneBougou' },
    { id: 3, name: 'Salle Technique', site: 'Bamako Centre' },
    { id: 4, name: 'Bureau Direction', site: 'Bamako Centre' }
];

// ─── CORE AUTH FUNCTIONS ─────────────────────────────────────────────────────
function isLoggedIn()     { return localStorage.getItem(SESSION_KEY) === 'true'; }
function getCurrentUser() { try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch(e){ return null; } }

function can(permission) {
    const u = getCurrentUser();
    if (!u) return false;
    if (u.role === ROLES.SUPER_ADMIN) return true;
    return (PERMISSIONS[permission] || []).includes(u.role);
}

function requireAuth() {
    if (!isLoggedIn()) { window.location.href = 'index.html'; return false; }
    return true;
}

function logout() {
    const u = getCurrentUser();
    if (u) auditLog('LOGOUT', `${u.name} s'est déconnecté.`);
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(USER_KEY);
    window.location.href = 'index.html';
}

// ─── DATA ACCESSORS ──────────────────────────────────────────────────────────
function getSites()      { return JSON.parse(localStorage.getItem(SITES_KEY) || JSON.stringify(DEFAULT_SITES)); }
function getRooms()      { return JSON.parse(localStorage.getItem(ROOMS_KEY) || JSON.stringify(DEFAULT_ROOMS)); }
function getAlerts()     { return JSON.parse(localStorage.getItem(ALERT_KEY) || '[]'); }
function saveAlerts(a)   { localStorage.setItem(ALERT_KEY, JSON.stringify(a)); }
function getThresholds() { return JSON.parse(localStorage.getItem(THRESHOLDS_KEY)) || { warn: 29, crit: 31.5 }; }

function getUsers(includeHidden = false) { 
    let users = JSON.parse(localStorage.getItem(DB_KEY)) || [];
    const cu = getCurrentUser();
    if (!includeHidden && (!cu || cu.role !== ROLES.SUPER_ADMIN)) {
        users = users.filter(u => u.role !== ROLES.SUPER_ADMIN);
    }
    return users;
}

function saveUsers(users) {
    const cu = getCurrentUser();
    if (cu && cu.role === ROLES.SUPER_ADMIN) {
        localStorage.setItem(DB_KEY, JSON.stringify(users));
        return;
    }
    const all = JSON.parse(localStorage.getItem(DB_KEY) || '[]');
    const supers = all.filter(u => u.role === ROLES.SUPER_ADMIN);
    const others = users.filter(u => u.role !== ROLES.SUPER_ADMIN);
    localStorage.setItem(DB_KEY, JSON.stringify([...supers, ...others]));
}

// ─── AUDIT LOGGING ───────────────────────────────────────────────────────────
function auditLog(action, detail) {
    const u = getCurrentUser();
    const logs = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
    logs.unshift({
        id: Date.now(),
        timestamp: new Date().toISOString(),
        action, detail,
        userName: u ? u.name : 'Système',
        userRole: u ? u.role : '—'
    });
    if (logs.length > 500) logs.splice(500);
    localStorage.setItem(LOG_KEY, JSON.stringify(logs));
}

// ─── ALERTS ENGINE ───────────────────────────────────────────────────────────
function pushAlert(room, temperature, site) {
    const alerts = getAlerts();
    if (alerts.find(a => a.room === room && a.status === 'ACTIVE')) return null;
    const a = {
        id: Date.now(), room, site, temperature: parseFloat(temperature).toFixed(1),
        status: 'ACTIVE', createdAt: new Date().toISOString(),
        notes: []
    };
    alerts.unshift(a);
    saveAlerts(alerts);
    auditLog('ALERT_TRIGGERED', `T° critique à ${room} : ${temperature}°C`);
    return a;
}

function acknowledgeAlert(id, note) {
    if (!can('acknowledge_alert')) return false;
    const alerts = getAlerts();
    const idx = alerts.findIndex(a => a.id === id);
    if (idx === -1) return false;
    
    const u = getCurrentUser();
    alerts[idx].status = 'ACKNOWLEDGED';
    alerts[idx].notes.push({ by: u.name, text: note, at: new Date().toISOString() });
    saveAlerts(alerts);
    auditLog('ALERT_ACK', `Alerte #${id} prise en charge par ${u.name}`);
    return true;
}

function resolveAlert(id, note) {
    if (!can('acknowledge_alert')) return false;
    const alerts = getAlerts();
    const idx = alerts.findIndex(a => a.id === id);
    if (idx === -1) return false;
    
    const u = getCurrentUser();
    alerts[idx].status = 'RESOLVED';
    alerts[idx].notes.push({ by: u.name, text: note, at: new Date().toISOString() });
    saveAlerts(alerts);
    auditLog('ALERT_RESOLVED', `Alerte #${id} résolue par ${u.name}`);
    return true;
}

function addAlertNote(id, note) {
    const alerts = getAlerts();
    const idx = alerts.findIndex(a => a.id === id);
    if (idx === -1) return false;
    const u = getCurrentUser();
    alerts[idx].notes.push({ by: u.name, text: note, at: new Date().toISOString() });
    saveAlerts(alerts);
    return true;
}

// ─── ADMINISTRATIVE POWERS ───────────────────────────────────────────────────
function deleteUser(id) {
    if (!can('manage_users')) return false;
    const users = getUsers(true);
    const filtered = users.filter(u => u.id !== id);
    if (users.length === filtered.length) return false;
    saveUsers(filtered);
    auditLog('USER_DELETE', `Utilisateur #${id} supprimé.`);
    return true;
}

function toggleUserBlock(id) {
    if (!can('manage_users')) return false;
    const users = getUsers(true);
    const idx = users.findIndex(u => u.id === id);
    if (idx === -1) return false;
    users[idx].blocked = !users[idx].blocked;
    saveUsers(users);
    auditLog('USER_BLOCK_TOGGLE', `Statut bloqué de #${id} : ${users[idx].blocked}`);
    return true;
}

function resetUserPassword(id, newPass = 'Sotelma2024') {
    if (!can('manage_users')) return false;
    const users = getUsers(true);
    const idx = users.findIndex(u => u.id === id);
    if (idx === -1) return false;
    users[idx].password = newPass;
    users[idx].forceReset = true;
    saveUsers(users);
    auditLog('USER_PW_RESET', `Mot de passe de #${id} réinitialisé.`);
    return true;
}

// ─── UI HELPERS ──────────────────────────────────────────────────────────────
function toast(msg, type='success') {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.style.cssText = 'position:fixed; bottom:24px; right:24px; display:flex; flex-direction:column; gap:8px; z-index:10000;';
        document.body.appendChild(container);
    }
    const t = document.createElement('div');
    const color = type === 'danger' ? 'var(--danger)' : (type === 'warning' ? 'var(--warning)' : 'var(--success)');
    t.style.cssText = `background:#fff; border-left:4px solid ${color}; padding:12px 20px; border-radius:8px; box-shadow:0 10px 30px rgba(0,0,0,0.1); font-size:13px; font-weight:600; color:var(--moov-deep); animation: slideIn 0.3s ease;`;
    t.innerText = msg;
    container.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, 3000);
}

function buildSidebar(activePage) {
    const u = getCurrentUser();
    if (!u) return;
    const menu = document.getElementById('sidebarMenu');
    const footer = document.getElementById('sbFooter');
    const sidebar = document.getElementById('sidebar');
    const logo = document.querySelector('.sb-logo');

    // Restoration: Sidebar Toggle Logic
    if (logo && sidebar) {
        logo.onclick = () => {
            sidebar.classList.toggle('collapsed');
            localStorage.setItem('sidebar_collapsed', sidebar.classList.contains('collapsed'));
        };
        // Persistence
        if (localStorage.getItem('sidebar_collapsed') === 'true') {
            sidebar.classList.add('collapsed');
        }
    }
    
    const links = [
        { href:'dashboard.html', icon:'layout-dashboard', label:'Dashboard', key:'dashboard' },
        { href:'alerts.html',    icon:'bell',             label:'Alertes',   key:'alerts' },
        { href:'sensors.html',   icon:'activity',         label:'Capteurs',  key:'sensors', perm:'view_sensors' },
        { href:'sites.html',     icon:'settings',         label:'Sites',     key:'sites',   perm:'view_sites' },
        { href:'users.html',     icon:'users',            label:'Utilisateurs', key:'users', perm:'view_users' },
        { href:'audit.html',     icon:'clipboard-list',   label:'Audit Log', key:'audit', perm:'view_audit_log' },
    ].filter(l => !l.perm || can(l.perm));

    if (menu) {
        menu.innerHTML = links.map(l => `
            <a href="${l.href}" class="${l.key === activePage ? 'active' : ''}">
                <i data-lucide="${l.icon}"></i>
                <span>${l.label}</span>
            </a>
        `).join('');
        lucide.createIcons();
    }

    if (footer) {
        const meta = ROLE_META[u.role] || ROLE_META.LECTEUR;
        footer.innerHTML = `
            <div class="sb-profile-box ${u.role === 'SUPER_ADMIN' ? 'super' : ''}">
                <div class="sb-profile-top">
                    <div class="avatar">${u.initials || '??'}</div>
                    <div class="sb-profile-details">
                        <div class="sb-profile-name">${u.name}</div>
                        <div class="sb-profile-role">${meta.icon} ${meta.label}</div>
                    </div>
                </div>
                <button onclick="logout()" class="sb-logout-btn">
                    <i data-lucide="log-out" style="width:14px; height:14px;"></i>
                    <span>Déconnexion</span>
                </button>
            </div>
        `;
        lucide.createIcons();
    }
}

function startClock() {
    const tick = () => {
        const now = new Date();
        const t = document.getElementById('time');
        const d = document.getElementById('date');
        if (t) t.innerText = now.toLocaleTimeString('fr-FR');
        if (d) d.innerText = now.toLocaleDateString('fr-FR', { weekday:'long', day:'numeric', month:'long' });
    };
    setInterval(tick, 1000); tick();
}

// ─── INITIALIZATION ──────────────────────────────────────────────────────────
(function init() {
    if (!localStorage.getItem(DB_KEY)) {
        const users = [
            { id: 1, name: 'Alassane KONE', email: 'root@sotelma.ml', password: 'root', role: 'SUPER_ADMIN', initials: 'AK', isFirstLogin: false },
            { id: 2, name: 'Admin Sotelma', email: 'admin', password: 'admin', role: 'ADMIN', initials: 'AS', isFirstLogin: false }
        ];
        localStorage.setItem(DB_KEY, JSON.stringify(users));
    }
    if (!localStorage.getItem(SITES_KEY)) localStorage.setItem(SITES_KEY, JSON.stringify(DEFAULT_SITES));
    if (!localStorage.getItem(ROOMS_KEY)) localStorage.setItem(ROOMS_KEY, JSON.stringify(DEFAULT_ROOMS));
})();
