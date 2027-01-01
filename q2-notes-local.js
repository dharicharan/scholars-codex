(function () {
    const SUPABASE_URL = 'https://mexqamzvcnkeejylyndc.supabase.co';
    const SUPABASE_ANON_KEY = 'sb_publishable_jm0wZ2Xa8_nkhBiYqSjLSw_drIFCLK2';
    const hasSupabase = SUPABASE_URL.startsWith('http') && !SUPABASE_ANON_KEY.startsWith('YOUR_');

    function getSession() {
        try { return JSON.parse(localStorage.getItem('pyqs_sb_session') || 'null'); } catch { return null; }
    }
    function getSyncKey() {
        const s = getSession();
        return (s && s.user && s.user.id) || localStorage.getItem('pyqs_sync_key') || 'default';
    }

    const subject = document.body.dataset.subject || 'pyqs';
    const totalEl = document.getElementById('completed-stat');
    const totalCount = document.querySelectorAll('.q-card').length;

    function sbHeaders(extra) {
        const s = getSession();
        const token = (s && s.access_token) || SUPABASE_ANON_KEY;
        return Object.assign({
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
        }, extra || {});
    }

    async function syncFromCloud() {
        if (!hasSupabase) return;
        try {
            const url = `${SUPABASE_URL}/rest/v1/notes?sync_key=eq.${encodeURIComponent(getSyncKey())}&subject=eq.${encodeURIComponent(subject)}&select=qid,notes`;
            const res = await fetch(url, { headers: sbHeaders() });
            if (!res.ok) return;
            const rows = await res.json();
            rows.forEach((r) => {
                localStorage.setItem(storageKey(r.qid), JSON.stringify(r.notes || []));
                renderNotes(r.qid);
            });
            updateSolvedCounter();
        } catch (e) {
            console.warn('Cloud sync load failed:', e);
        }
    }

    async function syncToCloud(qid, notes) {
        if (!hasSupabase) return;
        try {
            await fetch(`${SUPABASE_URL}/rest/v1/notes?on_conflict=sync_key,subject,qid`, {
                method: 'POST',
                headers: sbHeaders({ Prefer: 'resolution=merge-duplicates' }),
                body: JSON.stringify({ sync_key: getSyncKey(), subject, qid: String(qid), notes }),
            });
        } catch (e) {
            console.warn('Cloud sync save failed:', e);
        }
    }

    function storageKey(qid) {
        return `pyqs_notes_${subject}_${qid}`;
    }

    function getNotes(qid) {
        try {
            return JSON.parse(localStorage.getItem(storageKey(qid)) || '[]');
        } catch {
            return [];
        }
    }

    function saveNotes(qid, notes) {
        localStorage.setItem(storageKey(qid), JSON.stringify(notes));
        updateCardStatus(qid, notes.length > 0);
        updateSolvedCounter();
        syncToCloud(qid, notes);
    }

    function updateCardStatus(qid, solved) {
        const card = document.getElementById(`qcard-${qid}`);
        const badge = document.getElementById(`status-badge-${qid}`);
        const panel = document.getElementById(`notes-panel-${qid}`);
        if (card) card.dataset.status = solved ? 'solved' : 'pending';
        if (badge) {
            badge.className = `q-status-badge ${solved ? 'solved' : 'pending'}`;
            badge.textContent = solved ? 'Solved' : 'Pending';
        }
        if (panel && solved) panel.open = true;
    }

    function updateSolvedCounter() {
        const solved = document.querySelectorAll('.q-card[data-status="solved"]').length;
        if (totalEl) totalEl.textContent = `${solved} / ${totalCount}`;
    }

    function renderMath(el) {
        if (window.renderMathInElement) {
            window.renderMathInElement(el, {
                delimiters: [
                    { left: '$$', right: '$$', display: true },
                    { left: '$', right: '$', display: false },
                    { left: '\\(', right: '\\)', display: false },
                    { left: '\\[', right: '\\]', display: true },
                ],
                throwOnError: false,
            });
        }
    }

    function renderNotes(qid) {
        const gallery = document.getElementById(`notes-gallery-${qid}`);
        if (!gallery) return;
        const notes = getNotes(qid);
        updateCardStatus(qid, notes.length > 0);
        if (!notes.length) {
            gallery.innerHTML = '';
            return;
        }
        gallery.innerHTML = '';
        notes.forEach((n) => {
            const item = document.createElement('div');
            item.className = 'note-item';
            if (n.type === 'image') {
                const img = document.createElement('img');
                img.src = n.data;
                img.className = 'note-img';
                item.appendChild(img);
            } else {
                const txt = document.createElement('div');
                txt.className = 'note-md';
                const raw = n.text || '';
                if (window.marked) {
                    const mathBlocks = [];
                    const safeMd = raw.replace(/(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^$\n]+?\$|\\\([\s\S]+?\\\))/g, (m) => {
                        mathBlocks.push(m);
                        return `@@MATH_${mathBlocks.length - 1}@@`;
                    });
                    let parsed = window.marked.parse(safeMd);
                    parsed = parsed.replace(/@@MATH_(\d+)@@/g, (_, idx) => mathBlocks[Number(idx)]);
                    txt.innerHTML = parsed;
                } else {
                    txt.textContent = raw;
                }
                renderMath(txt);
                item.appendChild(txt);
            }
            const del = document.createElement('button');
            del.type = 'button';
            del.textContent = '×';
            del.title = 'Delete note';
            del.className = 'note-del';
            del.onclick = () => {
                saveNotes(qid, getNotes(qid).filter((x) => x.id !== n.id));
                renderNotes(qid);
            };
            item.appendChild(del);
            gallery.appendChild(item);
        });
    }

    function addImageBlob(qid, blob) {
        const reader = new FileReader();
        reader.onload = (ev) => {
            const notes = getNotes(qid);
            notes.push({ id: String(Date.now() + Math.random()), type: 'image', data: ev.target.result });
            saveNotes(qid, notes);
            renderNotes(qid);
        };
        reader.readAsDataURL(blob);
    }

    window.pasteFromClipboard = async function (qid) {
        if (!navigator.clipboard || !navigator.clipboard.read) {
            alert('Hover over the card and press Ctrl+V to paste an image.');
            return;
        }
        try {
            const items = await navigator.clipboard.read();
            for (const item of items) {
                const imgType = item.types.find((t) => t.startsWith('image/'));
                if (imgType) {
                    addImageBlob(qid, await item.getType(imgType));
                    return;
                }
            }
            alert('No image found in clipboard.');
        } catch {
            alert('Clipboard read blocked by browser. Hover over the card and press Ctrl+V instead.');
        }
    };

    window.handleNoteUpload = function (event, qid) {
        const file = event.target.files && event.target.files[0];
        if (file) addImageBlob(qid, file);
        event.target.value = '';
    };

    window.handleDragOver = function (event, qid) {
        event.preventDefault();
        const box = document.getElementById(`notes-box-${qid}`);
        if (box) box.style.borderColor = '#38bdf8';
    };

    window.handleDragLeave = function (event, qid) {
        const box = document.getElementById(`notes-box-${qid}`);
        if (box) box.style.borderColor = 'rgba(148, 163, 184, 0.2)';
    };

    window.handleDrop = function (event, qid) {
        event.preventDefault();
        window.handleDragLeave(event, qid);
        const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
        if (file && file.type.startsWith('image/')) addImageBlob(qid, file);
    };

    window.saveTextNote = function (qid) {
        const input = document.getElementById(`note-text-${qid}`);
        if (!input) return;
        const text = input.value.trim();
        if (!text) return;
        const notes = getNotes(qid);
        notes.push({ id: String(Date.now() + Math.random()), type: 'text', text });
        saveNotes(qid, notes);
        input.value = '';
        renderNotes(qid);
    };

    window.copyQuestionWithOcr = async function (btn, qid) {
        const card = document.getElementById(`qcard-${qid}`);
        if (!card) return;
        const payload = card.querySelector('.q-copy-payload');
        const text = payload ? payload.textContent.trim() : card.textContent.trim();

        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                throw new Error('fallback');
            }
        } catch {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
        }

        if (btn) {
            const orig = btn.textContent;
            btn.textContent = 'Copied!';
            btn.classList.add('copied');
            setTimeout(() => {
                btn.textContent = orig;
                btn.classList.remove('copied');
            }, 1400);
        }
    };

    window.filterStatus = function (status, btn) {
        window.activeStatus = status;
        document.querySelectorAll('.status-pill').forEach((p) => p.classList.remove('active'));
        if (btn) btn.classList.add('active');
        if (typeof window.applyFilters === 'function') window.applyFilters();
    };

    window.toggleSidebar = function () {
        const sb = document.getElementById('topic-sidebar');
        if (sb) sb.classList.toggle('open');
    };

    window.toggleImgTheme = function () {
        const isLight = document.body.classList.toggle('light-imgs');
        localStorage.setItem('pyqs_light_imgs', isLight ? '1' : '0');
        const btn = document.getElementById('img-theme-btn');
        if (btn) btn.textContent = isLight ? '🌙 Dark Images' : '☀️ Light Images';
    };

    document.addEventListener('paste', (e) => {
        if (!window.hoveredQid) return;
        const items = e.clipboardData && e.clipboardData.items;
        if (!items) return;
        for (const item of items) {
            if (item.type.startsWith('image/')) {
                e.preventDefault();
                const blob = item.getAsFile();
                if (blob) addImageBlob(window.hoveredQid, blob);
                break;
            }
        }
    });

    function sortSidebarTopics() {
        const sb = document.getElementById('topic-sidebar');
        if (!sb) return;
        const buttons = Array.from(sb.querySelectorAll('.sidebar-topic-btn:not([data-topic="all"])'));
        if (!buttons.length) return;
        const container = buttons[0].parentElement;
        buttons.sort((a, b) => {
            const countA = parseInt(a.querySelector('.sidebar-count')?.textContent || '0', 10);
            const countB = parseInt(b.querySelector('.sidebar-count')?.textContent || '0', 10);
            return countB - countA;
        });
        buttons.forEach((btn) => container.appendChild(btn));
    }

    function injectCompactStyles() {
        const style = document.createElement('style');
        style.textContent = `
            :root {
                --bg-page: #0c0e12;
                --bg-surface: #12151c;
                --bg-elevated: #181c26;
                --border-subtle: rgba(255, 255, 255, 0.08);
                --border-strong: rgba(255, 255, 255, 0.16);
                --text-main: #f3f4f6;
                --text-muted: #9ca3af;
                --text-dim: #6b7280;
                --accent: #3b82f6;
            }
            body { background: var(--bg-page) !important; color: var(--text-main) !important; }
            header { background: rgba(12, 14, 18, 0.92) !important; backdrop-filter: blur(10px); border-bottom: 1px solid var(--border-subtle) !important; }
            .main-container { padding: 0 18px !important; margin: 16px 0 !important; }
            .page-layout { gap: 18px !important; }

            .sidebar {
                width: 268px !important; padding: 12px !important;
                background: var(--bg-surface) !important; border: 1px solid var(--border-subtle) !important;
                border-radius: 12px !important;
            }
            .sidebar-section { margin-bottom: 14px !important; }
            .sidebar-title { font-size: 10px !important; letter-spacing: 0.09em !important; color: var(--text-dim) !important; margin-bottom: 6px !important; }
            .subject-link { padding: 7px 10px !important; border-radius: 8px !important; font-size: 12.5px !important; }
            .subject-link.active { background: var(--bg-elevated) !important; color: #fff !important; border-color: var(--border-strong) !important; }
            .status-pill { padding: 5px 4px !important; font-size: 11px !important; border-radius: 6px !important; background: var(--bg-page) !important; }
            .status-pill.active { background: rgba(16, 185, 129, 0.14) !important; color: #34d399 !important; border-color: rgba(16, 185, 129, 0.35) !important; }
            .sidebar-topic-btn {
                padding: 6px 9px !important; border-radius: 6px !important; font-size: 12px !important;
                border-left: 2px solid transparent !important; transition: background 0.12s ease, color 0.12s ease;
            }
            .sidebar-topic-btn:hover { background: var(--bg-elevated) !important; color: #f9fafb !important; }
            .sidebar-topic-btn.active {
                background: rgba(59, 130, 246, 0.12) !important; color: #93c5fd !important;
                border-left-color: var(--accent) !important; font-weight: 600 !important;
            }
            .sidebar-count { font-variant-numeric: tabular-nums; font-size: 11px !important; color: var(--text-dim) !important; }
            .sidebar-topic-btn.active .sidebar-count { color: #93c5fd !important; opacity: 0.9 !important; }

            .hero-banner {
                background: var(--bg-surface) !important; border: 1px solid var(--border-subtle) !important;
                border-radius: 12px !important; padding: 14px 18px !important; margin-bottom: 12px !important;
            }
            .hero-info h2 { font-size: 17px !important; font-weight: 700 !important; letter-spacing: -0.015em; }
            .hero-info p { font-size: 12.5px !important; color: var(--text-muted) !important; }
            .stat-badge { background: var(--bg-page) !important; border: 1px solid var(--border-subtle) !important; border-radius: 8px !important; padding: 8px 14px !important; }
            .stat-badge .num { font-size: 16px !important; font-variant-numeric: tabular-nums; }

            .filter-bar { margin-bottom: 12px !important; }
            .search-input {
                background: var(--bg-surface) !important; border: 1px solid var(--border-subtle) !important;
                border-radius: 8px !important; padding: 8px 12px !important; font-size: 13px !important;
            }
            .search-input:focus { border-color: var(--accent) !important; box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.15); }

            .topic-heading {
                font-size: 14.5px !important; font-weight: 600 !important; letter-spacing: -0.01em;
                margin: 20px 0 10px !important; padding-bottom: 6px !important; border-bottom: 1px solid var(--border-subtle) !important;
            }
            .q-card {
                background: var(--bg-surface) !important; border: 1px solid var(--border-subtle) !important;
                border-radius: 10px !important; padding: 10px 12px !important; margin-bottom: 10px !important;
                transition: border-color 0.15s ease;
            }
            .q-card:hover { border-color: var(--border-strong) !important; }
            .q-top { margin-bottom: 6px !important; gap: 6px !important; }
            .q-num { font-size: 12px !important; color: #93c5fd !important; }
            .q-id { font-size: 11px !important; background: var(--bg-elevated) !important; color: var(--text-muted) !important; }
            .q-src { font-size: 11.5px !important; color: var(--text-dim) !important; }
            .q-meta-chip { font-size: 11px !important; background: var(--bg-elevated) !important; color: var(--text-muted) !important; }
            .pdf-q-wrap { padding: 4px 6px !important; border-radius: 6px !important; border: 1px solid var(--border-subtle) !important; max-height: 520px; overflow-y: auto; overflow-x: auto; }
            .pdf-q-img { width: 100%; max-width: 100%; height: auto; margin: 0 auto !important; display: block; }
            .q-footer { margin-top: 6px !important; gap: 4px !important; }
            .answer-toggle, .notes-panel {
                background: var(--bg-page) !important; border: 1px solid var(--border-subtle) !important;
                border-radius: 6px !important; padding: 4px 8px !important; font-size: 12px !important;
            }
        `;
        document.head.appendChild(style);
    }

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('.notes-panel').forEach((p) => {
            p.open = false;
            const gallery = p.querySelector('.notes-gallery');
            if (gallery && p.parentElement) {
                p.parentElement.appendChild(gallery);
            }
        });
        sortSidebarTopics();
        if (localStorage.getItem('pyqs_light_imgs') === '1') {
            document.body.classList.add('light-imgs');
            const btn = document.getElementById('img-theme-btn');
            if (btn) btn.textContent = '🌙 Dark Images';
        }
        document.querySelectorAll('.q-card').forEach((card) => {
            if (card.dataset.qid) renderNotes(card.dataset.qid);
        });
        updateSolvedCounter();
        renderMath(document.body);
        injectAuthUI();
        syncFromCloud();
    });

    function injectAuthUI() {
        if (!hasSupabase) return;
        const bar = document.createElement('div');
        bar.id = 'sb-auth-bar';
        bar.style.cssText = 'position:fixed;top:12px;right:14px;z-index:9999;display:flex;gap:8px;align-items:center;font-family:system-ui,sans-serif;font-size:12px;';
        document.body.appendChild(bar);

        function renderBar() {
            const s = getSession();
            if (s && s.user) {
                bar.innerHTML = `<span style="background:rgba(15,23,42,0.85);color:#cbd5e1;padding:5px 10px;border-radius:999px;border:1px solid rgba(148,163,184,0.25);">${s.user.email}</span><button id="sb-logout-btn" style="background:#ef4444;color:#fff;border:none;padding:5px 10px;border-radius:999px;cursor:pointer;">Sign Out</button>`;
                document.getElementById('sb-logout-btn').onclick = () => {
                    localStorage.removeItem('pyqs_sb_session');
                    renderBar();
                    syncFromCloud();
                };
            } else {
                bar.innerHTML = `<button id="sb-login-btn" style="background:#0ea5e9;color:#fff;border:none;padding:6px 12px;border-radius:999px;cursor:pointer;font-weight:600;">Sign In</button>`;
                document.getElementById('sb-login-btn').onclick = openAuthModal;
            }
        }

        async function authRequest(endpoint, email, password) {
            const res = await fetch(`${SUPABASE_URL}/auth/v1/${endpoint}`, {
                method: 'POST',
                headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error_description || data.msg || 'Auth failed');
            if (data.access_token) {
                localStorage.setItem('pyqs_sb_session', JSON.stringify(data));
                renderBar();
                syncFromCloud();
            } else {
                alert('Check your email to confirm your account, then sign in.');
            }
        }

        function openAuthModal() {
            if (document.getElementById('sb-auth-modal')) return;
            const modal = document.createElement('div');
            modal.id = 'sb-auth-modal';
            modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:10000;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;';
            modal.innerHTML = `<div style="background:#0f172a;color:#f8fafc;padding:20px;border-radius:12px;width:300px;border:1px solid rgba(148,163,184,0.25);display:flex;flex-direction:column;gap:10px;">
                <div style="display:flex;justify-content:space-between;align-items:center;"><strong>Sync Notes</strong><button id="sb-close" style="background:none;border:none;color:#94a3b8;font-size:18px;cursor:pointer;">×</button></div>
                <input id="sb-email" type="email" placeholder="Email" style="padding:8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#fff;">
                <input id="sb-pass" type="password" placeholder="Password" style="padding:8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#fff;">
                <div id="sb-err" style="color:#f87171;font-size:12px;display:none;"></div>
                <div style="display:flex;gap:8px;">
                    <button id="sb-signin" style="flex:1;background:#0ea5e9;color:#fff;border:none;padding:8px;border-radius:6px;cursor:pointer;font-weight:600;">Sign In</button>
                    <button id="sb-signup" style="flex:1;background:#334155;color:#fff;border:none;padding:8px;border-radius:6px;cursor:pointer;">Sign Up</button>
                </div>
            </div>`;
            document.body.appendChild(modal);
            document.getElementById('sb-close').onclick = () => modal.remove();
            const submit = (ep) => async () => {
                const email = document.getElementById('sb-email').value.trim();
                const pass = document.getElementById('sb-pass').value;
                const err = document.getElementById('sb-err');
                err.style.display = 'none';
                try {
                    await authRequest(ep, email, pass);
                    modal.remove();
                } catch (e) {
                    err.textContent = e.message;
                    err.style.display = 'block';
                }
            };
            document.getElementById('sb-signin').onclick = submit('token?grant_type=password');
            document.getElementById('sb-signup').onclick = submit('signup');
        }

        renderBar();
    }
})();