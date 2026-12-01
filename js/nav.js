/* ─── NAVIGATION, SCROLL OBSERVERS & CROSS-SUBDOMAIN ACCOUNT SYNC ─── */

(function initSovereignNavAndAccountSync() {
  const DEFAULT_APP_BASE = 'https://app.sovdash.com';

  function resolveAppBase() {
    try {
      const host = window.location.hostname;
      const isLocal = host === 'localhost' || host === '127.0.0.1';
      if (isLocal) {
        const params = new URLSearchParams(window.location.search);
        const paramBase = params.get('authBase');
        if (paramBase && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(paramBase.trim())) {
          const clean = paramBase.trim().replace(/\/+$/, '');
          sessionStorage.setItem('sov_local_auth_base', clean);
          return clean;
        }
        const saved = sessionStorage.getItem('sov_local_auth_base');
        if (saved && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(saved)) {
          return saved;
        }
        if (window.__SOV_AUTH_BASE__ && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(window.__SOV_AUTH_BASE__)) {
          return window.__SOV_AUTH_BASE__.replace(/\/+$/, '');
        }
      }
    } catch (_) {}
    return DEFAULT_APP_BASE;
  }

  const APP_BASE = resolveAppBase();
  let currentSession = null;
  let dropdownOpen = false;
  let modalMode = 'login';

  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function getTierMeta(session) {
    if (!session || !session.authenticated) {
      return { short: 'EXPLORER', full: 'Explorer · Free', tone: 'slate', sim: false };
    }
    if (session.impersonatingTier) {
      const map = {
        explorer: 'SIM: EXPLORER',
        pro: 'SIM: PRO',
        team: 'SIM: TEAM',
        enterprise: 'SIM: ENT'
      };
      return {
        short: map[session.impersonatingTier] || `SIM: ${String(session.impersonatingTier).toUpperCase()}`,
        full: `Simulating ${session.entitlements?.label || session.impersonatingTier}`,
        tone: 'amber',
        sim: true
      };
    }
    if (session.isRealAdmin) {
      return { short: 'ADMIN', full: 'Enterprise · Admin', tone: 'purple', sim: false };
    }
    const c = session.canonicalTier || session.tier || 'explorer';
    if (c === 'enterprise') return { short: 'ENTERPRISE', full: 'Enterprise Custom', tone: 'purple', sim: false };
    if (c === 'team_api' || c === 'team') return { short: 'TEAM', full: 'Team & API', tone: 'emerald', sim: false };
    if (c === 'pro_analyst' || c === 'pro') return { short: 'PRO', full: 'Pro Analyst Solo', tone: 'cyan', sim: false };
    return { short: 'EXPLORER', full: 'Explorer · Free', tone: 'slate', sim: false };
  }

  function injectStyles() {
    if (document.getElementById('sov-account-sync-styles')) return;
    const style = document.createElement('style');
    style.id = 'sov-account-sync-styles';
    style.textContent = `
      @media (max-width: 1180px) {
        .nav-right .live-badge { display: none !important; }
      }
      @media (max-width: 768px) {
        #sov-nav-account-slot { display: none !important; }
      }
      .sov-acc-wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
      }
      .sov-signin-btn {
        padding: 8px 14px;
        border-radius: 10px;
        font-family: 'JetBrains Mono', monospace;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        cursor: pointer;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.04);
        color: #e2e8f0;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        transition: all 0.2s ease;
        white-space: nowrap;
      }
      .sov-signin-btn:hover {
        border-color: rgba(0, 245, 255, 0.48);
        color: #00f5ff;
        background: rgba(0, 245, 255, 0.08);
      }
      .sov-acc-pill {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 4px 10px 4px 5px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(10, 15, 28, 0.88);
        color: #e2e8f0;
        cursor: pointer;
        font-family: 'JetBrains Mono', monospace;
        transition: all 0.2s ease;
        white-space: nowrap;
      }
      .sov-acc-pill:hover {
        border-color: rgba(0, 245, 255, 0.48);
        box-shadow: 0 0 18px rgba(0, 245, 255, 0.14);
      }
      .sov-acc-pill.tone-amber {
        border-color: rgba(245, 158, 11, 0.65);
        background: rgba(245, 158, 11, 0.14);
        box-shadow: 0 0 18px rgba(245, 158, 11, 0.22);
      }
      .sov-acc-pill.tone-emerald { border-color: rgba(52, 211, 153, 0.42); }
      .sov-acc-pill.tone-cyan { border-color: rgba(0, 245, 255, 0.42); }
      .sov-acc-pill.tone-purple { border-color: rgba(167, 139, 250, 0.46); }
      .sov-acc-avatar {
        width: 24px;
        height: 24px;
        border-radius: 50%;
        display: grid;
        place-items: center;
        font-size: 11px;
        font-weight: 800;
        background: linear-gradient(135deg, rgba(0, 245, 255, 0.26), rgba(99, 102, 241, 0.34));
        border: 1px solid rgba(0, 245, 255, 0.4);
        color: #fff;
        flex-shrink: 0;
      }
      .sov-acc-pill.tone-amber .sov-acc-avatar {
        background: linear-gradient(135deg, rgba(245, 158, 11, 0.35), rgba(217, 119, 6, 0.45));
        border-color: rgba(251, 191, 36, 0.7);
        color: #fef3c7;
      }
      .sov-acc-badge {
        font-size: 9.5px;
        font-weight: 800;
        letter-spacing: 0.1em;
        text-transform: uppercase;
      }
      .sov-acc-badge.tone-cyan { color: #00f5ff; }
      .sov-acc-badge.tone-emerald { color: #34d399; }
      .sov-acc-badge.tone-purple { color: #c4b5fd; }
      .sov-acc-badge.tone-amber { color: #fbbf24; }
      .sov-acc-badge.tone-slate { color: #cbd5e1; }
      .sov-acc-caret {
        font-size: 9px;
        color: #64748b;
        margin-left: -2px;
      }

      /* Popover Dropdown */
      .sov-acc-menu {
        position: absolute;
        top: calc(100% + 10px);
        right: 0;
        width: 312px;
        background: rgba(8, 12, 24, 0.97);
        backdrop-filter: blur(22px);
        border: 1px solid rgba(0, 245, 255, 0.22);
        border-radius: 16px;
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.68), 0 0 0 1px rgba(255, 255, 255, 0.04);
        padding: 14px;
        z-index: 9999;
        font-family: 'JetBrains Mono', monospace;
        color: #e2e8f0;
        display: none;
        text-align: left;
      }
      .sov-acc-menu.open { display: block; animation: sovMenuIn 0.16s ease-out; }
      @keyframes sovMenuIn {
        from { opacity: 0; transform: translateY(-6px) scale(0.98); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      .sov-acc-head {
        padding-bottom: 11px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.07);
        margin-bottom: 11px;
      }
      .sov-acc-name {
        font-size: 12.5px;
        font-weight: 800;
        color: #fff;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .sov-acc-email {
        font-size: 10.5px;
        color: #94a3b8;
        margin-top: 3px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .sov-acc-tier-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 9px;
        font-weight: 800;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        padding: 3px 8px;
        border-radius: 999px;
        background: rgba(0, 245, 255, 0.12);
        border: 1px solid rgba(0, 245, 255, 0.34);
        color: #00f5ff;
        flex-shrink: 0;
      }
      .sov-acc-tier-chip.tone-emerald { background: rgba(16, 185, 129, 0.14); border-color: rgba(52, 211, 153, 0.36); color: #34d399; }
      .sov-acc-tier-chip.tone-purple { background: rgba(139, 92, 246, 0.16); border-color: rgba(167, 139, 250, 0.4); color: #c4b5fd; }
      .sov-acc-tier-chip.tone-amber { background: rgba(245, 158, 11, 0.18); border-color: rgba(251, 191, 36, 0.55); color: #fbbf24; }
      .sov-acc-tier-chip.tone-slate { background: rgba(148, 163, 184, 0.12); border-color: rgba(148, 163, 184, 0.3); color: #cbd5e1; }

      .sov-acc-quotas {
        background: rgba(255, 255, 255, 0.03);
        border: 1px solid rgba(255, 255, 255, 0.06);
        border-radius: 10px;
        padding: 9px 10px;
        margin-bottom: 10px;
      }
      .sov-acc-qrow {
        display: flex;
        justify-content: space-between;
        font-size: 10px;
        color: #94a3b8;
        margin-bottom: 5px;
      }
      .sov-acc-qrow strong { color: #f8fafc; }
      .sov-acc-bar {
        width: 100%;
        height: 4px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.08);
        overflow: hidden;
        margin-bottom: 8px;
      }
      .sov-acc-bar-fill {
        height: 100%;
        border-radius: 999px;
        background: linear-gradient(90deg, #00f5ff, #38bdf8);
      }
      .sov-acc-meta-row {
        display: flex;
        justify-content: space-between;
        font-size: 9.5px;
        color: #7c8da5;
      }
      .sov-acc-links {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-bottom: 10px;
      }
      .sov-acc-link {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 8px 10px;
        border-radius: 9px;
        font-size: 11px;
        font-weight: 600;
        color: #cbd5e1;
        text-decoration: none;
        background: transparent;
        border: 1px solid transparent;
        transition: all 0.15s ease;
      }
      .sov-acc-link:hover {
        background: rgba(0, 245, 255, 0.08);
        border-color: rgba(0, 245, 255, 0.22);
        color: #00f5ff;
      }
      .sov-acc-upgrade {
        display: block;
        padding: 9px 11px;
        border-radius: 10px;
        text-decoration: none;
        font-size: 10.5px;
        font-weight: 700;
        line-height: 1.45;
        margin-bottom: 10px;
        background: linear-gradient(135deg, rgba(0, 245, 255, 0.12), rgba(16, 185, 129, 0.1));
        border: 1px solid rgba(0, 245, 255, 0.3);
        color: #e0f2fe;
        transition: all 0.18s ease;
      }
      .sov-acc-upgrade:hover {
        border-color: rgba(0, 245, 255, 0.6);
        box-shadow: 0 0 16px rgba(0, 245, 255, 0.15);
      }
      .sov-acc-simbox {
        border-top: 1px solid rgba(255, 255, 255, 0.07);
        padding-top: 10px;
        margin-top: 6px;
        margin-bottom: 10px;
      }
      .sov-acc-simlabel {
        font-size: 9px;
        font-weight: 800;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: #fbbf24;
        margin-bottom: 7px;
      }
      .sov-acc-simgrid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 4px;
      }
      .sov-sim-btn {
        padding: 5px 4px;
        border-radius: 7px;
        font-family: 'JetBrains Mono', monospace;
        font-size: 9px;
        font-weight: 700;
        text-transform: uppercase;
        cursor: pointer;
        border: 1px solid rgba(255, 255, 255, 0.1);
        background: rgba(255, 255, 255, 0.03);
        color: #94a3b8;
        transition: all 0.15s ease;
      }
      .sov-sim-btn:hover { border-color: rgba(251, 191, 36, 0.5); color: #fde68a; }
      .sov-sim-btn.active {
        background: rgba(245, 158, 11, 0.22);
        border-color: rgba(251, 191, 36, 0.72);
        color: #fbbf24;
      }
      .sov-acc-signout {
        width: 100%;
        padding: 8px 10px;
        border-radius: 9px;
        font-family: 'JetBrains Mono', monospace;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        cursor: pointer;
        border: 1px solid rgba(239, 68, 68, 0.28);
        background: rgba(239, 68, 68, 0.08);
        color: #fca5a5;
        transition: all 0.15s ease;
      }
      .sov-acc-signout:hover {
        background: rgba(239, 68, 68, 0.18);
        border-color: rgba(239, 68, 68, 0.5);
        color: #fecaca;
      }

      /* Auth Modal */
      #sov-auth-modal {
        position: fixed;
        inset: 0;
        z-index: 10050;
        background: rgba(3, 6, 15, 0.82);
        backdrop-filter: blur(12px);
        display: none;
        align-items: center;
        justify-content: center;
        padding: 20px;
        font-family: 'JetBrains Mono', monospace;
      }
      #sov-auth-modal.open { display: flex; }
      .sov-auth-card {
        width: 100%;
        max-width: 430px;
        background: linear-gradient(180deg, rgba(12, 17, 32, 0.98), rgba(7, 10, 20, 0.99));
        border: 1px solid rgba(0, 245, 255, 0.28);
        border-radius: 18px;
        padding: 26px 24px 22px;
        box-shadow: 0 28px 80px rgba(0, 0, 0, 0.7), 0 0 40px rgba(0, 245, 255, 0.08);
        color: #e2e8f0;
        position: relative;
      }
      .sov-auth-close {
        position: absolute;
        top: 14px;
        right: 14px;
        width: 30px;
        height: 30px;
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.1);
        background: rgba(255, 255, 255, 0.04);
        color: #94a3b8;
        cursor: pointer;
        font-size: 14px;
      }
      .sov-auth-close:hover { color: #fff; border-color: rgba(0, 245, 255, 0.4); }
      .sov-auth-tabs {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px;
        padding: 4px;
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.07);
        border-radius: 10px;
        margin: 14px 0 18px;
      }
      .sov-auth-tab {
        padding: 8px 10px;
        border-radius: 7px;
        border: none;
        background: transparent;
        color: #94a3b8;
        font-family: 'JetBrains Mono', monospace;
        font-size: 10.5px;
        font-weight: 800;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        cursor: pointer;
      }
      .sov-auth-tab.active {
        background: rgba(0, 245, 255, 0.14);
        color: #00f5ff;
      }
      .sov-auth-field { margin-bottom: 13px; }
      .sov-auth-field label {
        display: block;
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: #94a3b8;
        margin-bottom: 6px;
      }
      .sov-auth-field input {
        width: 100%;
        box-sizing: border-box;
        padding: 11px 13px;
        border-radius: 10px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(3, 6, 14, 0.9);
        color: #fff;
        font-family: 'JetBrains Mono', monospace;
        font-size: 12.5px;
        outline: none;
      }
      .sov-auth-field input:focus {
        border-color: rgba(0, 245, 255, 0.52);
        box-shadow: 0 0 12px rgba(0, 245, 255, 0.12);
      }
      .sov-auth-submit {
        width: 100%;
        padding: 12px 16px;
        border-radius: 10px;
        border: 1px solid rgba(0, 245, 255, 0.55);
        background: rgba(0, 245, 255, 0.16);
        color: #00f5ff;
        font-family: 'JetBrains Mono', monospace;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        cursor: pointer;
        margin-top: 6px;
        transition: all 0.18s ease;
      }
      .sov-auth-submit:hover { background: rgba(0, 245, 255, 0.25); color: #fff; }
      .sov-auth-submit:disabled { opacity: 0.55; cursor: wait; }
      .sov-auth-msg {
        margin-top: 11px;
        padding: 9px 11px;
        border-radius: 9px;
        font-size: 11px;
        line-height: 1.5;
        display: none;
      }
      .sov-auth-msg.err { display: block; background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.35); color: #fca5a5; }
      .sov-auth-msg.ok { display: block; background: rgba(16, 185, 129, 0.12); border: 1px solid rgba(52, 211, 153, 0.38); color: #6ee7b7; }
      .sov-auth-foot {
        margin-top: 14px;
        padding-top: 12px;
        border-top: 1px solid rgba(255, 255, 255, 0.07);
        font-size: 10px;
        color: #64748b;
        line-height: 1.5;
      }

      /* Floating Bottom Admin Simulation Banner on sovdash.com */
      #sov-sim-floating-bar {
        position: fixed;
        bottom: 16px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 9998;
        display: none;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        justify-content: center;
        max-width: calc(100vw - 24px);
        padding: 8px 14px;
        border-radius: 18px;
        background: rgba(18, 14, 6, 0.94);
        backdrop-filter: blur(16px);
        border: 1px solid rgba(245, 158, 11, 0.58);
        box-shadow: 0 16px 42px rgba(0, 0, 0, 0.65), 0 0 22px rgba(245, 158, 11, 0.22);
        font-family: 'JetBrains Mono', monospace;
        color: #fef3c7;
        font-size: 10.5px;
      }
      #sov-sim-floating-bar.visible { display: flex; }

      /* Mobile Drawer Account Block */
      .sov-drawer-acc {
        width: 240px;
        padding: 12px 14px;
        border-radius: 12px;
        border: 1px solid rgba(0, 245, 255, 0.24);
        background: rgba(12, 18, 34, 0.92);
        text-align: center;
        font-family: 'JetBrains Mono', monospace;
      }
    `;
    document.head.appendChild(style);
  }

  function ensureAuthModal() {
    if (document.getElementById('sov-auth-modal')) return;
    const modal = document.createElement('div');
    modal.id = 'sov-auth-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Sovereign Account Sign In');
    modal.innerHTML = `
      <div class="sov-auth-card">
        <button type="button" class="sov-auth-close" id="sov-auth-close-btn" aria-label="Close">✕</button>
        <div style="font-size:10px; font-weight:800; letter-spacing:0.14em; color:#00f5ff; text-transform:uppercase;">⬡ Sovereign Unified Account</div>
        <div style="font-size:18px; font-weight:800; color:#fff; margin-top:4px;" id="sov-auth-title">Sign In Across SovDash</div>
        <div style="font-size:11px; color:#94a3b8; margin-top:4px; line-height:1.5;">
          One sign-in syncs your profile, active plan, licenses &amp; saved archive across <strong>sovdash.com</strong> and <strong>app.sovdash.com</strong>.
        </div>

        <div class="sov-auth-tabs">
          <button type="button" class="sov-auth-tab active" data-auth-tab="login">Sign In</button>
          <button type="button" class="sov-auth-tab" data-auth-tab="register">Create Account</button>
        </div>

        <form id="sov-auth-form">
          <div class="sov-auth-field" id="sov-auth-name-wrap" style="display:none;">
            <label for="sov-auth-name">Full Name</label>
            <input type="text" id="sov-auth-name" placeholder="Alex Rivera" autocomplete="name" />
          </div>
          <div class="sov-auth-field">
            <label for="sov-auth-email">Email Address</label>
            <input type="email" id="sov-auth-email" placeholder="analyst@organization.com" autocomplete="email" required />
          </div>
          <div class="sov-auth-field">
            <label for="sov-auth-password">Password</label>
            <input type="password" id="sov-auth-password" placeholder="••••••••" autocomplete="current-password" required minlength="6" />
          </div>
          <button type="submit" class="sov-auth-submit" id="sov-auth-submit-btn">Sign In &amp; Sync Account →</button>
          <div class="sov-auth-msg" id="sov-auth-msg"></div>
        </form>

        <div class="sov-auth-foot">
          Need to reset your password or verify an email? Visit <a href="${APP_BASE}/?openAuth=1" style="color:#00f5ff; text-decoration:underline;">app.sovdash.com</a>.
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const closeBtn = modal.querySelector('#sov-auth-close-btn');
    const form = modal.querySelector('#sov-auth-form');
    const tabs = modal.querySelectorAll('.sov-auth-tab');
    const nameWrap = modal.querySelector('#sov-auth-name-wrap');
    const titleEl = modal.querySelector('#sov-auth-title');
    const submitBtn = modal.querySelector('#sov-auth-submit-btn');
    const msgEl = modal.querySelector('#sov-auth-msg');
    const passInput = modal.querySelector('#sov-auth-password');

    function setTab(nextMode) {
      modalMode = nextMode === 'register' ? 'register' : 'login';
      tabs.forEach((t) => t.classList.toggle('active', t.dataset.authTab === modalMode));
      nameWrap.style.display = modalMode === 'register' ? 'block' : 'none';
      titleEl.textContent = modalMode === 'register' ? 'Create Free Explorer Account' : 'Sign In Across SovDash';
      submitBtn.textContent = modalMode === 'register' ? 'Create Account (10 Free AI Queries/mo) →' : 'Sign In & Sync Account →';
      passInput.setAttribute('autocomplete', modalMode === 'register' ? 'new-password' : 'current-password');
      msgEl.className = 'sov-auth-msg';
      msgEl.textContent = '';
    }

    tabs.forEach((t) => t.addEventListener('click', () => setTab(t.dataset.authTab)));
    closeBtn.addEventListener('click', closeAuthModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeAuthModal(); });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = modal.querySelector('#sov-auth-email').value.trim();
      const password = passInput.value;
      const fullName = modal.querySelector('#sov-auth-name').value.trim();

      if (modalMode === 'register' && !fullName) {
        msgEl.className = 'sov-auth-msg err';
        msgEl.textContent = 'Please enter your full name to create an account.';
        return;
      }

      submitBtn.disabled = true;
      msgEl.className = 'sov-auth-msg';
      msgEl.textContent = '';

      try {
        const endpoint = modalMode === 'register' ? `${APP_BASE}/api/auth/register` : `${APP_BASE}/api/auth/login`;
        const payload = modalMode === 'register'
          ? { email, password, fullName, role: 'analyst' }
          : { email, password };

        const res = await fetch(endpoint, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          msgEl.className = 'sov-auth-msg err';
          msgEl.textContent = data.error || 'Authentication failed. Check your credentials and try again.';
          return;
        }

        if (modalMode === 'register') {
          msgEl.className = 'sov-auth-msg ok';
          msgEl.textContent = data.message || 'Verification email sent! Check your inbox to activate your account, then sign in.';
          return;
        }

        // Signed in cleanly — refresh full session from app.sovdash.com
        await refreshSession();
        closeAuthModal();
      } catch (err) {
        msgEl.className = 'sov-auth-msg err';
        msgEl.textContent = 'Could not connect to Sovereign Auth service. Please try again.';
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  function openAuthModal(defaultTab) {
    ensureAuthModal();
    const modal = document.getElementById('sov-auth-modal');
    if (!modal) return;
    if (defaultTab === 'register' || defaultTab === 'login') {
      const btn = modal.querySelector(`.sov-auth-tab[data-auth-tab="${defaultTab}"]`);
      if (btn) btn.click();
    }
    modal.classList.add('open');
    setTimeout(() => {
      const emailEl = document.getElementById('sov-auth-email');
      if (emailEl) emailEl.focus();
    }, 60);
  }

  function closeAuthModal() {
    const modal = document.getElementById('sov-auth-modal');
    if (modal) modal.classList.remove('open');
  }

  function ensureFloatingSimBar() {
    if (document.getElementById('sov-sim-floating-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'sov-sim-floating-bar';
    document.body.appendChild(bar);
  }

  function renderFloatingSimBar(session) {
    ensureFloatingSimBar();
    const bar = document.getElementById('sov-sim-floating-bar');
    if (!bar) return;

    if (!session || !session.authenticated || !session.isRealAdmin || !session.impersonatingTier) {
      bar.classList.remove('visible');
      bar.innerHTML = '';
      return;
    }

    const activeTier = session.impersonatingTier;
    const tiers = [
      { id: 'explorer', label: 'Explorer' },
      { id: 'pro', label: 'Pro' },
      { id: 'team', label: 'Team' },
      { id: 'enterprise', label: 'Ent' }
    ];

    bar.innerHTML = `
      <span style="color:#fbbf24; font-weight:800; letter-spacing:0.08em;">⚡ VIEWING AS: ${esc(activeTier.toUpperCase())}</span>
      <span style="display:inline-flex; gap:4px;">
        ${tiers.map((t) => `<button type="button" class="sov-sim-btn ${activeTier === t.id ? 'active' : ''}" data-sim-tier="${t.id}">${t.label}</button>`).join('')}
      </span>
      <button type="button" class="sov-sim-btn" data-sim-tier="" style="border-color:rgba(245,158,11,0.5); color:#fde68a;">Exit to Admin</button>
    `;
    bar.classList.add('visible');

    bar.querySelectorAll('[data-sim-tier]').forEach((btn) => {
      btn.addEventListener('click', () => setSimulatedTier(btn.dataset.simTier || null));
    });
  }

  function renderNavSlot(session) {
    const navRight = document.querySelector('.nav-right');
    if (navRight) {
      let slot = document.getElementById('sov-nav-account-slot');
      if (!slot) {
        slot = document.createElement('div');
        slot.id = 'sov-nav-account-slot';
        slot.className = 'sov-acc-wrap';
        const enterDash = navRight.querySelector('.btn-cta-small');
        if (enterDash) navRight.insertBefore(slot, enterDash);
        else navRight.appendChild(slot);
      }

      if (!session || !session.authenticated || !session.user) {
        slot.innerHTML = `
          <button type="button" class="sov-signin-btn" id="sov-open-signin-btn">
            <span>◈</span> Sign In
          </button>
        `;
        slot.querySelector('#sov-open-signin-btn')?.addEventListener('click', () => openAuthModal('login'));
      } else {
        const meta = getTierMeta(session);
        const initial = (session.user.fullName || session.user.email || 'U').trim().charAt(0).toUpperCase();
        const q = session.quotas || {};
        const aiLimit = q.aiLimit;
        const aiUsed = q.aiQueries || 0;
        const aiPct = aiLimit ? Math.min(100, Math.round((aiUsed / aiLimit) * 100)) : 8;
        const savedCount = q.bookmarksCount || 0;
        const canonical = session.canonicalTier || session.tier || 'explorer';
        const activeKey = session.billing?.activeLicense?.licenseKey || session.user.licenseKey || '';

        let upgradeHtml = '';
        if (canonical === 'explorer') {
          upgradeHtml = `
            <a href="pricing.html#pro" class="sov-acc-upgrade">
              ⚡ Unlock 250 AI queries/mo, 90d S1–S5 feeds &amp; CSV exports → <span style="color:#00f5ff;">Pro Solo ($29/mo)</span>
            </a>
          `;
        } else if (canonical === 'pro_analyst' || canonical === 'pro') {
          upgradeHtml = `
            <a href="pricing.html#team" class="sov-acc-upgrade" style="border-color:rgba(52,211,153,0.36); background:linear-gradient(135deg, rgba(16,185,129,0.14), rgba(0,245,255,0.08));">
              ◈ Need 5 seats, Team Doc RAG &amp; MCP API? → <span style="color:#34d399;">Team &amp; API</span>
            </a>
          `;
        }

        let adminSimHtml = '';
        if (session.isRealAdmin) {
          const curSim = session.impersonatingTier || '';
          adminSimHtml = `
            <div class="sov-acc-simbox">
              <div class="sov-acc-simlabel">⚡ Admin View-As Sandbox</div>
              <div class="sov-acc-simgrid">
                <button type="button" class="sov-sim-btn ${curSim === 'explorer' ? 'active' : ''}" data-sim-tier="explorer">Expl</button>
                <button type="button" class="sov-sim-btn ${curSim === 'pro' ? 'active' : ''}" data-sim-tier="pro">Pro</button>
                <button type="button" class="sov-sim-btn ${curSim === 'team' ? 'active' : ''}" data-sim-tier="team">Team</button>
                <button type="button" class="sov-sim-btn ${!curSim ? 'active' : ''}" data-sim-tier="">Admin</button>
              </div>
            </div>
          `;
        }

        slot.innerHTML = `
          <button type="button" class="sov-acc-pill tone-${meta.tone}" id="sov-acc-pill-btn" aria-expanded="${dropdownOpen ? 'true' : 'false'}">
            <span class="sov-acc-avatar">${esc(initial)}</span>
            <span class="sov-acc-badge tone-${meta.tone}">${esc(meta.short)}</span>
            <span class="sov-acc-caret">▾</span>
          </button>
          <div class="sov-acc-menu ${dropdownOpen ? 'open' : ''}" id="sov-acc-popover">
            <div class="sov-acc-head">
              <div class="sov-acc-name">
                <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(session.user.fullName || 'Operator')}</span>
                <span class="sov-acc-tier-chip tone-${meta.tone}">${esc(meta.short)}</span>
              </div>
              <div class="sov-acc-email">${esc(session.user.email)}</div>
            </div>

            <div class="sov-acc-quotas">
              <div class="sov-acc-qrow">
                <span>Ask SovDash AI</span>
                <strong>${aiLimit == null ? `${aiUsed} / Unlimited` : `${aiUsed} / ${aiLimit}`}</strong>
              </div>
              <div class="sov-acc-bar"><div class="sov-acc-bar-fill" style="width:${aiPct}%;${aiPct >= 80 ? 'background:linear-gradient(90deg,#f59e0b,#ef4444);' : ''}"></div></div>
              <div class="sov-acc-meta-row">
                <span>Saved Archive: <strong style="color:#e2e8f0;">${savedCount}${q.bookmarksLimit ? `/${q.bookmarksLimit}` : ''}</strong></span>
                <span>Watchlists: <strong style="color:#e2e8f0;">${q.watchlistsCount || 0}${q.watchlistsLimit != null ? `/${q.watchlistsLimit}` : ''}</strong></span>
              </div>
              ${activeKey ? `<div style="margin-top:6px; font-size:9.5px; color:#34d399;">Key: <code>${esc(activeKey.slice(0, 18))}…</code></div>` : ''}
            </div>

            ${upgradeHtml}

            <div class="sov-acc-links">
              <a class="sov-acc-link" href="${APP_BASE}/?openAccount=overview"><span>Account &amp; Plan Overview</span><span>↗</span></a>
              <a class="sov-acc-link" href="${APP_BASE}/?openAccount=bookmarks"><span>Saved Archive (${savedCount})</span><span>↗</span></a>
              <a class="sov-acc-link" href="${APP_BASE}/?openAccount=billing"><span>Billing &amp; Redeemed Licenses</span><span>↗</span></a>
              <a class="sov-acc-link" href="${APP_BASE}/team"><span>Team &amp; MCP Hub</span><span>↗</span></a>
            </div>

            ${adminSimHtml}

            <button type="button" class="sov-acc-signout" id="sov-acc-logout-btn">Sign Out Everywhere</button>
          </div>
        `;

        const pillBtn = slot.querySelector('#sov-acc-pill-btn');
        const popover = slot.querySelector('#sov-acc-popover');
        pillBtn?.addEventListener('click', (e) => {
          e.stopPropagation();
          dropdownOpen = !dropdownOpen;
          popover?.classList.toggle('open', dropdownOpen);
          pillBtn.setAttribute('aria-expanded', dropdownOpen ? 'true' : 'false');
        });
        slot.querySelector('#sov-acc-logout-btn')?.addEventListener('click', () => logout());
        slot.querySelectorAll('[data-sim-tier]').forEach((btn) => {
          btn.addEventListener('click', () => setSimulatedTier(btn.dataset.simTier || null));
        });
      }
    }

    // Mobile drawer account slot
    const drawer = document.querySelector('.nav-drawer');
    if (drawer) {
      let dSlot = document.getElementById('sov-drawer-account-slot');
      if (!dSlot) {
        dSlot = document.createElement('div');
        dSlot.id = 'sov-drawer-account-slot';
        dSlot.className = 'sov-drawer-acc';
        drawer.appendChild(dSlot);
      }

      if (!session || !session.authenticated || !session.user) {
        dSlot.innerHTML = `
          <div style="font-size:10px; color:#94a3b8; margin-bottom:9px;">SYNC ACCOUNT ACROSS SOVDASH</div>
          <button type="button" class="sov-signin-btn" id="sov-drawer-signin-btn" style="width:100%; justify-content:center;">◈ Sign In / Register</button>
        `;
        dSlot.querySelector('#sov-drawer-signin-btn')?.addEventListener('click', () => {
          const ham = document.querySelector('.nav-hamburger');
          if (ham) ham.setAttribute('aria-expanded', 'false');
          drawer.classList.remove('open');
          drawer.setAttribute('aria-hidden', 'true');
          openAuthModal('login');
        });
      } else {
        const meta = getTierMeta(session);
        dSlot.innerHTML = `
          <div style="font-size:11px; font-weight:800; color:#fff;">${esc(session.user.fullName || session.user.email)}</div>
          <div style="font-size:9.5px; color:#00f5ff; margin:4px 0 10px;">${esc(meta.full)}</div>
          <div style="display:flex; gap:6px; justify-content:center; margin-bottom:8px;">
            <a href="${APP_BASE}/?openAccount=overview" style="flex:1; padding:7px 6px; border-radius:8px; border:1px solid rgba(0,245,255,0.3); color:#00f5ff; text-decoration:none; font-size:9.5px; font-weight:700;">Account</a>
            <a href="${APP_BASE}/?openAccount=bookmarks" style="flex:1; padding:7px 6px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); color:#e2e8f0; text-decoration:none; font-size:9.5px; font-weight:700;">Archive (${session.quotas?.bookmarksCount || 0})</a>
          </div>
          <button type="button" class="sov-acc-signout" id="sov-drawer-logout-btn">Sign Out</button>
        `;
        dSlot.querySelector('#sov-drawer-logout-btn')?.addEventListener('click', () => logout());
      }
    }

    renderFloatingSimBar(session);
  }

  function broadcastSession(session) {
    currentSession = session;
    window.__sovSession = session;
    renderNavSlot(session);
    window.dispatchEvent(new CustomEvent('sov_account_synced', { detail: session }));
  }

  async function refreshSession() {
    try {
      const res = await fetch(`${APP_BASE}/api/auth/session`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store'
      });
      if (!res.ok) throw new Error('Session endpoint unavailable');
      const data = await res.json();
      broadcastSession(data);
      return data;
    } catch (_) {
      const guest = { authenticated: false, user: null, tier: 'explorer', canonicalTier: 'explorer', isRealAdmin: false, impersonatingTier: null };
      broadcastSession(guest);
      return guest;
    }
  }

  async function logout() {
    dropdownOpen = false;
    try {
      await fetch(`${APP_BASE}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include'
      });
    } catch (_) {}
    await refreshSession();
  }

  async function setSimulatedTier(tier) {
    try {
      const res = await fetch(`${APP_BASE}/api/admin/impersonate`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier: tier || null })
      });
      if (res.ok) {
        await refreshSession();
      }
    } catch (_) {}
  }

  window.SovAccount = {
    getAppBase: () => APP_BASE,
    getSession: () => currentSession,
    refreshSession,
    openAuthModal,
    closeAuthModal,
    logout,
    setSimulatedTier
  };

  document.addEventListener('click', (e) => {
    if (!dropdownOpen) return;
    const slot = document.getElementById('sov-nav-account-slot');
    if (slot && !slot.contains(e.target)) {
      dropdownOpen = false;
      const popover = document.getElementById('sov-acc-popover');
      const pill = document.getElementById('sov-acc-pill-btn');
      if (popover) popover.classList.remove('open');
      if (pill) pill.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAuthModal();
      if (dropdownOpen) {
        dropdownOpen = false;
        const popover = document.getElementById('sov-acc-popover');
        if (popover) popover.classList.remove('open');
      }
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    // 1. Mobile Hamburger and Nav Drawer Toggles
    const hamburger = document.querySelector('.nav-hamburger');
    const drawer = document.querySelector('.nav-drawer');
    const drawerTabs = document.querySelectorAll('.nav-drawer-tab');

    if (hamburger && drawer) {
      hamburger.addEventListener('click', () => {
        const isExpanded = hamburger.getAttribute('aria-expanded') === 'true';
        hamburger.setAttribute('aria-expanded', !isExpanded);
        drawer.classList.toggle('open');
        drawer.setAttribute('aria-hidden', isExpanded);
      });

      drawerTabs.forEach((tab) => {
        tab.addEventListener('click', () => {
          hamburger.setAttribute('aria-expanded', 'false');
          drawer.classList.remove('open');
          drawer.setAttribute('aria-hidden', 'true');
        });
      });
    }

    // 2. Smooth active nav state on scroll (Scroll-Spy)
    const sections = document.querySelectorAll('section[id], div[id]');
    const navTabs = document.querySelectorAll('.nav-tab');

    if (sections.length && (navTabs.length || drawerTabs.length)) {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            navTabs.forEach((t) => t.classList.remove('active'));
            drawerTabs.forEach((t) => t.classList.remove('active'));

            const matchNav = document.querySelector(`.nav-tab[href="#${e.target.id}"]`);
            if (matchNav) matchNav.classList.add('active');

            const matchDrawer = document.querySelector(`.nav-drawer-tab[href="#${e.target.id}"]`);
            if (matchDrawer) matchDrawer.classList.add('active');
          }
        });
      }, { threshold: 0.3 });

      sections.forEach((s) => observer.observe(s));
    }

    // 3. Animate stats on scroll
    const statNums = document.querySelectorAll('.stat-num');
    if (statNums.length) {
      const statsObs = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.style.animation = 'fadeUp 0.5s ease both';
            statsObs.unobserve(e.target);
          }
        });
      });
      statNums.forEach((n) => statsObs.observe(n));
    }

    // 4. Cross-subdomain Account Sync initialization
    injectStyles();
    renderNavSlot(null);
    refreshSession();
  });
})();
