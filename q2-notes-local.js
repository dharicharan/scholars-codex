(function () {
    const SUPABASE_URL = 'https://mexqamzvcnkeejylyndc.supabase.co';
    const SUPABASE_ANON_KEY = 'sb_publishable_jm0wZ2Xa8_nkhBiYqSjLSw_drIFCLK2';
    const SYNC_KEY = localStorage.getItem('pyqs_sync_key') || 'default';
    const hasSupabase = SUPABASE_URL.startsWith('http') && !SUPABASE_ANON_KEY.startsWith('YOUR_');

    const subject = document.body.dataset.subject || 'pyqs';
    const totalEl = document.getElementById('completed-stat');
    const totalCount = document.querySelectorAll('.q-card').length;

    function sbHeaders(extra) {
        return Object.assign({
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
        }, extra || {});
    }

    async function syncFromCloud() {
        if (!hasSupabase) return;
        try {
            const url = `${SUPABASE_URL}/rest/v1/notes?sync_key=eq.${encodeURIComponent(SYNC_KEY)}&subject=eq.${encodeURIComponent(subject)}&select=qid,notes`;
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
                body: JSON.stringify({ sync_key: SYNC_KEY, subject, qid: String(qid), notes }),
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

    document.addEventListener('DOMContentLoaded', () => {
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
        syncFromCloud();
    });
})();