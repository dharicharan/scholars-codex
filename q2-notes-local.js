(function () {
    const subject = document.body.dataset.subject || 'pyqs';
    const totalEl = document.getElementById('completed-stat');
    const totalCount = document.querySelectorAll('.q-card').length;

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
    }

    function updateCardStatus(qid, solved) {
        const card = document.getElementById(`qcard-${qid}`);
        const badge = document.getElementById(`status-badge-${qid}`);
        if (card) card.dataset.status = solved ? 'solved' : 'pending';
        if (badge) {
            badge.className = `q-status-badge ${solved ? 'solved' : 'pending'}`;
            badge.textContent = solved ? '✅ Solved / Notes Added' : '⏳ Pending Notes';
        }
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
            gallery.innerHTML = '<span style="color:#64748b;font-size:12px;">Drop an image, paste with Ctrl+V, or add a Markdown/LaTeX note...</span>';
            return;
        }
        gallery.innerHTML = '';
        notes.forEach((n) => {
            const item = document.createElement('div');
            item.style.cssText = 'position:relative;background:#1e293b;border:1px solid #334155;border-radius:8px;padding:8px 26px 8px 10px;max-width:100%;font-size:13px;color:#e2e8f0;';
            if (n.type === 'image') {
                const img = document.createElement('img');
                img.src = n.data;
                img.style.cssText = 'max-width:320px;max-height:240px;border-radius:6px;display:block;margin:0;';
                item.appendChild(img);
            } else {
                const txt = document.createElement('div');
                txt.innerHTML = window.marked ? window.marked.parse(n.text || '') : (n.text || '');
                renderMath(txt);
                item.appendChild(txt);
            }
            const del = document.createElement('button');
            del.type = 'button';
            del.textContent = '×';
            del.title = 'Delete note';
            del.style.cssText = 'position:absolute;top:4px;right:6px;background:none;border:none;color:#f87171;font-size:16px;font-weight:700;cursor:pointer;line-height:1;';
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
            alert('Press Ctrl+V while hovering over this question card to paste an image.');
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
        if (box) box.style.borderColor = '#334155';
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
            btn.textContent = '✅ Copied!';
            setTimeout(() => { btn.textContent = orig; }, 1500);
        }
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

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('.q-card').forEach((card) => {
            if (card.dataset.qid) renderNotes(card.dataset.qid);
        });
        updateSolvedCounter();
        renderMath(document.body);
    });
})();