/*!
 * Fierce RC Search v1.0 for fiercercsolutions.com
 * Self-hosted product search: instant dropdown, mobile search sheet,
 * results page with filters. No monthly fees, no outside libraries.
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FRCSearch = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  /* =====================================================================
   * 1. TEXT NORMALIZATION
   * ===================================================================== */

  var STOP = { the: 1, and: 1, for: 1, of: 1, with: 1, w: 1, a: 1, an: 1, to: 1, in: 1, on: 1, by: 1 };

  // Words customers type that mean the same thing as words in product names.
  var SYN = {
    ackerman: ['ackermann'], ackermann: ['ackerman'],
    diff: ['differential'], differential: ['diff'],
    tranny: ['transmission'], tire: ['tyre'], tyre: ['tire'],
    alum: ['aluminum'], aluminium: ['aluminum'], aluminum: ['alum'],
    ti: ['titanium'], titanium: ['ti'], cf: ['carbon'],
    batt: ['battery'], lipo: ['battery'], battery: ['lipo'],
    esc: ['speed'], radio: ['transmitter'], transmitter: ['radio'],
    shock: ['damper'], damper: ['shock'], arm: ['suspension'],
    sticker: ['decal'], decal: ['sticker'],
    buggy: ['buggie'], truggy: ['truggie'], nitro: ['engine'], engine: ['nitro'],
    screw: ['screws'], bearing: ['bearings'], pinion: ['pinions'],
    charging: ['charger'], charge: ['charger']
  };

  // Other names people use for brands. Matched against the lowercase brand name.
  var BRAND_ALIASES = {
    'team associated': ['associated', 'ae', 'ta', 'teamassociated'],
    'hb racing': ['hb', 'hbracing'],
    'jconcepts': ['jc', 'jconcept'],
    'mugen seiki': ['mugen'],
    'hobbywing': ['hw'],
    'pro-line': ['proline'],
    'gens ace': ['gensace', 'gens'],
    'tekno rc': ['tekno', 'teknorc'],
    'sparko': ['sparko'],
    'exotek': ['exo'],
    'avid': ['avid']
  };

  function deaccent(s) {
    return s.normalize ? s.normalize('NFKD').replace(/[̀-ͯ]/g, '') : s;
  }

  // Lowercase and rewrite RC notation so product text and queries line up.
  function prep(s) {
    s = deaccent(String(s == null ? '' : s).toLowerCase());
    s = s.replace(/[–—−]/g, '-').replace(/×/g, 'x').replace(/[‘’'`"“”]/g, '');
    // Scale: 1/8th, 1-8th, 1:8, 1/8 scale -> 1/8
    s = s.replace(/\b1\s*[\/:\-]\s*(5|6|7|8|10|12|16|18|24|28|32)\s*(?:th|scale)?\b/g, ' 1/$1 ');
    // Platform shorthand: eb/nb/et/nt48 -> eb48 nb48 et48 nt48 ; mt/sct410 -> mt410 sct410
    s = s.replace(/\b((?:[a-z]{1,4}\/)+)([a-z]{1,4})(\d[a-z0-9.]*)/g, function (m, pre, last, num) {
      var parts = pre.split('/').filter(Boolean);
      parts.push(last);
      return ' ' + parts.map(function (p) { return p + num; }).join(' ') + ' ';
    });
    return s;
  }

  function rawTokens(s) {
    var out = [];
    s.replace(/[a-z0-9][a-z0-9.\-+\/]*[a-z0-9]|[a-z0-9]/g, function (t) { out.push(t); return t; });
    return out;
  }

  function stem(t) {
    if (!/^[a-z]+$/.test(t) || t.length <= 3) return t;
    if (/ies$/.test(t) && t.length > 4) return t.slice(0, -3) + 'y';
    if (/(x|ch|sh)es$/.test(t)) return t.slice(0, -2);
    if (/ss$/.test(t) || /us$/.test(t) || /is$/.test(t)) return t;
    if (/s$/.test(t)) return t.slice(0, -1);
    return t;
  }

  // Index-side variants of one raw token.
  function variants(t, out) {
    if (t.indexOf('/') >= 0 && !/^1\/\d+$/.test(t)) {
      t.split('/').forEach(function (p) { if (p) variants(p, out); });
      return out;
    }
    out.push(t);
    if (t.indexOf('-') >= 0) {
      out.push(t.replace(/-/g, ''));
      t.split('-').forEach(function (p) { if (p) out.push(p); });
    }
    var m = t.match(/^([a-z]+\d+)\.\d+$/); // eb410.2 -> eb410
    if (m) out.push(m[1]);    var lp = t.match(/^([a-z]+)(\d+)$/);    // nb48 -> 48 (helps "nb 48")
    if (lp && lp[1].length <= 4) { out.push(lp[2]); }
    var mc = t.match(/^([a-z]+\d+)([a-z]+\d[a-z0-9.]*)$/); // rc10b74 -> rc10 + b74, rc8b3.1 -> rc8 + b3.1
    if (mc) { out.push(mc[1]); variants(mc[2], out); }
    return out;
  }

  function textTokens(s) {
    var out = [];
    rawTokens(prep(s)).forEach(function (t) { variants(t, out); });
    return out.map(stem);
  }

  function compact(s) { return prep(s).replace(/[^a-z0-9]/g, ''); }

  // Part number "core": letters stripped from the front (tkr5070 -> 5070).
  function skuCores(norm) {
    var out = [];
    var m = norm.match(/^[a-z]+(\d[a-z0-9]*)$/);
    if (m && m[1].length >= 3) {
      out.push(m[1]);
      var d = m[1].match(/^(\d{3,})[a-z]+\d*$/); // 6031c -> 6031
      if (d) out.push(d[1]);
    }
    // Brand letters with a digit in them (M2C6970, B3D1234): the number after the last letter, 4 digits or more (m2c6970 -> 6970).
    var t = norm.match(/[a-z](\d{4,}[a-z]?\d*)$/);
    if (t && /\d[a-z]/.test(norm.slice(0, norm.length - t[1].length)) && out.indexOf(t[1]) < 0) out.push(t[1]);
    return out;
  }

  function damerau(a, b, max) {
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > max) return max + 1;
    var prev2 = null, prev = new Array(lb + 1), cur;
    for (var j = 0; j <= lb; j++) prev[j] = j;
    for (var i = 1; i <= la; i++) {
      cur = new Array(lb + 1); cur[0] = i;
      var rowMin = cur[0];
      for (j = 1; j <= lb; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        var v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
        cur[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
      prev2 = prev; prev = cur;
    }
    return prev[lb];
  }

  /* =====================================================================
   * 2. SEARCH ENGINE
   * ===================================================================== */

  // NAME: anywhere in the product name. HEAD: the main part of the name, before
  // "(", "with", "for", "fits". TYPE: the product's category. VEH: the vehicles it fits.
  var FIELD = { NAME: 1, BRAND: 2, VEH: 4, AUX: 8, SKU: 16, CORE: 32, MFG: 64, CORE2: 128, HEAD: 256, TYPE: 512, NOUN: 1024 };
  var WEIGHT = { 1: 10, 2: 7, 4: 3.5, 8: 2.2, 16: 150, 32: 80, 64: 110, 128: 55, 256: 14, 512: 8, 1024: 17 };
  var TEXT_BITS = [1, 2, 4, 8, 256, 512];

  function fieldWeight(mask) {
    var w = 0, sum = 0;
    for (var b = 1; b <= 1024; b <<= 1) if (mask & b) { if (WEIGHT[b] > w) w = WEIGHT[b]; }
    for (var i = 0; i < TEXT_BITS.length; i++) if (mask & TEXT_BITS[i]) sum += WEIGHT[TEXT_BITS[i]];
    // A word that shows up in several places (name and category, say) counts a bit more.
    return w + 0.35 * Math.max(0, sum - (w <= 14 ? w : 0));
  }

  function nameHead(name) {
    var h = String(name).split(/\s\(|\swith\s|\sw\/\s?|\sfor\s|\sfits\s|,|\s\|\s/i)[0];
    return h.length >= 6 ? h : String(name);
  }

  function Engine(data) {
    var self = this;
    this.data = data;
    this.items = data.items || [];
    this.brands = data.brands || [];
    this.cats = data.cats || [];
    this.veh = data.veh || [];
    this.post = Object.create(null);   // token -> {doc: mask}
    this.df = Object.create(null);
    this.surface = Object.create(null); // stem -> a readable word
    this.skuExact = Object.create(null);
    this.optExact = Object.create(null); // option part number -> {doc, option}
    var N = this.items.length;

    function add(tok, doc, bit) {
      if (!tok) return;
      var p = self.post[tok];
      if (!p) { p = self.post[tok] = Object.create(null); }
      if (p[doc] === undefined) { p[doc] = bit; self.df[tok] = (self.df[tok] || 0) + 1; }
      else p[doc] |= bit;
    }

    var catTokCache = this.cats.map(function (c) {
      var leaf = String(c).split('>').pop();
      return textTokens(leaf);
    });
    var vehTokCache = this.veh.map(function (v) { return textTokens(v); });
    var brandTokCache = this.brands.map(function (b) {
      var toks = textTokens(b);
      var al = BRAND_ALIASES[String(b).toLowerCase()];
      if (al) al.forEach(function (a) { toks.push(stem(a)); });
      // Every brand also answers to its name run together (prracing, teamassociated, dragraceconcepts, proline).
      var run = compact(b);
      if (run.length >= 4 && toks.indexOf(run) < 0) { toks.push(run); if (!self.surface[run]) self.surface[run] = b; }
      return toks;
    });

    this.items.forEach(function (it, doc) {
      it._i = doc;
      it._name = ' ' + prep(it.n).replace(/[^a-z0-9.\/]+/g, ' ').replace(/\brc\b/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
      var nameToks = textTokens(it.n);
      rawTokens(prep(it.n)).forEach(function (w) {
        if (/^[a-z]+$/.test(w) && w.length > 2) { var st = stem(w); if (!self.surface[st]) self.surface[st] = w; }
      });
      nameToks.forEach(function (t) { add(t, doc, FIELD.NAME); });
      var head = nameHead(it.n);
      textTokens(head).forEach(function (t) { add(t, doc, FIELD.HEAD); });
      // The product type is usually the last real word of the main name: "...Turnbuckle Wrench" is a wrench.
      var hw = rawTokens(prep(head.split(/\s-\s/)[0])).filter(function (w) { return /^[a-z]{3,}$/.test(w) && !STOP[w]; });
      if (hw.length) add(stem(hw[hw.length - 1]), doc, FIELD.NOUN);
      if (it.b != null && brandTokCache[it.b]) brandTokCache[it.b].forEach(function (t) { add(t, doc, FIELD.BRAND); });
      (it.k || []).forEach(function (ci) { (catTokCache[ci] || []).forEach(function (t) { add(t, doc, FIELD.TYPE); }); });
      (it.v || []).forEach(function (vi) { (vehTokCache[vi] || []).forEach(function (t) { add(t, doc, FIELD.VEH); }); });
      if (it.a) textTokens(it.a).forEach(function (t) { add(t, doc, FIELD.AUX); });
      var s = compact(it.s);
      if (s) {
        add(s, doc, FIELD.SKU);
        (self.skuExact[s] = self.skuExact[s] || []).push(doc);
        skuCores(s).forEach(function (c, i) { add(c, doc, i ? FIELD.CORE2 : FIELD.CORE); });
      }
      var m = compact(it.m);
      if (m && m !== s) {
        add(m, doc, FIELD.MFG);
        (self.skuExact[m] = self.skuExact[m] || []).push(doc);
        skuCores(m).forEach(function (c, i) { add(c, doc, i ? FIELD.CORE2 : FIELD.CORE); });
      }
      // Advanced options (drop-down choices with their own part numbers, like HW38020504 on the XR8 Plus G2S Combo).
      (it.op || []).forEach(function (o) {
        [o.s].concat(o.a || []).forEach(function (code) {
          var c = compact(code);
          if (!c || c === s || c === m) return;
          add(c, doc, FIELD.MFG);
          if ((self.skuExact[c] = self.skuExact[c] || []).indexOf(doc) < 0) self.skuExact[c].push(doc);
          if (!self.optExact[c]) self.optExact[c] = { doc: doc, o: o };
          skuCores(c).forEach(function (k) {
            add(k, doc, FIELD.CORE2);
            // The maker's own number without our letters (38020504 for HW38020504) also goes straight to the product, when it is long
            // enough to be a real part number and nothing else already answers to it.
            if (k.length >= 6 && /^\d+$/.test(k) && !self.optExact[k]) { self.optExact[k] = { doc: doc, o: o, core: 1 }; }
          });
        });
      });
    });

    // Part-number prefixes that belong to one brand (tkr = Tekno RC, asc = Team Associated, jco = JConcepts).
    // Typing the prefix shows that brand. A prefix only counts when nearly every part that starts with it is
    // that brand's, it covers a real share of the brand, and it is not already a word used for something else.
    this.brandCodes = Object.create(null);
    this.skuRuns = Object.create(null); // the letters real part numbers start with: tkr, asc, muge
    (function () {
      var tally = Object.create(null), size = [];
      self.items.forEach(function (it) {
        if (it.b == null) return;
        size[it.b] = (size[it.b] || 0) + 1;
        var m = String(it.s || '').toLowerCase().match(/^[a-z]+/);
        if (!m) return;
        self.skuRuns[m[0]] = 1;
        var run = m[0].slice(0, 5);
        for (var n = 2; n <= run.length; n++) {
          var p = run.slice(0, n), t = tally[p] || (tally[p] = { all: 0, by: Object.create(null) });
          t.all++;
          t.by[it.b] = (t.by[it.b] || 0) + 1;
        }
      });
      var found = [];
      Object.keys(tally).forEach(function (p) {
        var t = tally[p];
        Object.keys(t.by).forEach(function (b) {
          if (t.by[b] / t.all >= 0.95 && t.by[b] >= Math.max(4, 0.15 * size[b])) found.push([p, +b]);
        });
      });
      // Letters that are the start of a real word ("tek" -> tekno, "sk" -> skid) are left to the normal typing
      // suggestions, so a prefix only takes over when no ordinary word starts with it.
      // The exception: a prefix that is just the start of the brand's own name (muge -> Mugen) is fine.
      var startsWord = Object.create(null);
      Object.keys(self.post).forEach(function (w) {
        if (!/^[a-z]{3,}$/.test(w)) return;
        for (var n = 2; n < Math.min(w.length, 6); n++) (startsWord[w.slice(0, n)] = startsWord[w.slice(0, n)] || []).push(w);
      });
      found.sort(function (x, y) { return x[0].length - y[0].length; });
      found.forEach(function (f) {
        var p = f[0], b = f[1], post = self.post[p];
        var own = brandTokCache[b] || [];
        if (startsWord[p] && startsWord[p].some(function (w) { return own.indexOf(w) < 0 && own.indexOf(stem(w)) < 0; })) return;
        if (post) { // already a word somewhere: only fine if it only appears on this brand's own products
          for (var d in post) if (self.items[+d].b !== b) return;
        }
        // A narrower sub-line of a brand that already has a shorter prefix adds nothing (lfre when lfr is there).
        for (var n = 2; n < p.length; n++) {
          var q = p.slice(0, n);
          if (self.brandCodes[q] === b && tally[p].by[b] < 0.9 * tally[q].by[b]) return;
        }
        self.brandCodes[p] = b;
      });
      self.items.forEach(function (it, doc) {
        if (it.b == null) return;
        Object.keys(self.brandCodes).forEach(function (p) { if (self.brandCodes[p] === it.b) add(p, doc, FIELD.BRAND); });
      });
    })();

    this.N = N;
    this.vocab = Object.keys(this.post).sort();
    // Versions as shoppers type them, without the platform: 84.1 is the b84.1 kits (b84.1, b84.1d), 410.3 is sct410.3 and et410.3,
    // 74.2d is b74.2d. Kept apart from the word list so it never changes what a plain number matches.
    this.ver = Object.create(null);
    this.vocab.forEach(function (t) {
      var vm = t.match(/^[a-z]{1,4}(\d+\.\d+)([a-z]{0,2})$/);
      if (!vm) return;
      (self.ver[vm[1]] = self.ver[vm[1]] || []).push(t);
      if (vm[2]) (self.ver[vm[1] + vm[2]] = self.ver[vm[1] + vm[2]] || []).push(t);
    });
    this.alphaVocab = this.vocab.filter(function (t) { return /^[a-z]{3,}$/.test(t); });
    this.setup(data.cfg || {});
  }

  // A search's identity for pins and shortcuts: same words in any order, plurals and filler words ignored.
  function qkey(s) {
    var seen = {}, out = [];
    textTokens(s).forEach(function (t) { if (!STOP[t] && !seen[t]) { seen[t] = 1; out.push(t); } });
    return out.sort().join(' ');
  }
  function words(s) { return rawTokens(prep(s)).join(' '); }

  // Settings from the Google Sheet: synonyms, popular searches, pinned results, shortcuts.
  Engine.prototype.setup = function (cfg) {
    var self = this;
    this.syn = Object.create(null);
    Object.keys(SYN).forEach(function (k) { self.syn[k] = SYN[k].slice(); });
    this.rewrites = [];
    (cfg.syn || []).forEach(function (group) {
      var list = (group || []).map(words).filter(Boolean);
      if (list.length < 2) return;
      var main = list[0];
      // Phrases ("speed control") are rewritten to the first entry; single words match each other both ways.
      list.forEach(function (w, i) {
        if (i && w !== main && (w.indexOf(' ') >= 0 || main.indexOf(' ') >= 0)) self.rewrites.push({ from: ' ' + w + ' ', to: ' ' + main + ' ' });
      });
      var singles = list.filter(function (w) { return w.indexOf(' ') < 0; });
      singles.forEach(function (w) {
        var k = stem(w), arr = self.syn[k] || (self.syn[k] = []);
        singles.forEach(function (o) { if (stem(o) !== k && arr.indexOf(o) < 0) arr.push(o); });
      });
    });
    this.rewrites.sort(function (a, b) { return b.from.length - a.from.length; });
    this.pins = Object.create(null);
    (cfg.pin || []).forEach(function (p) {
      var docs = [];
      (p.s || []).forEach(function (sku) {
        (self.skuExact[compact(sku)] || []).forEach(function (d) { if (docs.indexOf(d) < 0) docs.push(d); });
      });
      if (docs.length) (p.q || []).forEach(function (q) { var k = qkey(q); if (k) self.pins[k] = docs; });
    });
    this.go = Object.create(null);
    (cfg.go || []).forEach(function (g) {
      if (g && g.u) (g.q || []).forEach(function (q) { var k = qkey(q); if (k) self.go[k] = { u: g.u, t: g.t || '' }; });
    });
    this.popular = (cfg.pop || []).filter(Boolean);
    this.logUrl = (cfg && cfg.log) || '';
  };

  Engine.prototype.rewrite = function (q) {
    if (!this.rewrites.length) return q;
    var s = ' ' + words(q) + ' ', before = s;
    this.rewrites.forEach(function (r) { s = s.split(r.from).join(r.to); });
    return s === before ? q : s.trim();
  };

  Engine.prototype.shortcut = function (q) { return this.go[qkey(q)] || null; };

  Engine.prototype.idf = function (tok) {
    return 1 + Math.log(this.N / (1 + (this.df[tok] || 0)));
  };

  Engine.prototype.prefixMatches = function (pre, limit) {
    var v = this.vocab, lo = 0, hi = v.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (v[mid] < pre) lo = mid + 1; else hi = mid; }
    var out = [];
    for (var i = lo; i < v.length && v[i].lastIndexOf(pre, 0) === 0; i++) {
      if (v[i] !== pre) out.push(v[i]);
    }
    var df = this.df;
    if (out.length > limit) out.sort(function (a, b) { return df[b] - df[a]; }).length = limit;
    return out;
  };

  Engine.prototype.fuzzy = function (t) {
    var max = t.length >= 8 ? 2 : (t.length >= 4 ? 1 : 0);
    if (!max) return [];
    var cands = [], df = this.df;
    for (var i = 0; i < this.alphaVocab.length; i++) {
      var w = this.alphaVocab[i];
      if (w === t) continue;
      // A real word with up to two stray letters on the end ("agamann" = agama) or one in front ("lpipe" = pipe).
      var lim = max;
      if (w.length >= 4 && t.length > w.length && ((t.length - w.length <= 2 && t.lastIndexOf(w, 0) === 0) || (t.length - w.length === 1 && t.slice(1) === w))) lim = Math.max(max, t.length - w.length);
      if (Math.abs(w.length - t.length) > lim) continue;
      if (w[0] !== t[0] && lim < 2 && w[1] !== t[1] && t.slice(1) !== w && !(w[0] === t[1] && w[1] === t[0])) continue; // cheap first-letter guard (first two letters swapped still passes)
      var d = damerau(t, w, lim);
      if (d <= lim) cands.push({ tok: w, d: d });
    }
    cands.sort(function (a, b) { return a.d - b.d || df[b.tok] - df[a.tok]; });
    return cands.slice(0, 4);
  };

  // Build candidate tokens for one query word.
  Engine.prototype.candidates = function (raw, isLast, typing) {
    var s = stem(raw), df = this.df, out = [], seen = {};
    var self = this;
    function push(tok, q, kind) { if (df[tok] && !seen[tok]) { seen[tok] = 1; out.push({ tok: tok, q: q, kind: kind }); } }
    push(s, 1, 'exact');
    if (s !== raw) push(raw, 1, 'exact');
    (this.syn[s] || []).forEach(function (x) { push(stem(x), 0.9, 'syn'); });
    var hasDigit = /\d/.test(s);
    var exact = out.length > 0;
    (this.ver[s] || []).forEach(function (x) { push(x, 0.9, 'version'); });
    // Part numbers also match their variants: tkr5070 -> tkr5070a, tkr5070hd.
    var partLike = hasDigit && /[a-z]/.test(s) && s.length >= 5;
    // A brand's part-number prefix (tkr) shows the brand, not an arbitrary handful of its part numbers.
    var isCode = this.brandCodes[s] !== undefined && exact;
    if (!isCode && ((isLast && typing && s.length >= 1) || (!exact && s.length >= 3) || partLike)) {
      var limit = hasDigit ? 400 : 60;
      var typingLast = (isLast && typing) || partLike;
      var nWord = 0, nSku = 0;
      this.prefixMatches(raw, typingLast ? 900 : 900).forEach(function (t) {
        var isSku = !!self.skuExact[t];
        if (!hasDigit && !typingLast && /\d/.test(t) && !isSku) return;
        if (isSku) { if (nSku++ >= 900) return; }
        else if (nWord++ >= limit) return;
        push(t, typingLast ? 0.85 : 0.7, 'prefix');
      });
    }
    var fuzzyUsed = null;
    if (!exact && !hasDigit && s.length >= 4 && out.length < 3 && !(arguments[3] && arguments[3].noFuzzy)) {
      var fz = this.fuzzy(s);
      if (fz.length) {
        // Prefer the common word: "shok" means shock far more often than shoe.
        fz.sort(function (a, b) { return a.d - b.d || df[b.tok] - df[a.tok]; });
        var topDf = df[fz[0].tok];
        fz.forEach(function (c, i) {
          var base = c.d === 1 ? 0.78 : 0.6;
          var q = i === 0 ? base : Math.max(0.12, base * Math.sqrt(df[c.tok] / topDf) * 0.8);
          push(c.tok, q, 'fuzzy');
        });
        fuzzyUsed = fz[0].tok;
      }
    }
    // Synonyms and spelling fixes never count for more than the word the customer meant.
    var ref = exact ? out[0] : (fuzzyUsed ? { tok: fuzzyUsed } : null);
    if (ref) {
      var cap = this.idf(ref.tok);
      // Longer words that merely start with what was typed (eb48 -> eb48.3) never outrank the exact word.
      out.forEach(function (c) { if (c.kind === 'syn' || c.kind === 'fuzzy' || c.kind === 'version' || (exact && c.kind === 'prefix')) c.cap = cap; });
    }
    return { cands: out, exact: exact, fuzzy: fuzzyUsed, stemmed: s, self: self };
  };

  // A part number whose letters were mistyped (acs91803 for asc91803, as91803 or tk5070): the letters are one step off
  // letters real part numbers start with, and the corrected number is a real part number or the start of one.
  // Nothing changes when the typed text is already a word or the start of a part number, or when two prefixes fit.
  Engine.prototype.fixPartPrefix = function (letters, rest) {
    var whole = letters + rest;
    if (this.skuRuns[letters] || this.df[stem(whole)] || this.skuExact[whole] || this.prefixMatches(whole, 1).length) return null;
    var hit = [], exact = [];
    for (var run in this.skuRuns) {
      if (run === letters || Math.abs(run.length - letters.length) > 1 || damerau(letters, run, 1) > 1) continue;
      var full = run + rest;
      if (this.skuExact[full]) exact.push(run);
      else if (rest.length >= 3 && this.prefixMatches(full, 1).length) hit.push(run);
    }
    if (exact.length === 1) return exact[0];
    return !exact.length && hit.length === 1 ? hit[0] : null;
  };

  Engine.prototype.parse = function (q, typing) {
    var P = prep(q);
    var raws = [];
    rawTokens(P).forEach(function (t) {
      if (t.indexOf('/') >= 0 && !/^1\/\d+$/.test(t)) t.split('/').forEach(function (p) { if (p) raws.push(p); });
      else raws.push(t);
    });
    var endsWithSpace = /\s$/.test(String(q));
    // Platform and version typed run together: nt482.2 -> nt48 2.2, sct4102.0 -> sct410 2.0
    var self0 = this;
    raws = raws.reduce(function (acc, t) {
      // A dot between two words (pit.mat) is a space; part numbers with dots between digits (1.9) are left alone.
      if (/[a-z]\.[a-z]/.test(t) && !self0.df[stem(t)]) { t.split('.').forEach(function (p) { if (p) acc.push(p); }); return acc; }
      var m = !self0.df[stem(t)] && t.match(/^([a-z]{2,4}(?:48|410))(\d\.\d+)$/);
      if (m) acc.push(m[1], m[2]); else acc.push(t);
      return acc;
    }, []);
    // Letters mistyped at the front of a part number: acs91803 / acs 91803 -> asc91803.
    var partFixed = {};
    raws = (function () {
      var out = [];
      for (var pi = 0; pi < raws.length; pi++) {
        var pt = raws[pi], pm = pt.match(/^([a-z]{2,5})(\d[a-z0-9.\-]*)$/), pair = false;
        if (!pm && /^[a-z]{2,4}$/.test(pt) && raws[pi + 1] && /^\d[a-z0-9.\-]*$/.test(raws[pi + 1])) { pm = [pt + raws[pi + 1], pt, raws[pi + 1]]; pair = true; }
        var run = pm ? self0.fixPartPrefix(pm[1], pm[2]) : null;
        if (run) { var fx = run + pm[2]; partFixed[fx] = true; out.push(fx); if (pair) pi++; }
        else out.push(pt);
      }
      return out;
    })();
    var kept = raws.filter(function (t) { return !STOP[t]; });
    if (kept.length > 1) kept = kept.filter(function (t) { return t !== 'rc'; });
    if (!kept.length) kept = raws;
    var self = this, terms = [];
    kept.forEach(function (raw, i) {
      var isLast = i === kept.length - 1 && !endsWithSpace;
      var alts = [];
      var hy = raw.indexOf('-') >= 0 ? raw.replace(/-/g, '') : null;
      // split run-together words first: hingepin -> hinge pin
      var best = null;
      if (!self.df[stem(raw)] && /^[a-z]{6,}$/.test(raw)) {
        for (var k = 3; k <= raw.length - 3; k++) {
          var a = raw.slice(0, k), b = stem(raw.slice(k));
          if (self.df[a] && self.df[b]) {
            var sc = Math.min(self.df[a], self.df[b]);
            if (!best || sc > best.sc) best = { a: a, b: b, sc: sc, label: raw.slice(0, k) + ' ' + raw.slice(k) };
          }
        }
      }
      if (best) {
        var pa = self.post[best.a], pb = self.post[best.b], both = false;
        if (pa && pb) for (var dd in pa) { if (pb[dd]) { both = true; break; } }
        if (!both) best = null;
      }
      var info = self.candidates(hy && self.df[hy] ? hy : raw, isLast, typing, { noFuzzy: !!best });
      if (info.cands.length) alts.push([info.cands]);
      if (best) alts.unshift([[{ tok: best.a, q: 0.95, kind: 'split' }], [{ tok: best.b, q: 0.95, kind: 'split' }]]);
      if (hy && !self.df[hy]) {
        var parts = raw.split('-').filter(Boolean);
        var sub = parts.map(function (p) { return self.candidates(p, false, false).cands; });
        if (sub.every(function (c) { return c.length; })) alts.push(sub);
      }
      terms.push({ raw: raw, alts: alts, exact: info.exact || !!best, fuzzy: info.fuzzy, stemmed: info.stemmed, split: best ? best.label : null, partFixed: !!partFixed[raw] });
    });
    // join neighbours that exist as one word: hobby wing -> hobbywing, tkr 5070 -> tkr5070
    for (var i = 0; i < terms.length - 1; i++) {
      var j = terms[i].raw + terms[i + 1].raw;
      if (!self.df[j] && !self.df[stem(j)] && j.indexOf('-') >= 0) j = j.replace(/-/g, ''); // f 85047-43 -> f8504743
      if (self.df[j] || self.df[stem(j)]) {
        var tok = self.df[j] ? j : stem(j);
        var crossed = [];
        if (!self.skuExact[tok]) {
          // The words matched separately still count, but less than the one word they spell together (red line: redline beats Pro-Line paint in red).
          var soft = function (sub) { return sub.map(function (c) { return { tok: c.tok, q: c.q * 0.35, kind: c.kind, cap: c.cap }; }); };
          terms[i].alts.forEach(function (A) {
            terms[i + 1].alts.forEach(function (B) { crossed.push(A.concat(B).map(soft)); });
          });
        }
        terms.splice(i, 2, {
          raw: terms[i].raw + ' ' + terms[i + 1].raw,
          alts: [[[{ tok: tok, q: 1, kind: 'join' }]]].concat(crossed),
          exact: true, fuzzy: null, stemmed: tok
        });
      }
    }
    return { P: P, terms: terms };
  };

  Engine.prototype.scoreTerm = function (term) {
    var self = this, best = new Map();
    term.alts.forEach(function (alt) {
      var acc = null;
      alt.forEach(function (sub) {
        var m = new Map();
        sub.forEach(function (c) {
          var p = self.post[c.tok];
          if (!p) return;
          var idf = self.idf(c.tok);
          if (c.cap && c.cap < idf) idf = c.cap;
          for (var d in p) {
            var sc = c.q * fieldWeight(p[d]) * idf;
            var di = +d;
            var cur = m.get(di);
            if (cur === undefined || sc > cur.s) m.set(di, { s: sc, mask: p[d] });
          }
        });
        if (acc === null) acc = m;
        else {
          var next = new Map();
          acc.forEach(function (v, d) { var o = m.get(d); if (o) next.set(d, { s: v.s + o.s, mask: v.mask & o.mask }); });
          acc = next;
        }
      });
      if (acc) acc.forEach(function (v, d) {
        var cur = best.get(d);
        if (!cur || v.s > cur.s) best.set(d, v);
      });
    });
    return best;
  };

  // Letters and numbers typed run together (pt550, 550cst) when nothing matches as typed: try them apart (pt 550).
  // Only taken when every word then matches, so nonsense does not turn into loose partial results.
  Engine.prototype.search = function (q, opts) {
    var res = this.searchOnce(q, opts);
    if (res.hits.length || !q) return res;
    var sq = String(q).replace(/([a-z])(?=\d)|(\d)(?=[a-z])/gi, '$1$2 ').replace(/\s+/g, ' ').trim();
    if (sq.toLowerCase() === String(q).trim().toLowerCase()) return res;
    // A number and a word typed together (1800se): the number is often a spec that is not in the product name (1800KV) and the
    // word is the model (Fusion SE). When the number matches nothing but the word matches on its own, show the word's products
    // and say what did not match. Exact words only, so a short word does not turn into a pile of loose prefix matches.
    var exactOpts = {};
    for (var key in opts) exactOpts[key] = opts[key];
    exactOpts.typing = false;
    var r3 = this.searchOnce(sq, exactOpts);
    if (r3.partial && r3.hits.length && r3.hits.length <= 60) {
      var numTerms = [], wordTerms = [];
      r3.terms.forEach(function (t) { (/^\d+$/.test(t.raw) ? numTerms : wordTerms).push(t); });
      if (numTerms.length && wordTerms.length && numTerms.every(function (t) { return !t.exact; }) && wordTerms.every(function (t) { return t.exact && t.raw.length >= 2; })) {
        var used = wordTerms.map(function (t) { return t.raw; });
        // The word has to be in the product's name (not only in its extra search text), so a stray match does not tag along.
        r3.hits = r3.hits.filter(function (it) {
          return used.every(function (w) { return it._name.indexOf(' ' + w + ' ') >= 0 || it._name.indexOf(' ' + w + 's ') >= 0; });
        });
        if (r3.hits.length) {
          r3.q = q; r3.go = res.go;
          r3.dropped = numTerms.map(function (t) { return t.raw; });
          r3.usedWords = used;
          return r3;
        }
      }
    }
    var r2 = this.searchOnce(sq, opts);
    if (!r2.hits.length || r2.partial) return res;
    r2.q = q; r2.go = res.go; r2.corrected = sq.toLowerCase();
    return r2;
  };

  Engine.prototype.searchOnce = function (q, opts) {
    opts = opts || {};
    var res = { q: q, hits: [], exactSku: null, corrected: null, partial: false, terms: [] };
    var cq = compact(q);
    if (!cq) return res;
    var key = qkey(q);
    res.go = this.go[key] || null;
    var pq = this.rewrite(q);
    var parsed = this.parse(pq, !!opts.typing);
    var terms = parsed.terms;
    res.terms = terms;
    if (!terms.length) return res;
    var self = this;
    var maps = terms.map(function (t) { return self.scoreTerm(t); });

    var scores = new Map();
    var order = maps.map(function (m, i) { return i; }).sort(function (a, b) { return maps[a].size - maps[b].size; });
    if (maps[order[0]].size) {
      maps[order[0]].forEach(function (v, d) { scores.set(d, { s: v.s, nameAll: !!(v.mask & FIELD.NAME), matched: 1 }); });
      for (var k = 1; k < order.length; k++) {
        var m = maps[order[k]], next = new Map();
        scores.forEach(function (v, d) {
          var o = m.get(d);
          if (o) next.set(d, { s: v.s + o.s, nameAll: v.nameAll && !!(o.mask & FIELD.NAME), matched: v.matched + 1 });
        });
        scores = next;
      }
    }

    if (!scores.size && terms.length > 1) {
      // Close matches: most of the words match.
      res.partial = true;
      var need = Math.max(1, terms.length - 1);
      // Keep the most specific word ("skid" in "eb48 2.2 skid plate"); only vaguer words may be dropped.
      var weights = terms.map(function (t) {
        var w = 0;
        t.alts.forEach(function (alt) { alt.forEach(function (sub) { sub.forEach(function (c) {
          if (!self.df[c.tok]) return;
          var x = self.idf(c.tok); if (c.cap && c.cap < x) x = c.cap; if (x > w) w = x;
        }); }); });
        return w;
      });
      // Prefer a real word over a number or spec ("gens ace 2300" keeps "gens", not "2300").
      var wordy = terms.map(function (t, i) { return weights[i] > 0 && /^[a-z]+$/.test(t.stemmed || t.raw); });
      var anyWord = wordy.some(Boolean);
      var must = -1;
      weights.forEach(function (w, i) { if ((!anyWord || wordy[i]) && (must < 0 || w > weights[must])) must = i; });
      if (must < 0) must = 0;
      var tally = new Map();
      maps.forEach(function (m, i) {
        m.forEach(function (v, d) {
          var t = tally.get(d) || { s: 0, matched: 0, nameAll: true, bits: 0 };
          t.s += v.s; t.matched++; t.nameAll = t.nameAll && !!(v.mask & FIELD.NAME); t.bits |= (1 << i);
          tally.set(d, t);
        });
      });
      tally.forEach(function (v, d) { if (v.matched >= need && (v.bits & (1 << must))) scores.set(d, v); });
    }

    // A full part number typed with its dots in it (vrp4h1.9v3tek) is an exact match even when its words do not index that way.
    if (!scores.size && this.skuExact[cq]) this.skuExact[cq].forEach(function (d) { scores.set(d, { s: 1, nameAll: false, matched: terms.length }); });

    // Auto-correct notice when a word only matched through a spelling fix.
    var fixed = false;
    var corr = terms.map(function (t) {
      if (t.split) { fixed = true; return t.split; }
      if (t.partFixed) { fixed = true; return String(t.raw).toUpperCase(); }
      if (!t.exact && t.fuzzy && !/\d/.test(t.raw)) { fixed = true; return self.surface[t.fuzzy] || t.fuzzy; }
      return t.raw;
    });
    if (fixed && scores.size) res.corrected = corr.join(' ');

    var exactDocs = this.skuExact[cq] || [];
    var qn = parsed.P.replace(/[^a-z0-9.\/]+/g, ' ').replace(/\brc\b/g, ' ').replace(/\s+/g, ' ').trim();
    var kitIntent = /\bkits?\b/.test(qn);
    // Two or more words that together spell one word in the catalog (red line = redline, hobby wing = hobbywing).
    var joinedWord = null;
    if (/^[a-z ]+$/.test(qn) && qn.indexOf(' ') > 0) {
      var jw = qn.replace(/ /g, '');
      if (jw.length >= 5 && (this.df[jw] || this.df[stem(jw)]) && !this.skuExact[jw]) joinedWord = jw;
    }
    // A brand's prefix lists the brand: cars and kits first, then in stock, then newest. No bonus for names that merely mention the prefix.
    var codeQuery = terms.length === 1 && this.brandCodes[cq] !== undefined;
    var items = this.items;
    var hits = [];
    scores.forEach(function (v, d) {
      var it = items[d];
      var s = v.s;
      if (v.nameAll) s *= 1.25;
      if (!codeQuery && qn.length > 2 && it._name.indexOf(' ' + qn) >= 0) s += 25 + (it._name.lastIndexOf(' ' + qn, 0) === 0 ? 10 : 0);
      else if (joinedWord && it._name.indexOf(' ' + joinedWord) >= 0) s += 25; // "red line" is the one word redline: parts named that rank with exact phrases
      if (kitIntent && (it.f & 1)) s += 60;
      else if ((it.f & 1) && v.nameAll) s += 70;
      else if (it.f & 1) s += 3;
      s *= it.q > 0 ? 1.08 : 0.94;
      if (v.matched && terms.length > 1 && v.matched < terms.length) s *= 0.6;
      if (exactDocs.indexOf(d) >= 0) s += 100000;
      hits.push({ it: it, s: s });
    });
    hits.sort(function (a, b) {
      return (b.s - a.s) || ((b.it.f & 1) - (a.it.f & 1)) || ((b.it.q > 0) - (a.it.q > 0)) || ((b.it.d || 0) - (a.it.d || 0)) || (a.it.n < b.it.n ? -1 : 1);
    });
    res.hits = hits.map(function (h) { return h.it; });

    // Pinned results from the settings sheet go first, in the order listed.
    var pin = this.pins[key] || (pq !== q && this.pins[qkey(pq)]);
    if (pin) {
      var pinned = pin.map(function (d) { return items[d]; });
      res.hits = pinned.concat(res.hits.filter(function (it) { return pinned.indexOf(it) < 0; }));
      res.pinned = pinned.length;
    }

    // Words that matched nothing at all (tamiya in "tamiya falcon"), so the notice can name them.
    if (res.partial) {
      var gone = [], kept = [];
      terms.forEach(function (t, i) { (maps[i].size ? kept : gone).push(t.raw); });
      if (gone.length && kept.length) { res.dropped = gone.slice(0, 3); res.usedWords = kept.slice(0, 4); }
    }
    // The whole search is one brand's part-number prefix.
    if (terms.length === 1 && this.brandCodes[cq] !== undefined && res.hits.length) {
      res.brandCode = { code: cq.toUpperCase(), brand: this.brands[this.brandCodes[cq]], isPrefix: !!this.skuRuns[cq] };
    }

    // "ag" then Enter: a short single word with no match is treated as a start-of-word, like it is while typing.
    if (!res.hits.length && !opts.typing && terms.length === 1 && cq.length >= 2 && !res.go) {
      var again = this.searchOnce(q, { typing: true });
      if (again.hits.length) return again;
    }

    var ex = this.skuExact[cq];
    if (ex && ex.length === 1) res.exactSku = items[ex[0]];
    else if (!ex && this.optExact[cq] && this.optExact[cq].core && res.hits.length && res.hits[0] === items[this.optExact[cq].doc]) res.exactSku = items[this.optExact[cq].doc];
    // The part number of one drop-down choice: say which choice it is and whether that choice is in stock.
    var oe = this.optExact[cq];
    if (oe && res.exactSku === items[oe.doc]) res.option = { it: items[oe.doc], s: oe.o.s, n: oe.o.n, q: oe.o.q };
    return res;
  };

  // Words in a product name that the query matched, for highlighting.
  Engine.prototype.matchSet = function (res) {
    var set = { exact: Object.create(null), prefix: [] };
    (res.terms || []).forEach(function (t) {
      t.alts.forEach(function (alt) {
        alt.forEach(function (sub) {
          sub.forEach(function (c) {
            set.exact[c.tok] = 1;
          });
        });
      });
      if (t.raw && !/\s/.test(t.raw)) set.prefix.push(stem(t.raw));
    });
    return set;
  };

  /* =====================================================================
   * 3. HELPERS
   * ===================================================================== */

  var CFG = {};
  var DEFAULTS = {
    indexUrl: '',
    inputSelector: '#searchlight, input[name="k"]',
    resultsPath: '/search.html',
    queryParam: 'k',
    resultsMount: '#frcs-results',
    spa: false,
    phone: '708-737-7615',
    hours: 'M–F 8am–5pm CST',
    contactUrl: '/contact-us.html',
    popular: ['Tekno', 'EB48 2.2', 'NB48 2.2', 'EB410', 'Bearings', 'Servo', 'Hobbywing', 'Mugen', 'B7', 'Gens Ace'],
    perPage: 24,
    dropdownMax: 7,
    mobileBreakpoint: 768,
    fonts: false,
    logUrl: ''
  };

  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    n = Number(n) || 0;
    return '$' + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function isMobile() { return root.matchMedia && root.matchMedia('(max-width: ' + (CFG.mobileBreakpoint - 1) + 'px)').matches; }
  function track(name, params) {
    try {
      params = params || {};
      if (params.search_term != null) params.search_term = redact(params.search_term, 80);
      if (typeof root.gtag === 'function') root.gtag('event', name, params);
    } catch (e) { }
  }

  // What customers searched, without delaying the search itself.
  var logMemo = { last: '', timer: 0 };
  function countInStock(hits) {
    var n = 0;
    (hits || []).forEach(function (it) { if (it && it.q > 0) n++; });
    return n;
  }
  // Customers sometimes type an email, phone or order number into a search box. Never log those as typed.
  function redact(s, max) {
    s = String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim();
    s = s.replace(/[^\s@]+@[^\s@]+/g, '[email]');
    s = s.replace(/\+?\(?\d[\d\s().\-\/]{7,}\d/g, function (m) { return m.replace(/\D/g, '').length >= 10 ? '[number]' : m; });
    return s.slice(0, max || 80);
  }
  var GA_LOG_EVENT = { dropdown: 'search_typed', sheet: 'search_typed', waiting_list: 'waiting_list_click' };
  // The owner's own browsers are kept out of the search log: open the store once with ?frcs_owner=1 (?frcs_owner=0 undoes it).
  function isOwner() {
    try { return root.localStorage.getItem('frcs-owner') === '1'; } catch (e) { return false; }
  }
  function readOwnerFlag() {
    try {
      var m = String(root.location && root.location.search || '').match(/[?&]frcs_owner=(1|0)\b/);
      if (m) root.localStorage.setItem('frcs-owner', m[1]);
    } catch (e) { }
  }
  function commitLog(q, total, inStock, source, detail) {
    try {
      if (isOwner()) return;
      q = redact(q, 80);
      if (!q) return;
      if (total == null) {
        if (!engine) return;
        var found = engine.search(q);
        total = found.hits.length;
        inStock = countInStock(found.hits);
      }
      detail = redact(detail || '', 60);
      var key = q.toLowerCase() + '\n' + source + '\n' + (source === 'results' || source === 'dropdown' || source === 'sheet' ? '' : String(detail));
      if (key === logMemo.last) return;
      logMemo.last = key;
      // Real searches are already counted once as "search" when submitted; these get their own names.
      if (GA_LOG_EVENT[source]) track(GA_LOG_EVENT[source], { search_term: q, search_results: total, search_in_stock: inStock, search_source: source });
      var url = CFG.logUrl || (engine && engine.logUrl) || '';
      if (!url) return;
      var body = JSON.stringify({ ts: new Date().toISOString(), q: q, total: total, inStock: inStock, source: source, detail: detail });
      var sent = false;
      try {
        if (root.navigator && root.navigator.sendBeacon) {
          sent = root.navigator.sendBeacon(url, new Blob([body], { type: 'text/plain;charset=UTF-8' }));
        }
      } catch (e) { sent = false; }
      if (!sent && root.fetch) {
        root.fetch(url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: body, keepalive: true }).catch(function () {});
      }
    } catch (e) { }
  }
  function queueTypedLog(raw) {
    var q = String(raw || '').trim();
    clearTimeout(logMemo.timer);
    if (q.length === 0) { logMemo.last = ''; return; }
    if (q.length < 2) return;
    logMemo.timer = setTimeout(function () {
      var now = activeInput ? String(activeInput.value || '').trim() : q;
      if (now.length > q.length && now.toLowerCase().indexOf(q.toLowerCase()) === 0) return;
      if (!engine) return;
      var res = engine.search(q, { typing: true }); // the same results the shopper saw while typing
      commitLog(q, res.hits.length, countInStock(res.hits), (sheet && !sheet.hidden) ? 'sheet' : 'dropdown', '');
    }, 1200);
  }
  function store(key, val) {
    try {
      if (val === undefined) { var v = root.localStorage.getItem(key); return v ? JSON.parse(v) : null; }
      root.localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
  }
  function debounce(fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; }

  function isSale(it) { return !!(it.o && it.x > 0 && it.x < it.p); }
  function finalPrice(it) { return isSale(it) ? it.x : it.p; }
  // On sale: compare against the regular price. Otherwise show the retail price, if higher.
  function compareAt(it) {
    var ref = isSale(it) ? it.p : (it.r || 0);
    return ref > finalPrice(it) + 0.004 ? ref : 0;
  }
  function savePct(it) { return isSale(it) ? Math.round((1 - it.x / it.p) * 100) : 0; }
  function imgUrl(it) {
    var i = it.t || it.i;
    if (!i) return '';
    if (/^https?:|^\/\//.test(i)) return i;
    return '/' + String(i).replace(/^\/+/, '');
  }
  function productUrl(it) {
    var u = it.u || '';
    if (/^https?:|^\/\//.test(u)) return u;
    return '/' + u.replace(/^\/+/, '');
  }
  function bigImgUrl(it) {
    var i = it.i || it.t;
    if (!i) return '';
    if (/^https?:|^\/\//.test(i)) return i;
    return '/' + String(i).replace(/^\/+/, '');
  }
  function resultsUrl(q, extra) {
    var u = CFG.resultsPath + '?' + CFG.queryParam + '=' + encodeURIComponent(q);
    if (extra) u += '&' + extra;
    return u;
  }

  var ICON = {
    cart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2.2l2.1 10.2a1.6 1.6 0 0 0 1.6 1.3h8.4a1.6 1.6 0 0 0 1.6-1.2L20.6 8H6.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9.5" cy="19.5" r="1.5" fill="currentColor"/><circle cx="17" cy="19.5" r="1.5" fill="currentColor"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z" fill="currentColor"/></svg>',
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 3h3l1.6 4.3-2.2 1.4a11 11 0 0 0 6.3 6.3l1.4-2.2L21 14.4v3A2.6 2.6 0 0 1 18.4 20 15.4 15.4 0 0 1 4 5.6 2.6 2.6 0 0 1 6.6 3z" fill="currentColor"/></svg>',
    filter: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>',
    minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  /* =====================================================================
   * 4. SHARED RENDER PIECES
   * ===================================================================== */

  var engine = null;
  var loading = null;

  function highlight(name, ms) {
    if (!ms) return esc(name);
    return String(name).split(/([A-Za-z0-9][A-Za-z0-9.\-]*)/).map(function (part, i) {
      if (i % 2 === 0) return esc(part);
      var low = deaccent(part.toLowerCase());
      var st = stem(low.replace(/[.\-]+$/, ''));
      var hit = ms.exact[st] || ms.exact[low] || ms.prefix.some(function (p) { return p.length >= 2 && st.lastIndexOf(p, 0) === 0; });
      return hit ? '<mark>' + esc(part) + '</mark>' : esc(part);
    }).join('');
  }

  function stockHtml(it, cls) {
    var on = inStock(it);
    return '<span class="' + cls + ' ' + (on ? 'is-in' : 'is-out') + '">' + (on ? 'In Stock.' : 'Out of Stock.') + '</span>';
  }

  function inStock(it) { return !!(it && it.q > 0); }

  // Out-of-stock products go to the product page, where Shift4Shop's waiting-list button lives.
  // Same <button> as Add To Cart so the theme's link styles don't change the type.
  var WAIT_LABEL = 'Waiting List';

  function rowCartHtml(it, i) {
    if (!inStock(it)) {
      return '<button type="button" class="frcs-row-cart" data-wait="' + i + '" aria-label="Waiting list for ' + esc(it.n) + '">' +
        '<span class="frcs-cart-txt">' + esc(WAIT_LABEL) + '</span><span class="frcs-cart-busy">Adding\u2026</span><span class="frcs-cart-done">' + ICON.check + 'Added</span></button>';
    }
    return '<button type="button" class="frcs-row-cart" data-rowcart="' + i + '" aria-label="Add ' + esc(it.n) + ' to cart">' +
      '<span class="frcs-cart-txt">' + ICON.cart + 'Add to cart</span><span class="frcs-cart-busy">Adding\u2026</span><span class="frcs-cart-done">' + doneHtml(it) + '</span></button>';
  }

  function cardCartHtml(it) {
    if (!inStock(it)) {
      return '<button type="button" class="frcs-cart" data-wait-card="' + it._i + '" aria-label="Waiting list for ' + esc(it.n) + '">' +
        '<span class="frcs-cart-txt">' + esc(WAIT_LABEL) + '</span><span class="frcs-cart-busy">Adding\u2026</span><span class="frcs-cart-done">' + ICON.check + 'Added</span></button>';
    }
    return '<button type="button" class="frcs-cart" data-cart="' + it._i + '" aria-label="Add ' + esc(it.n) + ' to cart">' +
      '<span class="frcs-cart-txt">Add To Cart</span><span class="frcs-cart-busy">Adding\u2026</span><span class="frcs-cart-done">' + doneHtml(it) + '</span></button>';
  }

  // Same as the store's own cards: one price, and on sale the red price with the regular price crossed out.
  function priceHtml(it, cls) {
    var sale = isSale(it), pct = savePct(it);
    var h = '<span class="' + cls + (sale ? ' is-sale' : '') + '"><b>' + money(finalPrice(it)) + '</b>';
    if (sale) h += '<s>' + money(it.p) + '</s>' + (pct >= 3 ? '<em>Save ' + pct + '%</em>' : '');
    return h + '</span>';
  }

  // Add To Cart, done the same way as the store's category pages (theme functions get_product / add_to_cart).
  root.FRCS_added = function (el, data) {
    if (typeof root.addcart_callback === 'function') { try { root.addcart_callback(el, data); return; } catch (e) { } }
    el.classList.add('ajaxcart-complete');
    setTimeout(function () { el.classList.remove('ajaxcart-complete'); }, 1200);
  };
  function addToCart(it, card) {
    if (!it || !card) return;
    // q <= 0 never reaches Shift4Shop's inventory check (that check sends shoppers to the out-of-stock page).
    if (!inStock(it)) { root.location.href = productUrl(it); return; }
    if (typeof root.get_product !== 'function' || !root.jQuery) { root.location.href = productUrl(it); return; }
    if (card.classList.contains('ajaxcart-loading')) return;
    card.classList.remove('ajaxcart-complete');
    card.classList.add('ajaxcart-loading');
    track('add_to_cart', { currency: 'USD', value: finalPrice(it), items: [{ item_id: it.s || String(it.c), item_name: it.n, price: finalPrice(it), quantity: 1 }] });
    setTimeout(function () {
      var t = null;
      try { t = root.get_product(it.c, 0); } catch (e) { }
      if (!t) { root.location.href = productUrl(it); return; }
      var link = t.ProductLink ? (/^https?:\/\//.test(t.ProductLink) ? t.ProductLink : '/' + t.ProductLink) : productUrl(it);
      var stock = parseInt(t.Stock, 10), inv = parseInt(t.InventoryControl, 10), invAll = parseInt(t.InventoryControlGlobal, 10);
      if (stock <= 0 && (inv !== -1 ? inv === 3 : invAll === 3)) { root.location.href = '/product.asp?itemid=' + it.c; return; }
      var hasOpts = false;
      try { hasOpts = !!(t.OptionSetList && JSON.parse(t.OptionSetList).length > 0); } catch (e) { }
      var needsPage = hasOpts || t.IsOptionRequiredForCategory || t.HasCategoryWideProductOptions;
      var qv = typeof root.isQuickviewEnabled === 'function' && root.isQuickviewEnabled();
      if (needsPage && qv && typeof root.quickview === 'function') { root.quickview('/product.asp?lt_c=1&itemid=' + it.c + '&qv=1'); card.classList.remove('ajaxcart-loading'); return; }
      if (needsPage) { root.location.href = link; return; }
      postAdd(t, it, card, link);
    }, 30);
  }

  // Same request the theme's add_to_cart sends, but the shopper stays where they are: the theme jumps to the cart page
  // whenever the store is set to "go to cart after adding". We confirm on the button, update the header cart, and show a View cart link.
  function postAdd(t, it, card, link) {
    var fd = new FormData();
    fd.append('item_id', t.CatalogID); fd.append('itemid', t.SKU); fd.append('category_id', 0); fd.append('std_price', t.Price); fd.append('qty-0', 1);
    function fail() { card.classList.remove('ajaxcart-loading'); root.location.href = link; }
    root.jQuery.ajax({
      url: '/frontapi.asp?module=addcartajax&ajaxadd=1', dataType: 'json', type: 'POST', cache: false, contentType: false, processData: false, data: fd,
      success: function (r) {
        card.classList.remove('ajaxcart-loading');
        if (!r || Number(r.AddedToCart) !== 1) {
          // Store says no more are available (error 28): say so here instead of sending the shopper to an error page.
          if (r && /[?&]error=28(&|$)/.test(r.errorurl || '')) { toast('No more in stock to add', true); if (cartQty[it.c]) showInCart(card, it); return; }
          root.location.href = (r && r.errorurl) || link; return;
        }
        cartQty[it.c] = (cartQty[it.c] || 0) + 1;
        showInCart(card, it);
        bumpCart(1);
        toast('Added to cart');
        // Once the store's cart answers, show its real quantity for this product (the cart may already have had some).
        refreshCart(function (list) {
          var want = plain(it.n);
          for (var k = 0; k < list.length; k++) {
            if (plain(list[k].itemname) === want) { cartQty[it.c] = parseInt(list[k].qty, 10) || cartQty[it.c]; showInCart(card, it); break; }
          }
        });
      },
      error: fail
    });
  }

  // The "-" on the in-cart button. The store's own Delete link works by changing that line's quantity in the cart page's form and
  // submitting it, so we do the same: load the form, lower this one product by 1, and send every other field back exactly as it was.
  // Stock is never touched (the store only takes stock when an order is placed). If anything looks off we change nothing and say so.
  function removeOne(it, card) {
    if (!it || !card || card.classList.contains('ajaxcart-loading') || typeof root.fetch !== 'function') return;
    var busy = card.querySelector('.frcs-cart-busy'), busyText = busy ? busy.textContent : '';
    if (busy) busy.textContent = 'Updating\u2026';
    card.classList.remove('ajaxcart-complete');
    card.classList.add('ajaxcart-loading');
    function done() { card.classList.remove('ajaxcart-loading'); if (busy) busy.textContent = busyText; }
    function bail() { done(); if (cartQty[it.c]) showInCart(card, it); toast('Couldn\u2019t update the cart', true); }
    var newQty = 0;
    root.fetch('/view_cart.asp', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw 0; return r.text(); })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var form = doc.getElementById('recalculate');
        if (!form) throw 0;
        var inputs = $$('input[name^="qty"]', form), lines = $$('.cart-item', doc), pick = null;
        inputs.forEach(function (inp, i) {
          var line = inp.closest('.cart-item') || (lines.length === inputs.length ? lines[i] : null);
          var a = line && line.querySelector('a[href*="itemid="]');
          var m = a && /[?&]itemid=(\d+)/i.exec(a.getAttribute('href'));
          if (m && +m[1] === +it.c) pick = inp;
        });
        var cur = pick ? parseInt(pick.value, 10) : 0;
        if (!(cur >= 1)) throw 0;
        newQty = cur - 1;
        var fd = new FormData(form); fd.set(pick.name, String(newQty));
        var body = new URLSearchParams(); fd.forEach(function (v, k) { body.append(k, v); });
        var action = new URL(form.getAttribute('action') || 'recalculate.asp', root.location.origin + '/').href;
        return root.fetch(action, { method: 'POST', body: body, credentials: 'same-origin', redirect: 'follow' });
      })
      .then(function (r) { if (!r.ok) throw 0; return root.fetch('/frontapi.asp?module=cartajax', { credentials: 'same-origin', cache: 'no-store' }); })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (cart) {
        // Believe the store's cart, not our arithmetic.
        var list = (cart && cart.ItemsInCart) || [], want = plain(it.n), have = -1, n = 0, sub = 0;
        list.forEach(function (x) {
          var q = parseInt(x.qty, 10) || 0; n += q; sub += (parseFloat(x.price) || 0) * q;
          if (plain(x.itemname) === want) have = (have < 0 ? 0 : have) + q;
        });
        var truth = have >= 0 ? have : newQty;
        if (truth > 0) cartQty[it.c] = truth; else delete cartQty[it.c];
        done();
        if (truth > 0) showInCart(card, it);
        paintCart(n, sub);
        toast(truth > 0 ? 'Removed one from cart' : 'Removed from cart');
      })
      .catch(bail);
  }

  // ---- header cart: keep the numbers current without a page load, and show a count on the phone cart icon ----
  var cartCount = null;
  function readCartCount() {
    var el = document.querySelector('.minicart-items'), n = el ? parseInt(el.textContent, 10) : NaN;
    return isNaN(n) ? 0 : n;
  }
  function paintCart(n, subtotal) {
    cartCount = n;
    $$('.minicart-items').forEach(function (el) { el.textContent = String(n); });
    if (subtotal != null) $$('.minicart-subtotal').forEach(function (el) { el.textContent = '$' + (Math.round(subtotal * 100) % 100 === 0 ? String(Math.round(subtotal)) : subtotal.toFixed(2)); });
    var b = document.querySelector('.frcs-cart-badge');
    if (b) { b.textContent = n > 99 ? '99+' : String(n); b.hidden = n < 1; }
  }
  function bumpCart(by) { if (cartCount == null) cartCount = readCartCount(); paintCart(cartCount + by); }
  // How many of each product the shopper has added from our buttons (catalog id -> quantity).
  var cartQty = {};
  function doneHtml(it) {
    var n = cartQty[it.c];
    return n ? '<span class="frcs-minus" role="button" aria-label="Remove one from cart" data-step="-1">' + ICON.minus + '</span>' +
      ICON.check + n + ' in cart<i class="frcs-more">' + ICON.plus + '</i>' : ICON.check + 'Added';
  }
  function showInCart(card, it) {
    var d = card && card.querySelector('.frcs-cart-done');
    if (d) d.innerHTML = doneHtml(it);
    if (card) card.classList.add('ajaxcart-complete');
  }
  function plain(s) {
    var t = document.createElement('textarea'); t.innerHTML = String(s || '');
    return t.value.replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function refreshCart(done) {
    if (!root.jQuery) return;
    root.jQuery.ajax({
      url: '/frontapi.asp', data: { module: 'cartajax' }, dataType: 'json', type: 'GET', cache: false,
      success: function (r) {
        var list = r && r.ItemsInCart;
        if (!list || !list.length) return;
        var n = 0, sub = 0;
        list.forEach(function (x) { var q = parseInt(x.qty, 10) || 0; n += q; sub += (parseFloat(x.price) || 0) * q; });
        paintCart(n, sub);
        if (done) done(list);
      }
    });
  }
  // The theme hides the cart count on phones, so put one on the icon.
  function addCartBadge() {
    var link = document.querySelector('.head-mobile-nav a[href$="view_cart.asp"]');
    if (!link || link.querySelector('.frcs-cart-badge')) return;
    link.classList.add('frcs-has-badge');
    var b = document.createElement('span');
    b.className = 'frcs-cart-badge'; b.setAttribute('aria-label', 'Items in cart');
    link.appendChild(b);
    paintCart(readCartCount());
  }

  var toastEl = null, toastTimer = 0;
  var hintShown = false;
  var noteTimer = 0;
  function toast(msg, warn, hint) {
    // Desktop dropdown: say it in the top bar, between See all results and Close, so it never covers the list.
    var slot = dd && !dd.hidden ? dd.querySelector('.frcs-dd-note') : null;
    if (slot) {
      if (toastEl) toastEl.hidden = true;
      slot.className = 'frcs-dd-note is-on' + (warn ? ' is-warn' : '');
      slot.innerHTML = (warn ? ICON.close : ICON.check) + '<b>' + esc(msg) + '</b>' + (hint ? '<small>' + esc(hint) + '</small>' : '') + '<a href="/view_cart.asp">View cart</a>';
      clearTimeout(noteTimer);
      noteTimer = setTimeout(function () { slot.className = 'frcs-dd-note'; slot.innerHTML = ''; }, 5000);
      return;
    }
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'frcs frcs-toast'; toastEl.setAttribute('role', 'status'); toastEl.hidden = true;
      document.body.appendChild(toastEl);
    }
    document.body.appendChild(toastEl); // last in the page, so it sits above the phone search screen
    toastEl.classList.toggle('is-warn', !!warn);
    toastEl.innerHTML = (warn ? ICON.close : ICON.check) + '<span>' + esc(msg) + (hint ? '<small>' + esc(hint) + '</small>' : '') + '</span><a href="/view_cart.asp">View cart</a>';
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 4500);
  }

  function specialOrderHtml(q) {
    return '<div class="frcs-so">' +
      '<div class="frcs-so-ico">' + ICON.phone + '</div>' +
      '<div class="frcs-so-txt"><strong>Can’t find it? We special order.</strong>' +
      '<span>If the manufacturer makes it, we can usually get it. Call <b>' + esc(CFG.phone) + '</b> (' + esc(CFG.hours) + ') or send us the part number.</span></div>' +
      '<a class="frcs-so-btn" href="' + esc(CFG.contactUrl) + '">Ask about a part</a>' +
      '</div>';
  }

  function recentList() { return store('frcs_recent') || []; }
  function pushRecent(q) {
    q = String(q || '').trim();
    if (!q) return;
    var r = recentList().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
    r.unshift(q);
    store('frcs_recent', r.slice(0, 6));
  }

  function facetCounts(items, key) {
    var m = new Map();
    items.forEach(function (it) {
      var vals = key === 'b' ? (it.b != null ? [it.b] : []) : (it[key] || []);
      vals.forEach(function (v) { m.set(v, (m.get(v) || 0) + 1); });
    });
    return Array.from(m.entries()).sort(function (a, b) { return b[1] - a[1]; });
  }

  function catLabel(ci) {
    var c = engine.cats[ci] || '';
    return String(c).split('>').pop().trim();
  }
  function vehLabel(vi) { return engine.veh[vi] || ''; }

  /* =====================================================================
   * 5. DROPDOWN (desktop) AND SEARCH SHEET (phone)
   * ===================================================================== */

  var dd = null;       // desktop panel element
  var sheet = null;    // phone sheet element
  var activeInput = null;
  var lastRes = null;
  var activeIdx = -1;

  function ensureDropdown() {
    if (dd) return dd;
    dd = document.createElement('div');
    dd.className = 'frcs frcs-dd';
    dd.setAttribute('role', 'listbox');
    dd.hidden = true;
    document.body.appendChild(dd);
    dd.addEventListener('mousedown', function (e) { e.preventDefault(); });
    dd.addEventListener('click', onPanelClick);
    dd.addEventListener('mousemove', function (e) {
      var row = e.target.closest('[data-idx]');
      if (row) setActive(+row.getAttribute('data-idx'), false);
    });
    root.addEventListener('resize', positionDropdown);
    root.addEventListener('scroll', positionDropdown, { passive: true });
    return dd;
  }

  function positionDropdown() {
    if (!dd || dd.hidden || !activeInput) return;
    var r = activeInput.getBoundingClientRect();
    var vw = document.documentElement.clientWidth;
    var w = Math.min(dd.classList.contains('is-compact') ? 600 : 860, vw - 24);
    var left = Math.max(12, Math.min(r.left - 40, vw - w - 12));
    dd.style.width = w + 'px';
    dd.style.left = left + 'px';
    dd.style.top = (r.bottom + 8) + 'px';
    dd.style.maxHeight = Math.max(280, root.innerHeight - r.bottom - 24) + 'px';
  }

  function rowHtml(it, i, ms, exact, opt) {
    var img = imgUrl(it);
    // A search for one choice's part number shows that choice and its own stock (the product page hides a sold-out choice).
    var shown = opt && typeof opt.q === 'number' ? Object.assign({}, it, { q: opt.q }) : it;
    return '<div class="frcs-item' + (exact ? ' is-exact' : '') + (cartQty[it.c] ? ' ajaxcart-complete' : '') + '" data-addcart-callback="FRCS_added">' +
      '<a class="frcs-row' + (exact ? ' is-exact' : '') + '" href="' + esc(productUrl(it)) + '" data-idx="' + i + '" role="option" id="frcs-opt-' + i + '">' +
      '<span class="frcs-thumb">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '') + '</span>' +
      '<span class="frcs-row-main">' +
      (exact ? '<span class="frcs-exact-tag">' + ICON.bolt + 'Exact part match</span>' : '') +
      '<span class="frcs-row-name">' + highlight(it.n, ms) + '</span>' +
      (opt && opt.n ? '<span class="frcs-row-opt">Choice: ' + esc(opt.n) + '</span>' : '') +
      '<span class="frcs-row-meta">' +
      ((opt ? opt.s : it.s) ? '<span class="frcs-sku">' + esc(opt ? opt.s : it.s) + '</span>' : '') +
      (it.b != null && engine.brands[it.b] ? '<span class="frcs-brand">' + esc(engine.brands[it.b]) + '</span>' : '') +
      starsHtml(it, 'frcs-row-stars') +
      '</span>' +
      stockHtml(shown, 'frcs-stock') +
      '</span>' +
      priceHtml(it, 'frcs-row-price') +
      '</a>' +
      rowCartHtml(shown, i) +
      '</div>';
  }

  function panelBodyHtml(q, res, mobile) {
    var ms = res ? engine.matchSet(res) : null;
    var h = '';
    if (!q) {
      var rec = recentList();
      h += '<div class="frcs-empty">';
      if (rec.length) {
        h += '<div class="frcs-group"><div class="frcs-label">Recent searches</div><div class="frcs-chips">' +
          rec.map(function (r) { return '<button type="button" class="frcs-chip is-recent" data-q="' + esc(r) + '">' + ICON.clock + esc(r) + '</button>'; }).join('') +
          '</div></div>';
      }
      h += '<div class="frcs-group"><div class="frcs-label">Popular right now</div><div class="frcs-chips">' +
        CFG.popular.map(function (p) { return '<button type="button" class="frcs-chip" data-q="' + esc(p) + '">' + esc(p) + '</button>'; }).join('') +
        '</div></div>';
      h += '<p class="frcs-tip">Tip: type a part number like <b>TKR5070</b> to jump straight to it.</p>';
      h += '</div>';
      return { html: h, rows: [] };
    }
    var goRow = res.go ? '<a class="frcs-go" href="' + esc(res.go.u) + '">' + ICON.arrow + '<span>' + esc(res.go.t || 'Go to the ' + q + ' page') + '</span></a>' : '';
    if (!res.hits.length) {
      h += goRow + '<div class="frcs-none">';
      h += '<div class="frcs-none-title">No parts match “' + esc(q) + '”</div>';
      h += '<div class="frcs-none-sub">Check the spelling, try fewer words, or search by part number.</div>';
      h += specialOrderHtml(q);
      h += '</div>';
      return { html: h, rows: [] };
    }
    var max = mobile ? 12 : CFG.dropdownMax;
    var rows = res.hits.slice(0, max);
    var exact = res.exactSku;
    if (exact && rows[0] !== exact) { rows = [exact].concat(rows.filter(function (r) { return r !== exact; })).slice(0, max); }

    var brands = facetCounts(res.hits, 'b').slice(0, 4);
    var cats = facetCounts(res.hits, 'k').slice(0, 4);
    var vehs = facetCounts(res.hits, 'v').slice(0, 4);

    var side = '';
    if (brands.length > 1 || cats.length) {
      if (brands.length > 1) {
        side += '<div class="frcs-group"><div class="frcs-label">Brands</div>' +
          brands.map(function (b) {
            return '<button type="button" class="frcs-link" data-q="' + esc(q) + '" data-brand="' + esc(engine.brands[b[0]]) + '"><span>' + esc(engine.brands[b[0]]) + '</span><i>' + b[1] + '</i></button>';
          }).join('') + '</div>';
      }
      if (vehs.length > 1) {
        side += '<div class="frcs-group"><div class="frcs-label">Fits</div>' +
          vehs.map(function (v) {
            return '<button type="button" class="frcs-link" data-q="' + esc(q) + '" data-fit="' + v[0] + '"><span title="' + esc(vehLabel(v[0])) + '">' + esc(vehLabel(v[0])) + '</span><i>' + v[1] + '</i></button>';
          }).join('') + '</div>';
      }
      if (cats.length) {
        side += '<div class="frcs-group"><div class="frcs-label">Categories</div>' +
          cats.map(function (c) {
            return '<button type="button" class="frcs-link" data-q="' + esc(q) + '" data-cat="' + c[0] + '"><span>' + esc(catLabel(c[0])) + '</span><i>' + c[1] + '</i></button>';
          }).join('') + '</div>';
      }
    }

    var head = '<div class="frcs-list-head"><span class="frcs-label">Products</span><span class="frcs-count">' +
      res.hits.length.toLocaleString() + (res.hits.length === 1 ? ' match' : ' matches') + '</span></div>';
    var notice = '';
    if (res.corrected) notice = '<div class="frcs-notice">Showing results for <b>' + esc(res.corrected) + '</b></div>';
    else if (res.dropped && !res.pinned) notice = '<div class="frcs-notice">Nothing matched <b>' + esc(res.dropped.join(' ')) + '</b>. Showing <b>' + esc(res.usedWords.join(' ')) + '</b>.</div>';
    else if (res.partial && !res.pinned) notice = '<div class="frcs-notice">No exact match. Showing close matches.</div>';
    else if (res.brandCode) notice = '<div class="frcs-notice">' + (res.brandCode.isPrefix ? '<b>' + esc(res.brandCode.code) + '</b> is the part-number prefix for <b>' + esc(res.brandCode.brand) + '</b>' : 'Showing all <b>' + esc(res.brandCode.brand) + '</b> parts') + '</div>';

    var list = rows.map(function (it, i) { return rowHtml(it, i, ms, it === exact, res.option && res.option.it === it ? res.option : null); }).join('');

    if (mobile) {
      var n = res.hits.length.toLocaleString();
      var filterBtn = '<button type="button" class="frcs-sheet-filter" data-allfilters="1" data-q="' + esc(q) + '">' + ICON.filter +
        '<span class="frcs-sf-txt"><b>Filter &amp; sort ' + (res.hits.length === 1 ? 'this result' : 'these ' + n + ' results') + '</b>' +
        '<small>Brand \u00b7 Fits vehicle \u00b7 Price \u00b7 In stock</small></span>' + ICON.arrow + '</button>';
      var chips = brands.length > 1 ? '<div class="frcs-label frcs-chips-label">Brands</div><div class="frcs-chips is-scroll">' +
        brands.map(function (b) {
          return '<button type="button" class="frcs-chip" data-q="' + esc(q) + '" data-brand="' + esc(engine.brands[b[0]]) + '">' + esc(engine.brands[b[0]]) + ' <i>' + b[1] + '</i></button>';
        }).join('') + '</div>' : '';
      h = goRow + notice + filterBtn + chips + head + '<div class="frcs-list">' + list + '</div>';
    } else {
      h = '<div class="frcs-dd-main' + (side ? '' : ' no-side') + '">' +
        (side ? '<div class="frcs-side">' + side + '</div>' : '') +
        '<div class="frcs-main">' + goRow + notice + head + '<div class="frcs-list">' + list + '</div></div>' +
        '</div>';
    }
    return { html: h, rows: rows };
  }

  function seeAllHtml(q, res) {
    if (!q || !res || !res.hits.length) return '';
    return '<a class="frcs-all" href="' + esc(resultsUrl(q)) + '" data-all="1">See all ' + res.hits.length.toLocaleString() + ' results' + ICON.arrow + '</a>';
  }

  // Phone: "See all results" stays pinned under the list, where a thumb reaches it.
  function footHtml(q, res, mobile) {
    if (!mobile) return '';
    var btn = seeAllHtml(q, res);
    return btn ? '<div class="frcs-sheet-foot">' + btn + '</div>' : '';
  }

  // Desktop: one bar across the top with "See all results" on the left and the arrow-key hint and a Close button on the right.
  function topBarHtml(q, res) {
    var left = seeAllHtml(q, res) || '<span class="frcs-dd-hint">Start typing to search</span>';
    return '<div class="frcs-dd-top">' + left + '<span class="frcs-dd-note" role="status" aria-live="polite"></span>' +
      '<span class="frcs-dd-tools">' +
      (res && res.hits.length ? '<span class="frcs-keys"><kbd>↑</kbd><kbd>↓</kbd> move</span>' : '') +
      '<button type="button" class="frcs-dd-close" data-ddclose="1" aria-label="Close search results">Close' + ICON.close + '</button>' +
      '</span></div>';
  }

  var currentRows = [];

  function renderPanel(q) {
    var mobile = !!(sheet && !sheet.hidden);
    var res = q ? engine.search(q, { typing: true }) : null;
    lastRes = res;
    var body = panelBodyHtml(q, res, mobile);
    currentRows = body.rows;
    activeIdx = -1;
    if (mobile) {
      $('.frcs-sheet-body', sheet).innerHTML = body.html;
      var f = $('.frcs-sheet-foot-wrap', sheet);
      f.innerHTML = footHtml(q, res, true);
      $('.frcs-sheet-body', sheet).scrollTop = 0;
    } else {
      ensureDropdown();
      dd.innerHTML = topBarHtml(q, res) + body.html;
      dd.classList.toggle('is-compact', !q || !res.hits.length);
      dd.hidden = false;
      positionDropdown();
      if (activeInput) activeInput.setAttribute('aria-expanded', 'true');
    }
  }

  function setActive(i, scroll) {
    var host = sheet && !sheet.hidden ? sheet : dd;
    if (!host) return;
    $$('.frcs-row', host).forEach(function (r) { r.classList.toggle('is-active', +r.getAttribute('data-idx') === i); });
    activeIdx = i;
    if (activeInput) activeInput.setAttribute('aria-activedescendant', i >= 0 ? 'frcs-opt-' + i : '');
    if (scroll && i >= 0) { var el = $('#frcs-opt-' + i, host); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
  }

  function hidePanel() {
    if (dd) dd.hidden = true;
    if (activeInput) activeInput.setAttribute('aria-expanded', 'false');
  }

  function goToProduct(it, q, how) {
    track('select_item', { item_list_name: 'search', items: [{ item_id: it.s || String(it.c), item_name: it.n }], search_term: q, method: how });
    commitLog(q, null, null, 'click', it.s || String(it.c));
    pushRecent(q);
    root.location.href = productUrl(it);
  }

  function submitSearch(q, extra) {
    q = String(q || '').trim();
    if (!q) return;
    pushRecent(q);
    track('search', { search_term: redact(q, 80) });
    var go = !extra && engine.shortcut(q);
    if (go) {
      track('search_shortcut', { search_term: q, link_url: go.u });
      commitLog(q, null, null, 'shortcut', go.t || go.u);
      root.location.href = go.u;
      return;
    }
    var res = engine.search(q);
    if (res.exactSku && !extra) {
      track('search_part_number_jump', { search_term: q, item_id: res.exactSku.s });
      commitLog(q, res.hits.length, countInStock(res.hits), 'click', res.exactSku.s || '');
      root.location.href = productUrl(res.exactSku);
      return;
    }
    if (CFG.spa) {
      hidePanel(); closeSheet();
      var u = resultsUrl(q, extra);
      try { root.history.pushState({ frcs: 1 }, '', u); } catch (e) { }
      renderResultsPage();
      root.scrollTo(0, 0);
      return;
    }
    root.location.href = resultsUrl(q, extra);
  }

  function onPanelClick(e) {
    var t = e.target.closest('[data-rowcart], [data-wait], [data-q], [data-idx], [data-all], [data-ddclose], .frcs-x');
    if (!t) return;
    if (t.classList.contains('frcs-x')) { e.preventDefault(); closeSheet(); return; }
    if (t.hasAttribute('data-ddclose')) {
      e.preventDefault();
      hidePanel();
      // Let go of the box so clicking it again opens the results again.
      if (activeInput && document.activeElement === activeInput) activeInput.blur();
      return;
    }
    var q = activeInput ? activeInput.value : '';
    if (t.hasAttribute('data-wait')) {
      e.preventDefault();
      var wi = currentRows[+t.getAttribute('data-wait')];
      if (wi) {
        track('select_item', { item_list_name: 'search', items: [{ item_id: wi.s || String(wi.c), item_name: wi.n }], search_term: q, method: 'waiting-list' });
        commitLog(q, null, null, 'waiting_list', wi.s || String(wi.c));
        pushRecent(q);
        root.location.href = productUrl(wi);
      }
      return;
    }
    if (t.hasAttribute('data-rowcart')) {
      e.preventDefault();
      var ci = currentRows[+t.getAttribute('data-rowcart')];
      if (ci && e.target.closest('[data-step="-1"]')) { removeOne(ci, t.closest('.frcs-item')); return; }
      if (ci) { pushRecent(q); addToCart(ci, t.closest('.frcs-item')); }
      return;
    }
    if (t.hasAttribute('data-idx')) {
      e.preventDefault();
      var it = currentRows[+t.getAttribute('data-idx')];
      if (it) goToProduct(it, q, 'click');
      return;
    }
    if (t.hasAttribute('data-all')) { e.preventDefault(); submitSearch(q); return; }
    if (t.hasAttribute('data-allfilters')) { e.preventDefault(); submitSearch(t.getAttribute('data-q'), 'filters=1'); return; }
    if (t.hasAttribute('data-brand')) { e.preventDefault(); submitSearch(t.getAttribute('data-q'), 'brand=' + encodeURIComponent(t.getAttribute('data-brand'))); return; }
    if (t.hasAttribute('data-cat')) { e.preventDefault(); submitSearch(t.getAttribute('data-q'), 'cat=' + encodeURIComponent(t.getAttribute('data-cat'))); return; }
    if (t.hasAttribute('data-fit')) { e.preventDefault(); submitSearch(t.getAttribute('data-q'), 'fit=' + encodeURIComponent(t.getAttribute('data-fit'))); return; }
    if (t.hasAttribute('data-q')) {
      e.preventDefault();
      var val = t.getAttribute('data-q');
      if (activeInput) { activeInput.value = val; activeInput.focus(); syncClear(activeInput); }
      renderPanel(val);
      queueTypedLog(val);
    }
  }

  function onKey(e) {
    var host = sheet && !sheet.hidden ? sheet : dd;
    var open = host && !host.hidden;
    if (e.key === 'ArrowDown' && open) {
      e.preventDefault(); setActive(Math.min(currentRows.length - 1, activeIdx + 1), true);
    } else if (e.key === 'ArrowUp' && open) {
      e.preventDefault(); setActive(Math.max(-1, activeIdx - 1), true);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && activeIdx >= 0 && currentRows[activeIdx]) goToProduct(currentRows[activeIdx], e.target.value, 'keyboard');
      else submitSearch(e.target.value);
    } else if (e.key === 'Escape') {
      hidePanel(); closeSheet();
    }
  }

  var onInput = debounce(function () { if (engine && activeInput) renderPanel(activeInput.value.trim() ? activeInput.value : ''); }, 60);

  // Phone search sheet
  function ensureSheet() {
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.className = 'frcs frcs-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Search products');
    sheet.hidden = true;
    sheet.innerHTML =
      '<form class="frcs-sheet-bar" role="search" action="' + esc(CFG.resultsPath) + '">' +
      '<label class="frcs-sheet-field">' + ICON.search +
      '<input type="search" name="' + esc(CFG.queryParam) + '" id="frcs-sheet-input" placeholder="Search parts, kits or part #" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="Search products">' +
      '<button type="button" class="frcs-clear-q" aria-label="Clear search" hidden>' + ICON.close + '</button></label>' +
      '<button type="button" class="frcs-x">Cancel</button>' +
      '</form>' +
      '<div class="frcs-sheet-body"></div>' +
      '<div class="frcs-sheet-foot-wrap"></div>';
    document.body.appendChild(sheet);
    var inp = $('#frcs-sheet-input', sheet);
    var clearQ = $('.frcs-clear-q', sheet);
    inp.__frcsClear = clearQ;
    inp.addEventListener('input', function () { activeInput = inp; syncClear(inp); onInput(); queueTypedLog(inp.value); });
    clearQ.addEventListener('click', function (e) {
      e.preventDefault();
      inp.value = '';
      syncClear(inp);
      activeInput = inp;
      inp.focus();
      renderPanel('');
      queueTypedLog('');
    });
    inp.addEventListener('keydown', onKey);
    $('form', sheet).addEventListener('submit', function (e) { e.preventDefault(); submitSearch(inp.value); });
    sheet.addEventListener('click', onPanelClick);
    return sheet;
  }

  var sheetPrevInput = null;
  function openSheet(fromInput) {
    ensureSheet();
    sheetPrevInput = fromInput;
    var inp = $('#frcs-sheet-input', sheet);
    inp.value = fromInput ? fromInput.value : '';
    syncClear(inp);
    sheet.hidden = false;
    document.documentElement.classList.add('frcs-lock');
    activeInput = inp;
    inp.focus();
    whenReady(function () { renderPanel(inp.value.trim() ? inp.value : ''); });
  }
  function closeSheet() {
    if (!sheet || sheet.hidden) return;
    sheet.hidden = true;
    document.documentElement.classList.remove('frcs-lock');
    if (sheetPrevInput) {
      sheetPrevInput.value = $('#frcs-sheet-input', sheet).value;
      syncClear(sheetPrevInput);
    }
    activeInput = sheetPrevInput;
  }

  function syncClear(inp) {
    if (!inp) return;
    var on = inp.value.length > 0;
    if (inp.__frcsClear) inp.__frcsClear.hidden = !on;
    if (!inp.__frcsClear || inp.id !== 'frcs-sheet-input') inp.classList.toggle('frcs-has-clear', on);
  }

  function ensureDesktopClear(inp) {
    if (inp.__frcsClear) return inp.__frcsClear;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'frcs-input-clear';
    btn.setAttribute('aria-label', 'Clear search');
    btn.hidden = true;
    btn.innerHTML = ICON.close;
    var host = (inp.closest && inp.closest('.search-form')) || inp.parentNode;
    if (host && host !== document.body) {
      var pos = '';
      try { pos = root.getComputedStyle(host).position; } catch (e) { }
      if (!pos || pos === 'static') host.style.position = 'relative';
      host.appendChild(btn);
    } else {
      inp.insertAdjacentElement('afterend', btn);
    }
    btn.addEventListener('mousedown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      inp.value = '';
      syncClear(inp);
      activeInput = inp;
      inp.focus();
      renderPanel('');
      queueTypedLog('');
    });
    inp.__frcsClear = btn;
    return btn;
  }

  function seedQuery(inp) {
    if (inp.value || !isResultsPage()) return;
    try {
      var q0 = new URLSearchParams(root.location.search).get(CFG.queryParam) || '';
      if (q0) inp.value = q0;
    } catch (e) { }
  }

  function bindInput(inp) {
    if (inp.__frcs) return;
    inp.__frcs = 1;
    inp.setAttribute('autocomplete', 'off');
    inp.setAttribute('role', 'combobox');
    inp.setAttribute('aria-autocomplete', 'list');
    inp.setAttribute('aria-expanded', 'false');
    if (!inp.getAttribute('placeholder') || /^search$/i.test(inp.getAttribute('placeholder'))) inp.setAttribute('placeholder', 'Search parts, kits or part #');
    seedQuery(inp);
    ensureDesktopClear(inp);
    syncClear(inp);
    function maybeSheet(e) {
      if (!isMobile()) return false;
      e.preventDefault();
      inp.blur();
      openSheet(inp);
      return true;
    }
    inp.addEventListener('touchend', function (e) { maybeSheet(e); }, { passive: false });
    // The entry point for showing results for this box — phones go to the sheet,
    // desktops get the dropdown. Shared by the focus handler and the catch-up below,
    // so the mobile check lives in one place.
    function showForInput() {
      syncClear(inp);
      if (isMobile()) { if (!sheet || sheet.hidden) { inp.blur(); openSheet(inp); } return; }
      activeInput = inp;
      whenReady(function () { renderPanel(inp.value.trim() ? inp.value : ''); });
    }
    inp.addEventListener('focus', showForInput);
    inp.addEventListener('input', function () { activeInput = inp; syncClear(inp); onInput(); queueTypedLog(inp.value); });
    inp.addEventListener('keydown', onKey);
    inp.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement !== inp) hidePanel(); }, 120); });
    var form = inp.form;
    if (form) form.addEventListener('submit', function (e) { e.preventDefault(); submitSearch(inp.value); });
    // The box may already be focused when this runs — the shopper tapped it
    // before the script loaded, with or without text. Run the same entry point
    // the focus handler uses, once the index is ready. A shopper who tapped and
    // waited (no text) should get the sheet on a phone / the dropdown on desktop,
    // as a normal focus would. For the typed case, only if the text is still
    // there: stand down if text that was there when this ran has since been
    // cleared (or if the box lost focus). If the text changed but is still
    // there, run anyway — the input handler may have fired while the index was
    // still loading, and its onInput no-op'd.
    var typedAtBind = inp.value;
    // Phones: open the sheet straight away, without blurring the box first.
    // The shopper's tap already raised the keyboard; moving focus from one
    // input to another keeps it up on iPhone, but a blur closes it and a
    // later focus() outside a tap can't bring it back. The sheet waits for
    // the index on its own (openSheet -> whenReady).
    if (document.activeElement === inp && isMobile()) {
      syncClear(inp);
      if (!sheet || sheet.hidden) openSheet(inp);
    } else if (document.activeElement === inp) whenReady(function () {
      if (document.activeElement !== inp) return;
      if (typedAtBind.trim() && !inp.value.trim()) return;
      showForInput();
    });
  }

  if (typeof document !== 'undefined') document.addEventListener('mousedown', function (e) {
    if (!dd || dd.hidden) return;
    if (dd.contains(e.target) || (activeInput && activeInput.contains(e.target))) return;
    hidePanel();
  });

  /* =====================================================================
   * 6. RESULTS PAGE
   * ===================================================================== */

  var RP = { state: null, res: null, el: null };
  var PRICE_BUCKETS = [[0, 10], [10, 25], [25, 50], [50, 100], [100, 250], [250, 1e9]];

  function readState() {
    var p = new URLSearchParams(root.location.search);
    var s = {
      q: p.get(CFG.queryParam) || '',
      brand: p.getAll('brand'),
      cat: p.getAll('cat').map(Number).filter(function (n) { return !isNaN(n); }),
      fit: p.getAll('fit').map(Number).filter(function (n) { return !isNaN(n); }),
      stock: p.get('stock') === '1',
      sale: p.get('sale') === '1',
      price: p.get('price') || '',
      sort: p.get('sort') || 'best',
      openFilters: p.get('filters') === '1',
      shown: CFG.perPage
    };
    return s;
  }

  function writeState(s) {
    var p = new URLSearchParams();
    p.set(CFG.queryParam, s.q);
    s.brand.forEach(function (b) { p.append('brand', b); });
    s.cat.forEach(function (c) { p.append('cat', c); });
    s.fit.forEach(function (c) { p.append('fit', c); });
    if (s.stock) p.set('stock', '1');
    if (s.sale) p.set('sale', '1');
    if (s.price) p.set('price', s.price);
    if (s.sort && s.sort !== 'best') p.set('sort', s.sort);
    try { root.history.replaceState(root.history.state, '', root.location.pathname + '?' + p.toString()); } catch (e) { }
  }

  function inBucket(it, key) {
    if (!key) return true;
    var b = key.split('-').map(Number);
    var fp = finalPrice(it);
    return fp >= b[0] && fp < b[1];
  }

  function applyFilters(hits, s, skip) {
    var brandIdx = s.brand.map(function (b) { return engine.brands.indexOf(b); }).filter(function (i) { return i >= 0; });
    return hits.filter(function (it) {
      if (skip !== 'brand' && brandIdx.length && brandIdx.indexOf(it.b) < 0) return false;
      if (skip !== 'cat' && s.cat.length && !(it.k || []).some(function (c) { return s.cat.indexOf(c) >= 0; })) return false;
      if (skip !== 'fit' && s.fit.length && !(it.v || []).some(function (c) { return s.fit.indexOf(c) >= 0; })) return false;
      if (skip !== 'stock' && s.stock && !(it.q > 0)) return false;
      if (skip !== 'sale' && s.sale && !isSale(it)) return false;
      if (skip !== 'price' && s.price && !inBucket(it, s.price)) return false;
      return true;
    });
  }

  function sortHits(list, sort) {
    var a = list.slice();
    if (sort === 'price-asc') a.sort(function (x, y) { return finalPrice(x) - finalPrice(y); });
    else if (sort === 'price-desc') a.sort(function (x, y) { return finalPrice(y) - finalPrice(x); });
    else if (sort === 'name') a.sort(function (x, y) { return x.n.localeCompare(y.n); });
    else if (sort === 'stock') a.sort(function (x, y) { return (y.q > 0) - (x.q > 0); });
    else if (sort === 'new') a.sort(function (x, y) { return (y.d || 0) - (x.d || 0); });
    return a;
  }

  // Review stars from the store's product reviews. Cards always keep the row so prices and buttons stay level.
  function starsHtml(it, cls) {
    if (!it.rn) return cls === 'frcs-card-stars' ? '<div class="frcs-stars frcs-card-stars is-empty"></div>' : '';
    var pct = Math.max(0, Math.min(100, (it.ra / 5) * 100));
    var label = 'Rated ' + it.ra + ' out of 5 from ' + it.rn + (it.rn === 1 ? ' review' : ' reviews');
    return '<span class="frcs-stars ' + cls + '" role="img" aria-label="' + label + '" title="' + label + '">' +
      '<span class="frcs-stars-bg" aria-hidden="true">\u2605\u2605\u2605\u2605\u2605<span class="frcs-stars-fg" style="width:' + pct.toFixed(0) + '%">\u2605\u2605\u2605\u2605\u2605</span></span>' +
      '<span class="frcs-stars-n" aria-hidden="true">' + (Math.round(it.ra * 10) / 10).toFixed(1) + ' (' + it.rn + ')</span></span>';
  }

  function cardHtml(it, ms) {
    var img = bigImgUrl(it);
    return '<article class="frcs-card' + (inStock(it) ? '' : ' is-out') + (cartQty[it.c] ? ' ajaxcart-complete' : '') + '" data-addcart-callback="FRCS_added">' +
      '<a class="frcs-card-img" href="' + esc(productUrl(it)) + '" data-pid="' + it._i + '" tabindex="-1" aria-hidden="true">' +
      (img ? '<img src="' + esc(img) + '" alt="' + esc(it.n) + '" loading="lazy">' : '') +
      (isSale(it) ? '<span class="frcs-tag">Sale</span>' : '') +
      '</a>' +
      '<div class="frcs-card-body">' +
      '<a class="frcs-card-name" href="' + esc(productUrl(it)) + '" data-pid="' + it._i + '">' + highlight(it.n, ms) + '</a>' +
      '<div class="frcs-card-sku">' + (it.s ? 'Part #: ' + esc(it.s) : '&nbsp;') + '</div>' +
      starsHtml(it, 'frcs-card-stars') +
      priceHtml(it, 'frcs-card-price') +
      stockHtml(it, 'frcs-card-stock') +
      cardCartHtml(it) +
      '</div></article>';
  }

  function checkRow(name, value, label, count, checked) {
    return '<label class="frcs-check' + (count ? '' : ' is-zero') + '">' +
      '<input type="checkbox" name="' + name + '" value="' + esc(value) + '"' + (checked ? ' checked' : '') + '>' +
      '<span class="frcs-box">' + ICON.check + '</span>' +
      '<span class="frcs-check-label">' + esc(label) + '</span><i>' + count + '</i></label>';
  }

  function facetsHtml(s, hits) {
    var h = '';
    // Availability and deals
    var stockN = applyFilters(hits, s, 'stock').filter(function (it) { return it.q > 0; }).length;
    var saleN = applyFilters(hits, s, 'sale').filter(isSale).length;
    h += '<div class="frcs-facet"><div class="frcs-facet-title">Show</div>' +
      '<label class="frcs-switch"><input type="checkbox" name="stock" value="1"' + (s.stock ? ' checked' : '') + '><span class="frcs-track"><span></span></span><span class="frcs-switch-label">In stock only</span><i>' + stockN + '</i></label>' +
      (saleN || s.sale ? '<label class="frcs-switch"><input type="checkbox" name="sale" value="1"' + (s.sale ? ' checked' : '') + '><span class="frcs-track"><span></span></span><span class="frcs-switch-label">On sale</span><i>' + saleN + '</i></label>' : '') +
      '</div>';

    var fHits = applyFilters(hits, s, 'fit');
    var fits = facetCounts(fHits, 'v');
    if (fits.length) {
      h += '<div class="frcs-facet" data-facet="fit"><div class="frcs-facet-title">Fits vehicle</div>' +
        (fits.length > 8 ? '<input type="search" class="frcs-facet-find" placeholder="Find your vehicle" aria-label="Find your vehicle">' : '') +
        '<div class="frcs-facet-list is-tall">' +
        fits.map(function (f) { return checkRow('fit', f[0], vehLabel(f[0]), f[1], s.fit.indexOf(f[0]) >= 0); }).join('') +
        '</div></div>';
    }

    var bHits = applyFilters(hits, s, 'brand');
    var brands = facetCounts(bHits, 'b');
    if (brands.length) {
      var selB = s.brand;
      h += '<div class="frcs-facet" data-facet="brand"><div class="frcs-facet-title">Brand</div><div class="frcs-facet-list">' +
        brands.map(function (b, i) {
          var name = engine.brands[b[0]];
          return (i === 8 ? '<div class="frcs-more-wrap" hidden>' : '') + checkRow('brand', name, name, b[1], selB.indexOf(name) >= 0);
        }).join('') + (brands.length > 8 ? '</div><button type="button" class="frcs-more" data-more="1">Show all ' + brands.length + ' brands</button>' : '') +
        '</div></div>';
    }

    var cHits = applyFilters(hits, s, 'cat');
    var cats = facetCounts(cHits, 'k');
    if (cats.length) {
      h += '<div class="frcs-facet" data-facet="cat"><div class="frcs-facet-title">Category</div><div class="frcs-facet-list">' +
        cats.map(function (c, i) {
          return (i === 8 ? '<div class="frcs-more-wrap" hidden>' : '') + checkRow('cat', c[0], catLabel(c[0]), c[1], s.cat.indexOf(c[0]) >= 0);
        }).join('') + (cats.length > 8 ? '</div><button type="button" class="frcs-more" data-more="1">Show all ' + cats.length + ' categories</button>' : '') +
        '</div></div>';
    }

    var pHits = applyFilters(hits, s, 'price');
    h += '<div class="frcs-facet"><div class="frcs-facet-title">Price</div><div class="frcs-pills">' +
      PRICE_BUCKETS.map(function (b) {
        var key = b[0] + '-' + b[1];
        var n = pHits.filter(function (it) { return inBucket(it, key); }).length;
        if (!n && s.price !== key) return '';
        var label = b[1] >= 1e9 ? money(b[0]).replace('.00', '') + '+' : (b[0] === 0 ? 'Under ' + money(b[1]).replace('.00', '') : money(b[0]).replace('.00', '') + '–' + money(b[1]).replace('.00', ''));
        return '<button type="button" class="frcs-pill' + (s.price === key ? ' is-on' : '') + '" data-price="' + key + '">' + label + ' <i>' + n + '</i></button>';
      }).join('') + '</div></div>';
    return h;
  }

  function activeChips(s) {
    var c = [];
    s.brand.forEach(function (b) { c.push(['brand', b, b]); });
    s.fit.forEach(function (vi) { c.push(['fit', vi, 'Fits ' + vehLabel(vi)]); });
    s.cat.forEach(function (ci) { c.push(['cat', ci, catLabel(ci)]); });
    if (s.stock) c.push(['stock', '1', 'In stock']);
    if (s.sale) c.push(['sale', '1', 'On sale']);
    if (s.price) {
      var b = s.price.split('-').map(Number);
      c.push(['price', s.price, b[1] >= 1e9 ? money(b[0]) + '+' : money(b[0]) + '–' + money(b[1])]);
    }
    return c;
  }

  function sortSelect(s, id) {
    var opts = [['best', 'Best match'], ['stock', 'In stock first'], ['price-asc', 'Price: low to high'], ['price-desc', 'Price: high to low'], ['new', 'Newest'], ['name', 'Name A–Z']];
    return '<select class="frcs-sort" id="' + id + '" aria-label="Sort results">' + opts.map(function (o) {
      return '<option value="' + o[0] + '"' + (s.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('') + '</select>';
  }

  function renderResultsPage() {
    var mount = $(CFG.resultsMount);
    if (!mount) return;
    var s = readState();
    RP.state = s;
    RP.el = mount;
    mount.classList.add('frcs', 'frcs-rp-host');
    if (!s.q.trim()) {
      mount.innerHTML = '<section class="frcs-rp"><div class="frcs-rp-head"><div class="frcs-rp-eyebrow">Search</div><h1 class="frcs-rp-q">What are you looking for?</h1></div>' +
        '<div class="frcs-rp-none"><div class="frcs-chips">' + CFG.popular.map(function (p) { return '<a class="frcs-chip is-light" href="' + esc(resultsUrl(p)) + '">' + esc(p) + '</a>'; }).join('') + '</div></div></section>';
      return;
    }
    RP.res = engine.search(s.q);
    var res = RP.res;
    commitLog(s.q, res.hits.length, countInStock(res.hits), 'results', '');
    track('view_search_results', { search_term: s.q, results: res.hits.length });
    if (!res.hits.length) track('search_no_results', { search_term: s.q });
    drawResults();
    if (s.openFilters) {
      s.openFilters = false;
      writeState(s);
      var panel = $('.frcs-rp-filters');
      if (panel && isMobile()) { panel.classList.add('is-open'); document.documentElement.classList.add('frcs-lock'); }
    }
    try { document.title = s.q + ' | Search | Fierce RC Solutions'; } catch (e) { }
    var inp = $(CFG.inputSelector);
    if (inp && !inp.value) inp.value = s.q;
    syncClear(inp);
  }

  function drawResults() {
    var s = RP.state, res = RP.res, mount = RP.el;
    var ms = engine.matchSet(res);
    var filtered = sortHits(applyFilters(res.hits, s), s.sort);
    var total = res.hits.length;
    var chips = activeChips(s);
    var h = '<section class="frcs-rp">';
    h += '<header class="frcs-rp-head">' +
      '<div class="frcs-rp-eyebrow">Search results</div>' +
      '<h1 class="frcs-rp-q">“' + esc(s.q) + '”</h1>' +
      '<div class="frcs-rp-meta"><span class="frcs-rp-count">' + filtered.length.toLocaleString() + '</span> ' +
      (filtered.length === 1 ? 'product' : 'products') + (filtered.length !== total ? ' <span class="frcs-rp-of">of ' + total.toLocaleString() + '</span>' : '') + '</div>' +
      (res.corrected ? '<div class="frcs-rp-note">Showing results for <b>' + esc(res.corrected) + '</b>. No exact matches for “' + esc(s.q) + '”.</div>' : '') +
      (res.dropped && !res.pinned ? '<div class="frcs-rp-note">Nothing matched <b>' + esc(res.dropped.join(' ')) + '</b>, so these are results for <b>' + esc(res.usedWords.join(' ')) + '</b>.</div>' : '') +
      (res.partial && !res.dropped && !res.pinned ? '<div class="frcs-rp-note">No product matched every word. These are the closest matches.</div>' : '') +
      (res.brandCode && !res.corrected ? '<div class="frcs-rp-note">' + (res.brandCode.isPrefix ? '<b>' + esc(res.brandCode.code) + '</b> is the part-number prefix for <b>' + esc(res.brandCode.brand) + '</b>. Showing all of its parts.' : 'Showing all <b>' + esc(res.brandCode.brand) + '</b> parts.') + '</div>' : '') +
      (res.go ? '<a class="frcs-go" style="margin-top:12px;display:inline-flex" href="' + esc(res.go.u) + '">' + ICON.arrow + '<span>' + esc(res.go.t || 'Go to the ' + s.q + ' page') + '</span></a>' : '') +
      '</header>';

    if (!total) {
      h += '<div class="frcs-rp-none">' +
        '<p class="frcs-rp-none-sub">We couldn’t find anything for “' + esc(s.q) + '”. Try fewer words, check the spelling, or search by part number.</p>' +
        specialOrderHtml(s.q) +
        '<div class="frcs-label is-dark">Popular searches</div><div class="frcs-chips">' +
        CFG.popular.map(function (p) { return '<a class="frcs-chip is-light" href="' + esc(resultsUrl(p)) + '">' + esc(p) + '</a>'; }).join('') +
        '</div></div></section>';
      mount.innerHTML = h;
      return;
    }

    h += '<div class="frcs-rp-toolbar">' +
      '<button type="button" class="frcs-filter-btn" data-open-filters="1">' + ICON.filter +
      '<span class="frcs-fb-txt"><span class="frcs-fb-main">Filter &amp; Sort</span><span class="frcs-fb-sub">Brand \u00b7 Fits vehicle \u00b7 Price \u00b7 In stock</span></span>' +
      (chips.length ? '<b>' + chips.length + ' on</b>' : '') + '</button>' +
      '<div class="frcs-active">' + chips.map(function (c) {
        return '<button type="button" class="frcs-active-chip" data-rm="' + c[0] + '" data-val="' + esc(c[1]) + '">' + esc(c[2]) + ICON.close + '</button>';
      }).join('') + (chips.length > 1 ? '<button type="button" class="frcs-clear" data-clear="1">Clear all</button>' : '') + '</div>' +
      '<label class="frcs-sort-wrap"><span>Sort</span>' + sortSelect(s, 'frcs-sort-desk') + '</label>' +
      '</div>';

    h += '<div class="frcs-rp-body">' +
      '<aside class="frcs-rp-filters" aria-label="Filters"><div class="frcs-filters-head"><span>Filter &amp; sort</span><button type="button" class="frcs-filters-close" data-close-filters="1" aria-label="Close filters">' + ICON.close + '</button></div>' +
      '<div class="frcs-filters-scroll"><div class="frcs-facet frcs-sort-facet"><div class="frcs-facet-title">Sort</div>' + sortSelect(s, 'frcs-sort-mob') + '</div>' +
      facetsHtml(s, res.hits) + '</div>' +
      '<div class="frcs-filters-foot"><button type="button" class="frcs-clear-lg" data-clear="1"' + (chips.length ? '' : ' disabled') + '>Clear all</button><button type="button" class="frcs-apply" data-close-filters="1">Show ' + filtered.length.toLocaleString() + ' results</button></div>' +
      '</aside><div class="frcs-backdrop" data-close-filters="1"></div>' +
      '<div class="frcs-rp-main">';
    if (!filtered.length) {
      h += '<div class="frcs-rp-empty">No products match these filters. <button type="button" class="frcs-clear" data-clear="1">Clear filters</button></div>';
    } else {
      h += '<div class="frcs-grid">' + filtered.slice(0, s.shown).map(function (it) { return cardHtml(it, ms); }).join('') + '</div>';
      if (filtered.length > s.shown) {
        h += '<div class="frcs-more-row"><button type="button" class="frcs-load" data-load="1">Show ' + Math.min(CFG.perPage, filtered.length - s.shown) + ' more</button>' +
          '<span>Showing ' + s.shown + ' of ' + filtered.length.toLocaleString() + '</span></div>';
      }
      h += '<div class="frcs-rp-help">' + specialOrderHtml(s.q) + '</div>';
    }
    h += '</div></div></section>';
    var wasOpen = document.querySelector('.frcs-rp-filters.is-open');
    var scrollY = root.scrollY;
    mount.innerHTML = h;
    // On phones the filter panel lives directly under <body>, so theme wrappers (slide-out menus) can't trap or cover it.
    var portal = document.getElementById('frcs-portal');
    if (portal) portal.innerHTML = '';
    if (isMobile()) {
      if (!portal) { portal = document.createElement('div'); portal.id = 'frcs-portal'; portal.className = 'frcs'; document.body.appendChild(portal); }
      var aside = $('.frcs-rp-filters', mount), bd = $('.frcs-backdrop', mount);
      if (aside) portal.appendChild(aside);
      if (bd) portal.appendChild(bd);
      if (!portal.__frcsBound) bindResults(portal);
    }
    if (wasOpen) { var f = $('.frcs-rp-filters'); if (f) f.classList.add('is-open'); }
    if (!mount.__frcsBound) bindResults(mount);
    if (!RP.resizeBound) {
      RP.resizeBound = true;
      var lastMobile = isMobile();
      root.addEventListener('resize', debounce(function () { var nm = isMobile(); if (nm !== lastMobile && RP.res) { lastMobile = nm; document.documentElement.classList.remove('frcs-lock'); drawResults(); } }, 200));
    }
    root.scrollTo(root.scrollX, scrollY);
  }

  function bindResults(mount) {
    mount.__frcsBound = 1;
    mount.addEventListener('input', function (e) {
      if (!e.target.classList.contains('frcs-facet-find')) return;
      var needle = e.target.value.trim().toLowerCase();
      $$('.frcs-check', e.target.parentNode).forEach(function (row) {
        row.hidden = !!needle && row.textContent.toLowerCase().indexOf(needle) < 0;
      });
    });
    mount.addEventListener('change', function (e) {
      var t = e.target, s = RP.state;
      if (t.classList.contains('frcs-sort')) { s.sort = t.value; }
      else if (t.name === 'brand') { s.brand = t.checked ? s.brand.concat([t.value]) : s.brand.filter(function (b) { return b !== t.value; }); }
      else if (t.name === 'cat') { var v = +t.value; s.cat = t.checked ? s.cat.concat([v]) : s.cat.filter(function (c) { return c !== v; }); }
      else if (t.name === 'fit') { var fv = +t.value; s.fit = t.checked ? s.fit.concat([fv]) : s.fit.filter(function (c) { return c !== fv; }); }
      else if (t.name === 'stock') s.stock = t.checked;
      else if (t.name === 'sale') s.sale = t.checked;
      else return;
      s.shown = CFG.perPage;
      writeState(s); drawResults();
    });
    mount.addEventListener('click', function (e) {
      var t = e.target.closest('button, a[data-pid], [data-close-filters]');
      if (!t) return;
      var s = RP.state;
      if (t.hasAttribute('data-pid')) {
        var it = engine.items[+t.getAttribute('data-pid')];
        if (it) {
          track('select_item', { item_list_name: 'search results', items: [{ item_id: it.s || String(it.c), item_name: it.n }], search_term: s.q });
          commitLog(s.q, null, null, 'click', it.s || String(it.c));
          pushRecent(s.q);
        }
        return;
      }
      if (t.hasAttribute('data-wait-card')) {
        var wit = engine.items[+t.getAttribute('data-wait-card')];
        if (wit) {
          commitLog(s.q, null, null, 'waiting_list', wit.s || String(wit.c));
          root.location.href = productUrl(wit);
        }
        return;
      }
      if (t.hasAttribute('data-cart')) {
        var cit = engine.items[+t.getAttribute('data-cart')], ccard = t.closest('.frcs-card');
        if (e.target.closest('[data-step="-1"]')) removeOne(cit, ccard); else addToCart(cit, ccard);
        return;
      }
      if (t.hasAttribute('data-price')) { var k = t.getAttribute('data-price'); s.price = s.price === k ? '' : k; }
      else if (t.hasAttribute('data-rm')) {
        var f = t.getAttribute('data-rm'), v = t.getAttribute('data-val');
        if (f === 'brand') s.brand = s.brand.filter(function (b) { return b !== v; });
        if (f === 'cat') s.cat = s.cat.filter(function (c) { return String(c) !== v; });
        if (f === 'fit') s.fit = s.fit.filter(function (c) { return String(c) !== v; });
        if (f === 'stock') s.stock = false;
        if (f === 'sale') s.sale = false;
        if (f === 'price') s.price = '';
      }
      else if (t.hasAttribute('data-clear')) { s.brand = []; s.cat = []; s.fit = []; s.stock = false; s.sale = false; s.price = ''; }
      else if (t.hasAttribute('data-load')) { s.shown += CFG.perPage; drawResults(); return; }
      else if (t.hasAttribute('data-more')) {
        var wrap = t.previousElementSibling; if (wrap) { wrap.hidden = false; t.remove(); } return;
      }
      else if (t.hasAttribute('data-open-filters')) { $('.frcs-rp-filters').classList.add('is-open'); document.documentElement.classList.add('frcs-lock'); return; }
      else if (t.hasAttribute('data-close-filters')) { $('.frcs-rp-filters').classList.remove('is-open'); document.documentElement.classList.remove('frcs-lock'); return; }
      else return;
      s.shown = CFG.perPage;
      writeState(s); drawResults();
    });
  }

  /* =====================================================================
   * 7. LOADING AND START-UP
   * ===================================================================== */

  var readyQueue = [];
  function whenReady(fn) {
    if (engine) return fn();
    readyQueue.push(fn);
    ensureLoaded();
  }

  function ensureLoaded() {
    if (engine || loading || !CFG.indexUrl) return;
    var get;
    if (/\.js(\?|$)/.test(CFG.indexUrl)) {
      // Product data shipped as a script (window.FRCS_INDEX = {...}) for hosts that only accept .js files.
      get = new Promise(function (res, rej) {
        if (root.FRCS_INDEX) return res(root.FRCS_INDEX);
        var s = document.createElement('script');
        s.src = CFG.indexUrl; s.async = true;
        s.onload = function () { root.FRCS_INDEX ? res(root.FRCS_INDEX) : rej(new Error('no product data')); };
        s.onerror = function () { rej(new Error('product data failed to load')); };
        document.head.appendChild(s);
      });
    } else {
      get = fetch(CFG.indexUrl, { credentials: 'omit' }).then(function (r) { return r.json(); });
    }
    loading = get.then(function (data) {
      load(data);
      root.FRCS_INDEX = null;
    }).catch(function (e) { loading = null; if (root.console) console.warn('Fierce RC Search: could not load product data', e); });
  }

  // Styles can ship inside the script too (window.FRCS_CSS), so the whole search is one or two .js files.
  function injectCss() {
    if (!root.FRCS_CSS || document.getElementById('frcs-css')) return;
    var st = document.createElement('style');
    st.id = 'frcs-css';
    st.textContent = root.FRCS_CSS;
    document.head.appendChild(st);
  }

  function load(data) {
    engine = new Engine(data);
    if (data && data.cfg && data.cfg.log && !CFG.logUrl) CFG.logUrl = data.cfg.log;
    if (engine.popular.length) CFG.popular = engine.popular;
    var q = readyQueue; readyQueue = [];
    q.forEach(function (fn) { try { fn(); } catch (e) { if (root.console) console.error(e); } });
    if (isResultsPage()) renderResultsPage();
    return engine;
  }

  function isResultsPage() {
    return !!$(CFG.resultsMount) && (CFG.spa ? new URLSearchParams(root.location.search).has(CFG.queryParam) : root.location.pathname === CFG.resultsPath);
  }

  function injectFonts() {
    if (!CFG.fonts || $('#frcs-fonts')) return;
    var l = document.createElement('link');
    l.id = 'frcs-fonts'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Roboto+Condensed:ital,wght@0,600;0,700;1,700;1,800&family=Roboto+Mono:wght@500&display=swap';
    document.head.appendChild(l);
  }

  function init(opts) {
    readOwnerFlag();
    CFG = Object.assign({}, DEFAULTS, root.FRCS_CONFIG || {}, opts || {});
    injectCss();
    injectFonts();
    $$(CFG.inputSelector).forEach(bindInput);
    addCartBadge();
    if (isResultsPage()) whenReady(renderResultsPage);
    else if (CFG.indexUrl) {
      // Warm the data in the background once the page is idle.
      (root.requestIdleCallback || function (f) { setTimeout(f, 1500); })(ensureLoaded);
    }
    root.addEventListener('popstate', function () { if (CFG.spa && engine && isResultsPage()) renderResultsPage(); });
    return api;
  }

  var api = {
    init: init,
    load: load,
    Engine: Engine,
    _util: { prep: prep, textTokens: textTokens, compact: compact, stem: stem, damerau: damerau },
    get engine() { return engine; },
    search: function (q, o) { return engine ? engine.search(q, o) : null; }
  };

  if (typeof document !== 'undefined' && !root.FRCS_MANUAL) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(); });
    else init();
  }
  return api;
});
