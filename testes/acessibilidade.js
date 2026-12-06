/* 6/12/2026 (Amanda, maturidade 75): auditoria automática de acessibilidade, no estilo do axe, sem dependências.
   Regras: nome acessível, imagem sem alt, clicável sem teclado, interativo dentro de interativo, foco escondido, ids repetidos,
   alvo pequeno (24 px, WCAG 2.5.8), títulos, contraste (WCAG 1.4.3) e zoom. Devolve a lista do que achou. */
(() => {
  const out = [];
  const add = (regra, el, extra) => out.push({regra, sel: sig(el), txt: (el.innerText || el.getAttribute('aria-label') || el.outerHTML).trim().slice(0, 60).replace(/\s+/g,' '), extra: extra || ''});
  function sig(el){ const p = []; let e = el; for (let i = 0; e && e.nodeType === 1 && i < 4; i++, e = e.parentElement){ let s = e.tagName.toLowerCase(); if (e.id && !/^[a-f0-9-]{20,}$/.test(e.id)) s += '#' + e.id; const c = [...e.classList].filter(x=>!/^(on|open|sel|ativo|active|is-)/.test(x)).slice(0,2); if (c.length) s += '.' + c.join('.'); if (e.dataset && e.dataset.act) s += `[data-act=${e.dataset.act}]`; p.unshift(s); } return p.join(' > '); }
  const vis = el => { if (!el.isConnected) return false; const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return false; if (el.closest('[aria-hidden="true"], [hidden], [inert]')) return false; return true; };
  const txt = el => (el.innerText || el.textContent || '').trim();
  function nome(el){
    const lb = el.getAttribute('aria-labelledby'); if (lb){ const t = lb.split(/\s+/).map(i=>{ const x = document.getElementById(i); return x ? txt(x) : ''; }).join(' ').trim(); if (t) return t; }
    const al = (el.getAttribute('aria-label') || '').trim(); if (al) return al;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)){
      if (el.id){ const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l && txt(l)) return txt(l); }
      const w = el.closest('label'); if (w && txt(w)) return txt(w);
      if (el.type === 'submit' || el.type === 'button') return el.value || '';
      return (el.getAttribute('title') || '').trim() || (el.getAttribute('placeholder') ? '__placeholder__' : '');
    }
    const t = txt(el); if (t) return t;
    const im = el.querySelector('img[alt]'); if (im && im.alt.trim()) return im.alt.trim();
    const svgt = el.querySelector('svg title'); if (svgt && txt(svgt)) return txt(svgt);
    return (el.getAttribute('title') || '').trim();
  }
  // 1. nomes
  document.querySelectorAll('button, a[href], [role=button], [role=tab], [role=link], [role=switch], [role=checkbox], [role=menuitem], summary, input:not([type=hidden]), select, textarea').forEach(el=>{
    if (!vis(el)) return; const n = nome(el);
    if (!n) add('sem-nome', el); else if (n === '__placeholder__') add('so-placeholder', el); });
  // 2. imagens
  document.querySelectorAll('img').forEach(el=>{ if (!vis(el)) return; if (!el.hasAttribute('alt')) add('img-sem-alt', el); });
  document.querySelectorAll('svg').forEach(el=>{ if (!vis(el)) return; if (el.closest('button, a, [role=button], [aria-hidden=true]')) return; if (el.getAttribute('role') === 'img' && !el.getAttribute('aria-label') && !el.querySelector('title')) add('svg-img-sem-nome', el); });
  // 3. clicáveis sem teclado
  document.querySelectorAll('[data-act], [onclick]').forEach(el=>{ if (!vis(el)) return; if (el.dataset.act === 'closebg') return; /* fundo da folha: atalho do mouse; Esc e o botão Fechar fazem o mesmo */ if (/^(BUTTON|A|INPUT|SELECT|TEXTAREA|SUMMARY|LABEL|OPTION|FORM)$/.test(el.tagName)) return;
    if (el.closest('button, a[href]') && el.closest('button, a[href]') !== el) return;
    const tab = el.getAttribute('tabindex'), role = el.getAttribute('role');
    if (tab === null || +tab < 0) add('clicavel-sem-teclado', el, 'role=' + (role || '-'));
    else if (!role) add('clicavel-sem-papel', el); });
  // 3b. interativo dentro de interativo
  document.querySelectorAll('button [tabindex]:not([tabindex="-1"]), a[href] [tabindex]:not([tabindex="-1"]), button a[href], button button, a[href] button, a[href] a[href], button input, a[href] input').forEach(el=>{ if (vis(el)) add('interativo-aninhado', el); });
  // 4. foco escondido
  document.querySelectorAll('[aria-hidden="true"]').forEach(h=>{ h.querySelectorAll('a[href], button, input, select, textarea, [tabindex]').forEach(el=>{ if (el.getAttribute('tabindex') === '-1' || el.disabled) return; const r = el.getBoundingClientRect(); if (r.width < 1) return; if (getComputedStyle(el).visibility === 'hidden') return; add('foco-em-aria-hidden', el); }); });
  document.querySelectorAll('[tabindex]').forEach(el=>{ if (+el.getAttribute('tabindex') > 0 && vis(el)) add('tabindex-positivo', el); });
  // 5. ids duplicados (só os referenciados)
  const ids = {}; document.querySelectorAll('[id]').forEach(e=>{ ids[e.id] = (ids[e.id] || 0) + 1; });
  Object.entries(ids).filter(([k,v])=>v>1).forEach(([k])=>{ if (document.querySelector(`[for="${CSS.escape(k)}"], [aria-labelledby~="${CSS.escape(k)}"], [aria-describedby~="${CSS.escape(k)}"], [aria-controls~="${CSS.escape(k)}"]`)) add('id-duplicado-referenciado', document.getElementById(k), k); else add('id-duplicado', document.getElementById(k), k); });
  // 6. alvos
  document.querySelectorAll('button, a[href], [role=button], [role=tab], input[type=checkbox], input[type=radio], select, summary, [data-act]').forEach(el=>{ if (!vis(el) || el.disabled) return;
    const r = el.getBoundingClientRect(); if (r.width >= 24 && r.height >= 24) return;
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.parentElement && txt(el.parentElement).length > txt(el).length + 10) return; // link dentro de frase
    if (/^(radio|checkbox)$/.test(el.type) && el.closest('label')) { const lr = el.closest('label').getBoundingClientRect(); if (lr.height >= 24) return; }
    // espaçamento: círculo de 24px sem outro alvo
    const cx = r.x + r.width/2, cy = r.y + r.height/2; let perto = false;
    for (const o of document.querySelectorAll('button, a[href], [role=button], input, select, summary, [data-act]')){ if (o === el || o.contains(el) || el.contains(o) || !vis(o)) continue; const q = o.getBoundingClientRect(); const dx = Math.max(q.x - cx, 0, cx - (q.x + q.width)), dy = Math.max(q.y - cy, 0, cy - (q.y + q.height)); if (Math.hypot(dx, dy) < 12){ perto = true; break; } }
    if (perto) add('alvo-pequeno', el, Math.round(r.width) + 'x' + Math.round(r.height)); });
  // 7. títulos
  const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(vis);
  if (!hs.some(h=>h.tagName==='H1')) out.push({regra:'sem-h1', sel:location.hash, txt:'', extra:''});
  let ant = 0; hs.forEach(h=>{ const n = +h.tagName[1]; if (ant && n > ant + 1) add('titulo-pula-nivel', h, 'h' + ant + '→h' + n); ant = n; });
  // 8. contraste
  const rgb = s => { let m = s.match(/rgba?\(([^)]+)\)/); if (m){ const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
    m = s.match(/color\(srgb ([^)]+)\)/); if (m){ const p = m[1].split(/[ \/]+/).filter(Boolean).map(Number); return [p[0]*255, p[1]*255, p[2]*255, p.length > 3 ? p[3] : 1]; }
    if (s && s !== 'transparent') window.__corDesconhecida = s; return null; };
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v/12.92 : Math.pow((v+.055)/1.055, 2.4); }; return .2126*f(c[0]) + .7152*f(c[1]) + .0722*f(c[2]); };
  const mix = (top, bot) => { const a = top[3]; return [top[0]*a + bot[0]*(1-a), top[1]*a + bot[1]*(1-a), top[2]*a + bot[2]*(1-a), 1]; };
  function fundo(el){ const pilha = []; for (let e = el; e; e = e.parentElement){ const cs = getComputedStyle(e); if (cs.backgroundImage && cs.backgroundImage !== 'none' && !/gradient/.test(cs.backgroundImage)) return null; if (/^(IMG|VIDEO|CANVAS)$/.test(e.tagName)) return null; if (/gradient/.test(cs.backgroundImage)) return null; const c = rgb(cs.backgroundColor); if (c && c[3] > 0){ pilha.push(c); if (c[3] >= 1) break; } }
    let base = getComputedStyle(document.documentElement).backgroundColor; base = rgb(base); if (!base || base[3] < 1) base = rgb(getComputedStyle(document.body).backgroundColor) || [255,255,255,1]; if (base[3] < 1) base = [255,255,255,1];
    let c = base; for (let i = pilha.length - 1; i >= 0; i--) c = mix(pilha[i], c); return c; }
  const vistos = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()){ const t = w.currentNode; if (!t.nodeValue.trim()) continue; const el = t.parentElement; if (!el || vistos.has(el)) continue; vistos.add(el); if (!vis(el)) continue;
    if (el.closest('button:disabled, [aria-disabled=true], input:disabled')) continue;
    const cs = getComputedStyle(el); if (cs.filter && cs.filter !== 'none') continue; let skip = false, op = 1; for (let e = el; e; e = e.parentElement){ const s = getComputedStyle(e); if (s.filter && s.filter !== 'none') { skip = true; break; } op *= +s.opacity; }
    if (skip || op < .1) continue;
    const bg = fundo(el); if (!bg) continue; let fg = rgb(cs.color); if (!fg) continue; fg = [fg[0], fg[1], fg[2], fg[3] * op]; const f = mix(fg, bg);
    const L1 = lum(f), L2 = lum(bg), cr = (Math.max(L1,L2) + .05) / (Math.min(L1,L2) + .05);
    const px = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700, grande = px >= 24 || (bold && px >= 18.66);
    const min = grande ? 3 : 4.5; if (cr < min - 0.05) add('contraste', el, cr.toFixed(2) + ' < ' + min + ' (' + px + 'px)'); }
  // 9. página
  if (!document.documentElement.lang) out.push({regra:'sem-lang', sel:'html', txt:'', extra:''});
  const vp = document.querySelector('meta[name=viewport]'); if (vp && /user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?\b/.test(vp.content)) out.push({regra:'zoom-bloqueado', sel:'meta', txt:vp.content, extra:''});
  if (!document.title.trim()) out.push({regra:'sem-title', sel:'title', txt:'', extra:''});
  const main = document.querySelector('main, [role=main]'); if (!main) out.push({regra:'sem-main', sel:'', txt:'', extra:''});
  return out;
})()
