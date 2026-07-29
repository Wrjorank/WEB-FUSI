<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>P3R Fusion — full fusion route planner for Persona 3 Reload</title>
    <meta name="description" content="Plan every fusion step for a Persona 3 Reload persona: what to obtain, what to fuse, what to inherit, and exactly why a skill is impossible.">
    
    <!-- Google Fonts -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600;800&display=swap" rel="stylesheet">
    
    <!-- Choices.js (for beautiful dropdowns) -->
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/choices.js/public/assets/styles/choices.min.css" />
    <script src="https://cdn.jsdelivr.net/npm/choices.js/public/assets/scripts/choices.min.js"></script>

    <style>
        :root {
            --primary: #2a81f3;
            --primary-glow: rgba(42, 129, 243, 0.5);
            --bg-color: #0b1121;
            --glass-bg: rgba(20, 28, 48, 0.6);
            --glass-border: rgba(255, 255, 255, 0.08);
            --text-color: #e2e8f0;
            --text-muted: #94a3b8;
            --success: #10b981;
            --danger: #ef4444;
        }

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }

        body {
            font-family: 'Outfit', sans-serif;
            background-color: var(--bg-color);
            background-image: 
                radial-gradient(circle at 15% 50%, rgba(42, 129, 243, 0.15), transparent 25%),
                radial-gradient(circle at 85% 30%, rgba(42, 129, 243, 0.1), transparent 25%);
            color: var(--text-color);
            min-height: 100vh;
            display: flex;
            flex-direction: column;
            align-items: center;
            padding: 3rem 1rem;
        }

        .container {
            max-width: 900px;
            width: 100%;
            display: grid;
            gap: 2rem;
            grid-template-columns: 1fr;
        }

        @media (min-width: 768px) {
            .container {
                grid-template-columns: 350px 1fr;
            }
        }

        .glass-panel {
            background: var(--glass-bg);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            border: 1px solid var(--glass-border);
            border-radius: 16px;
            padding: 2rem;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
        }

        h1 {
            font-weight: 800;
            font-size: 2rem;
            margin-bottom: 0.5rem;
            background: linear-gradient(135deg, #fff, var(--primary));
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }
        
        p.subtitle {
            color: var(--text-muted);
            margin-bottom: 2rem;
            font-size: 0.9rem;
        }

        .form-group {
            margin-bottom: 1.5rem;
        }

        label {
            display: block;
            font-size: 0.85rem;
            font-weight: 600;
            margin-bottom: 0.5rem;
            color: var(--text-muted);
            text-transform: uppercase;
            letter-spacing: 1px;
        }

        input[type="number"] {
            width: 100%;
            background: rgba(0,0,0,0.2);
            border: 1px solid var(--glass-border);
            color: white;
            padding: 10px 15px;
            border-radius: 8px;
            font-family: inherit;
            font-size: 1rem;
            outline: none;
            transition: all 0.3s ease;
        }

        input[type="number"]:focus {
            border-color: var(--primary);
            box-shadow: 0 0 0 2px var(--primary-glow);
        }

        /* Choices.js overrides for dark theme */
        .choices__inner {
            background: rgba(0,0,0,0.2) !important;
            border: 1px solid var(--glass-border) !important;
            border-radius: 8px !important;
            min-height: 44px;
        }
        .is-focused .choices__inner {
            border-color: var(--primary) !important;
            box-shadow: 0 0 0 2px var(--primary-glow) !important;
        }
        .choices__input {
            background: transparent !important;
            color: white !important;
        }
        .choices__list--dropdown {
            background: #141c30 !important;
            border: 1px solid var(--glass-border) !important;
            color: white;
            border-radius: 8px;
            box-shadow: 0 10px 25px rgba(0,0,0,0.5);
            z-index: 10;
        }
        .choices__list--dropdown .choices__item--selectable.is-highlighted {
            background: var(--primary) !important;
        }
        .choices__item--choice {
            color: #e2e8f0;
        }
        .choices__item.choices__item--selectable {
            color: white;
        }

        button {
            width: 100%;
            background: var(--primary);
            color: white;
            border: none;
            padding: 12px;
            border-radius: 8px;
            font-family: inherit;
            font-size: 1rem;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.3s ease;
            box-shadow: 0 4px 15px var(--primary-glow);
            margin-top: 1rem;
        }

        button:hover {
            transform: translateY(-2px);
            box-shadow: 0 6px 20px var(--primary-glow);
            filter: brightness(1.1);
        }

        button:disabled {
            opacity: 0.6;
            cursor: not-allowed;
            transform: none;
        }

        /* Results Area */
        .results-container {
            display: flex;
            flex-direction: column;
            gap: 1rem;
        }

        .result-header {
            margin-bottom: 1rem;
            display: none;
        }
        
        .result-header h2 {
            font-size: 1.5rem;
            font-weight: 600;
        }

        .result-card {
            background: rgba(0,0,0,0.2);
            border: 1px solid var(--glass-border);
            border-radius: 12px;
            padding: 1.2rem;
            display: flex;
            align-items: center;
            justify-content: space-between;
            transition: transform 0.3s, box-shadow 0.3s;
            animation: slideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            opacity: 0;
            transform: translateY(10px);
        }
        
        .result-card:hover {
            transform: translateY(-2px) scale(1.01) !important; /* overrides inline animation final state */
            background: rgba(255,255,255,0.03);
        }

        @keyframes slideIn {
            to { opacity: 1; transform: translateY(0); }
        }

        .skill-name {
            font-weight: 600;
            font-size: 1.1rem;
            margin-bottom: 0.2rem;
        }

        .skill-status {
            font-size: 0.85rem;
            color: var(--text-muted);
        }

        .badge {
            padding: 6px 12px;
            border-radius: 20px;
            font-size: 0.75rem;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 1px;
        }

        .badge.success {
            background: rgba(16, 185, 129, 0.15);
            color: var(--success);
            border: 1px solid rgba(16, 185, 129, 0.3);
        }
        
        .badge.gratis {
            background: rgba(42, 129, 243, 0.15);
            color: #60a5fa;
            border: 1px solid rgba(42, 129, 243, 0.3);
        }

        .badge.danger {
            background: rgba(239, 68, 68, 0.15);
            color: var(--danger);
            border: 1px solid rgba(239, 68, 68, 0.3);
        }
        
        .score {
            font-size: 0.7rem;
            opacity: 0.7;
            margin-top: 4px;
        }

        /* Timeline / Steps */
        .steps-container {
            margin-top: 2rem;
            padding-top: 1rem;
            border-top: 1px solid var(--glass-border);
            display: none;
        }

        .step-item {
            position: relative;
            padding-left: 24px;
            margin-bottom: 1.5rem;
            border-left: 2px solid var(--primary-glow);
            animation: slideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            opacity: 0;
            transform: translateY(10px);
        }

        .step-item::before {
            content: '';
            position: absolute;
            left: -6px;
            top: 4px;
            width: 10px;
            height: 10px;
            border-radius: 50%;
            background: var(--primary);
            box-shadow: 0 0 8px var(--primary);
        }

        .step-title {
            font-size: 1.1rem;
            font-weight: 600;
            margin-bottom: 0.25rem;
        }

        .step-detail {
            font-size: 0.9rem;
            color: var(--text-muted);
        }

        /* Bab = satu fusi. Sub-bab = persona yang harus disiapkan lebih dulu. */
        .chapter {
            margin-bottom: 1.75rem;
            padding: 1.1rem 1.2rem;
            background: rgba(0, 0, 0, 0.18);
            border: 1px solid var(--glass-border);
            border-left: 3px solid var(--primary);
            border-radius: 12px;
            animation: slideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            opacity: 0;
            transform: translateY(10px);
        }

        .chapter-title {
            font-size: 1.05rem;
            font-weight: 600;
            line-height: 1.45;
        }

        .chapter-detail {
            font-size: 0.88rem;
            color: var(--text-muted);
            margin-top: 0.4rem;
            line-height: 1.6;
        }

        .prep {
            margin: 0.85rem 0 0.15rem;
            padding-left: 0.9rem;
            border-left: 1px dashed var(--glass-border);
        }

        .prep-label {
            font-size: 0.7rem;
            font-weight: 700;
            letter-spacing: 1px;
            text-transform: uppercase;
            color: var(--text-muted);
            opacity: 0.75;
            margin-bottom: 0.5rem;
        }

        .sub-item {
            position: relative;
            padding-left: 16px;
            margin-bottom: 0.55rem;
            font-size: 0.92rem;
        }

        .sub-item::before {
            content: '';
            position: absolute;
            left: 0;
            top: 0.5em;
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: var(--text-muted);
            opacity: 0.6;
        }

        .sub-item .sub-note {
            display: block;
            font-size: 0.8rem;
            color: var(--text-muted);
        }

        /* Loading spinner */
        .loader {
            border: 3px solid rgba(255,255,255,0.1);
            border-top: 3px solid var(--primary);
            border-radius: 50%;
            width: 20px;
            height: 20px;
            animation: spin 1s linear infinite;
            display: inline-block;
            vertical-align: middle;
            margin-right: 8px;
            display: none;
        }

        @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
        }
        
        .empty-state {
            display: flex;
            align-items: center;
            justify-content: center;
            height: 100%;
            color: var(--text-muted);
            text-align: center;
            padding: 2rem;
            border: 1px dashed var(--glass-border);
            border-radius: 16px;
        }
    </style>
</head>
<body>

    <div class="container">
        <!-- Configuration Panel -->
        <div class="glass-panel">
            <h1>P3R Fusion</h1>
            <p class="subtitle">
                Full fusion route planner for Persona 3 Reload — every persona to
                obtain, every fusion, what to inherit at each step, and a specific
                reason for anything that is impossible.
            </p>
            <p class="subtitle" style="margin-top:-1.25rem;font-size:.8rem;opacity:.65;">
                Decisions come from an exact solver over the game's own tables, not
                a guess. Skills it cannot give you are reported, never approximated.
            </p>

            <form id="predictForm">
                <div class="form-group">
                    <label for="mcLevel">MC Level (1-99)</label>
                    <input type="number" id="mcLevel" min="1" max="99" value="50" required>
                </div>

                <div class="form-group">
                    <label for="persona">Target Persona</label>
                    <select id="persona" name="persona" required>
                        <option value="">Loading...</option>
                    </select>
                </div>

                <div class="form-group">
                    <label for="skills">Desired Skills (Max 8)</label>
                    <select id="skills" name="skills" multiple required>
                        <!-- Loaded via JS -->
                    </select>
                </div>

                <div class="form-group">
                    <label for="fastMode" style="display:flex;align-items:center;gap:.5rem;cursor:pointer;font-weight:400;">
                        <input type="checkbox" id="fastMode" checked style="width:auto;margin:0;">
                        <span>Fast mode — skip the Random Forest ranking layer</span>
                    </label>
                    <p class="subtitle" style="margin:.35rem 0 0;font-size:.8rem;opacity:.7;">
                        The RF layer only re-orders search candidates, so the route and its
                        cost are identical either way — it is just several seconds slower.
                        The trained model is not shipped in the public build, so this stays on.
                    </p>
                </div>

                <div class="form-group">
                    <label for="leafdepth">Leaf depth — how far every ingredient is traced back (1-30; 20 reaches true roots)</label>
                    <input type="number" id="leafdepth" value="20" min="1" max="30">
                    <label for="expandAll" style="display:flex;align-items:center;gap:.5rem;cursor:pointer;font-weight:400;margin-top:.6rem;">
                        <input type="checkbox" id="expandAll" style="width:auto;margin:0;">
                        <span>Expand every ingredient, not just skill contributors</span>
                    </label>
                </div>

                <button type="submit" id="submitBtn">
                    <div class="loader" id="loader"></div>
                    <span id="btnText">Plan the route</span>
                </button>
                <p class="subtitle" id="coldStartNote"
                   style="margin:.75rem 0 0;font-size:.78rem;opacity:.6;text-align:center;">
                    Hosted on a free tier that sleeps when idle — the very first
                    request after a quiet spell can take up to a minute.
                </p>
            </form>
        </div>

        <!-- Results Panel -->
        <div class="glass-panel">
            <div id="emptyState" class="empty-state">
                <p>Select a persona, MC level, and up to 8 skills, then click Predict.</p>
            </div>
            
            <div id="resultsWrapper" style="display: none;">
                <div class="result-header" id="resultHeader" style="display: block;">
                    <h2>Results for <span id="targetName" style="color: var(--primary)"></span></h2>
                    <p class="subtitle" style="margin-bottom: .75rem;">MC Level: <span id="targetMc"></span></p>
                    <p class="subtitle" id="summaryLine" style="margin-bottom: 1.5rem;"></p>
                </div>
                <div class="results-container" id="resultsContainer">
                    <!-- Cards injected here -->
                </div>

                <div class="steps-container" id="stepsContainer">
                    <h3 style="margin-bottom: 1rem; font-size: 1.2rem; font-weight: 600;">Step-by-Step Fusion Route</h3>
                    <div id="stepsList">
                        <!-- Steps injected here -->
                    </div>
                </div>

                <div class="steps-container" id="verifyContainer" style="display: none;">
                    <h3 style="margin-bottom: 1rem; font-size: 1.2rem; font-weight: 600;">Final Skill Set</h3>
                    <div id="verifyList"></div>
                </div>
            </div>
        </div>
    </div>

    <script>
        let REWARD_PERSONAS = new Set();

        document.addEventListener('DOMContentLoaded', async () => {
            const personaSelect = document.getElementById('persona');
            const skillsSelect = document.getElementById('skills');
            const form = document.getElementById('predictForm');
            const btn = document.getElementById('submitBtn');
            const loader = document.getElementById('loader');
            const btnText = document.getElementById('btnText');
            
            const emptyState = document.getElementById('emptyState');
            const resultsWrapper = document.getElementById('resultsWrapper');
            const resultsContainer = document.getElementById('resultsContainer');
            
            let personaChoice, skillsChoice;

            try {
                // Fetch form data
                const res = await fetch('/api/form-data');
                const data = await res.json();

                if (data.error) {
                    alert(data.error);
                    return;
                }

                // Populate Persona
                // Semua persona ditampilkan. Yang tidak bisa jadi hasil fusi tetap
                // ada di daftar dengan keterangannya, supaya tidak ada nama yang
                // hilang tanpa sebab (dulu Arahabaki begitu).
                personaSelect.innerHTML = '<option value="">Select Persona</option>';
                REWARD_PERSONAS = new Set(
                    data.personas.filter(p => p.reward).map(p => p.name));
                data.personas.forEach(p => {
                    const opt = document.createElement('option');
                    opt.value = p.name;
                    opt.textContent = `${p.name} (Lv${p.level} - ${p.arcana})`
                        + (p.note ? ` — ${p.note}` : '');
                    if (p.selectable === false) opt.disabled = true;
                    personaSelect.appendChild(opt);
                });

                // Populate Skills
                data.skills.forEach(s => {
                    const opt = document.createElement('option');
                    opt.value = s;
                    opt.textContent = s;
                    skillsSelect.appendChild(opt);
                });

                // Init Choices.js
                personaChoice = new Choices(personaSelect, {
                    searchEnabled: true,
                    itemSelectText: '',
                });

                skillsChoice = new Choices(skillsSelect, {
                    removeItemButton: true,
                    maxItemCount: 8,
                    searchEnabled: true,
                });
                
            } catch (err) {
                console.error(err);
                alert("Failed to load database. Ensure Python pipeline has exported combat_db.json");
            }

            // Form Submit
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                
                const mc = document.getElementById('mcLevel').value;
                const persona = personaSelect.value;
                const skills = Array.from(skillsSelect.selectedOptions).map(opt => opt.value);

                if (!persona || skills.length === 0) {
                    alert("Please select a target persona and at least one skill.");
                    return;
                }

                // UI Loading state
                btn.disabled = true;
                loader.style.display = 'inline-block';
                btnText.textContent = 'Searching…';
                // Free tier bisa tidur; tanpa kabar, jeda 40 detik terasa seperti
                // aplikasi mati. Naikkan pesannya seiring waktu.
                clearTimeout(window.__slow1); clearTimeout(window.__slow2);
                window.__slow1 = setTimeout(() => { btnText.textContent = 'Still searching…'; }, 6000);
                window.__slow2 = setTimeout(() => { btnText.textContent = 'Waking the server…'; }, 15000);
                
                emptyState.style.display = 'none';
                resultsContainer.innerHTML = '';
                resultsWrapper.style.display = 'block';

                try {
                    const res = await fetch('/api/predict', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Accept': 'application/json',
                            'X-CSRF-TOKEN': '{{ csrf_token() }}' // For laravel if needed, though API routes might not need it if set up differently. Wait, we put it in web.php, so CSRF is needed.
                        },
                        body: JSON.stringify({
                            mc, persona, skills,
                            fast: document.getElementById('fastMode').checked,
                            leafdepth: parseInt(document.getElementById('leafdepth').value, 10) || 20,
                            expand_all: document.getElementById('expandAll').checked,
                            // Hadiah Social Link baru boleh jadi hasil fusi setelah
                            // link-nya maks. Kalau targetnya memang persona seperti
                            // itu, pemain jelas sudah memilikinya.
                            unlocked: REWARD_PERSONAS.has(persona)
                        })
                    });
                    
                    const result = await res.json();
                    
                    if (!res.ok) {
                        let errMsg = result.error || result.message || "Failed to fetch prediction";
                        if (result.details) {
                            errMsg += "\nDetails:\n" + result.details;
                        }
                        throw new Error(errMsg);
                    }

                    document.getElementById('targetName').textContent = result.target;
                    document.getElementById('targetMc').textContent = result.mc;

                    const summaryLine = document.getElementById('summaryLine');
                    if (result.error) {
                        const hint = (result.suggestions && result.suggestions.length)
                            ? ` — did you mean: ${result.suggestions.join(', ')}?` : '';
                        summaryLine.innerHTML = `<span style="color: var(--danger)">${result.error}${hint}</span>`;
                    } else if (result.summary) {
                        const s = result.summary;
                            summaryLine.innerHTML = `${s.verdict} · ${s.fusions} fusions · cost ${s.cost}`
                            + ` · depth ${s.depth} · ${s.nodes} nodes searched · ${s.ms}ms`
                            + (s.rf ? ` · RF scored ${s.rf_rows_scored} candidates` : ' · exact solver only')
                            + (s.rf_note ? `<br><span style="color:#fbbf24;font-size:.85em">${s.rf_note}</span>` : '');
                    } else {
                        summaryLine.textContent = '';
                    }

                    if (result.results && result.results.length > 0) {
                        result.results.forEach((item, index) => {
                            const delay = index * 0.1;
                            
                            let badgeClass = '';
                            let badgeText = '';
                            let descText = '';
                            let extraHtml = '';
                            
                            if (item.status === 'MUSTAHIL') {
                                badgeClass = 'danger';
                                badgeText = 'IMPOSSIBLE';
                                descText = item.reason;
                            } else if (item.status === 'GRATIS') {
                                badgeClass = 'gratis';
                                badgeText = 'FREE';
                                descText = item.detail;
                            } else if (item.status === 'WARISI') {
                                badgeClass = 'success';
                                badgeText = 'INHERIT';
                                descText = `From: ${item.donor} (Lv${item.donor_level})`;
                                const bits = [];
                                if (item.n_candidates > 1) bits.push(`${item.n_candidates} valid donors, lowest picked`);
                                if (item.rf_score != null) bits.push(`RF score ${item.rf_score.toFixed(2)}`);
                                if (bits.length) extraHtml = `<div class="score">${bits.join(' · ')}</div>`;
                            }
                            
                            const card = document.createElement('div');
                            card.className = 'result-card';
                            card.style.animationDelay = `${delay}s`;
                            
                            card.innerHTML = `
                                <div>
                                    <div class="skill-name">${item.skill}</div>
                                    <div class="skill-status">${descText}</div>
                                    ${extraHtml}
                                </div>
                                <div>
                                    <span class="badge ${badgeClass}">${badgeText}</span>
                                </div>
                            `;
                            
                            resultsContainer.appendChild(card);
                        });
                    }

                    // Render Steps
                    const stepsContainer = document.getElementById('stepsContainer');
                    const stepsList = document.getElementById('stepsList');
                    stepsList.innerHTML = '';
                    
                    if (result.steps && result.steps.length > 0) {
                        stepsContainer.style.display = 'block';

                        // Satu fusi = satu bab. Persona yang harus disiapkan lebih dulu
                        // (get / re-use) jadi sub-bab di dalamnya. Urutan dari backend
                        // sudah depth-first, jadi get yang menumpuk sebelum sebuah fusi
                        // memang prasyarat fusi itu.
                        const subHtml = (step) => {
                            if (step.action === 'reuse') {
                                return `<div class="sub-item">Re-use <strong>${step.persona}</strong> (Lv${step.level})
                                    <span class="sub-note">Re-summon from the Compendium, or fuse it again as above.</span></div>`;
                            }
                            let note = '';
                            if (step.is_root)       note = 'Root — no fusion recipe at all; obtain from Shuffle Time / Tartarus';
                            else if (step.cycle)    note = 'Its own recipe needs itself — obtain or fuse it separately';
                            else if (step.skipped)  note = 'Stepping stone — not broken down (tick "Expand every ingredient")';
                            else if (step.can_expand) note = 'Can be broken down further — raise Leaf depth';
                            if (step.grind_to) {
                                note += (note ? ' · ' : '') + `Grind to Lv${step.grind_to}`;
                            }
                            return `<div class="sub-item">Get <strong>${step.persona}</strong> (${step.arcana} Lv${step.base_level})
                                ${note ? `<span class="sub-note">${note}</span>` : ''}</div>`;
                        };

                        const attach = (items, chapterEl) => {
                            if (!items.length) return;
                            const prep = document.createElement('div');
                            prep.className = 'prep';
                            prep.innerHTML = `<div class="prep-label">Prepare first</div>`
                                + items.map(subHtml).join('');
                            chapterEl.appendChild(prep);
                        };

                        let pending = [];
                        let chapterNo = 0;

                        result.steps.forEach((step) => {
                            if (step.action !== 'fuse') { pending.push(step); return; }

                            const chapter = document.createElement('div');
                            chapter.className = 'chapter';
                            chapter.style.animationDelay = `${chapterNo++ * 0.08}s`;

                            const head = document.createElement('div');
                            head.className = 'chapter-title';
                            head.innerHTML = `Fuse ${step.ingredients.join(' × ')} ➔ <span style="color: var(--success)">${step.result}</span>`;
                            chapter.appendChild(head);

                            // Ambil HANYA yang benar-benar jadi bahan fusi ini. Kalau
                            // seluruh antrean disapu, bab pertama menelan semua akar
                            // dan seolah-olah "Get Omoikane" prasyarat Nekomata.
                            const need = new Set(step.ingredient_names || []);
                            const mine = [], rest = [], taken = new Set();
                            for (const p of pending) {
                                // dedupe per PERSONA: "Get Apsaras" lalu "Re-use Apsaras"
                                // di bab yang sama cuma mengulang hal yang sama
                                if (need.has(p.persona) && !taken.has(p.persona)) {
                                    taken.add(p.persona);
                                    mine.push(p);
                                } else if (!need.has(p.persona)) {
                                    rest.push(p);
                                }
                            }
                            pending = rest;
                            attach(mine, chapter);

                            const from = step.inherit_from || {};
                            const srcs = Object.keys(from);
                            let detail = srcs.length
                                ? srcs.map(s => `Inherit from <strong>${s}</strong>: ${from[s].join(', ')}`).join('<br>')
                                : `<span style="opacity:.65">No inheritance — just to obtain the persona.</span>`;
                            Object.entries(step.pad || {}).forEach(([p, k]) => {
                                detail += `<br><span style="color:#fbbf24">⚠ ${p} must be full: inherit ${k} extra filler skill(s) when fusing it</span>`;
                            });
                            if (step.filler_need) {
                                detail += `<br><span style="color:#fbbf24">⚠ Needs a &gt;2-ingredient fusion: ingredient skill total is ${step.filler_need} short (${step.total_skills} → ${step.need_total}). Confirm in the Velvet Room preview.</span>`;
                            } else if (srcs.length) {
                                detail += `<br><span style="opacity:.65">Ingredient skill total ${step.total_skills} (need ≥ ${step.need_total})</span>`;
                            }
                            if (step.grind_to) {
                                detail += `<br><span style="color: #60a5fa">Grind ${step.result} to Lv${step.grind_to}</span>`;
                            }
                            const det = document.createElement('div');
                            det.className = 'chapter-detail';
                            det.innerHTML = detail;
                            chapter.appendChild(det);

                            stepsList.appendChild(chapter);
                        });

                        // Rencana yang valid selalu berakhir dengan fusi, tapi jangan
                        // sampai sisa `get` hilang diam-diam kalau ternyata tidak.
                        if (pending.length) {
                            const chapter = document.createElement('div');
                            chapter.className = 'chapter';
                            chapter.innerHTML = `<div class="chapter-title">Obtain directly</div>`;
                            attach(pending, chapter);
                            stepsList.appendChild(chapter);
                        }
                    } else {
                        stepsContainer.style.display = 'none';
                    }

                    // Final skill set — proof the finished persona really ends up right
                    const verifyContainer = document.getElementById('verifyContainer');
                    const verifyList = document.getElementById('verifyList');
                    if (result.final_skills && result.final_skills.length) {
                        verifyContainer.style.display = 'block';
                        const colour = result.verified ? 'var(--success)' : 'var(--danger)';
                        const mark = result.verified ? '✔ all requested skills achieved' : '◐ partial';
                        let html = `<div class="step-item"><div class="step-title" style="color:${colour}">${mark}</div>`
                            + `<div class="step-detail">${result.final_skills.join(', ')}</div></div>`;
                        (result.levelup_schedule || []).forEach(e => {
                            html += `<div class="step-item"><div class="step-detail">`
                                + `Lv${e.level}: <strong>${e.skill}</strong> → ${e.action}</div></div>`;
                        });
                        (result.mutation_risk || []).forEach(m => {
                            html += `<div class="step-item"><div class="step-detail" style="color:#fbbf24">`
                                + `⚠ Mutation risk (base 12.5%): ${m.skill} → ${m.becomes}`
                                + (m.from_level ? ` (from Lv${m.from_level})` : '') + `</div></div>`;
                        });
                        verifyList.innerHTML = html;
                    } else {
                        verifyContainer.style.display = 'none';
                    }

                } catch (err) {
                    console.error(err);
                    resultsContainer.innerHTML = `<div class="result-card" style="border-color: var(--danger);"><div class="skill-name" style="color: var(--danger)">Error: ${err.message}</div></div>`;
                } finally {
                    // Wajib dibersihkan: kalau tidak, teks "Waking the server…"
                    // muncul belakangan padahal hasilnya sudah tampil.
                    clearTimeout(window.__slow1); clearTimeout(window.__slow2);
                    btn.disabled = false;
                    loader.style.display = 'none';
                    btnText.textContent = 'Plan the route';
                }
            });
        });
    </script>
</body>
</html>
