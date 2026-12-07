(function () {
  'use strict';

  var CHAPTER_IDS = ['overview', 'experience', 'publications', 'education', 'contact'];
  var STAGE_LABELS = ['TOPOGRAPHY', 'QUALITY GATE', 'LATENT CLUSTERS', 'TRAJECTORIES', 'HORIZON'];

  // Progressive light-blue aurora keyframes across chapters 0..4
  var GRAD_STOPS = [
    // [baseRGB, orb1RGB (sky), orb2RGB (periwinkle), orb3RGB (cyan), dxPx, dyPx]
    { base: [245, 248, 255], o1: [120, 190, 255], o2: [107, 134, 255], o3: [134, 226, 255], dx: 0,   dy: 0   }, // 0: Overview
    { base: [240, 246, 255], o1: [104, 178, 255], o2: [92,  122, 255], o3: [118, 214, 255], dx: 24,  dy: -18 }, // 1: Experience
    { base: [244, 247, 255], o1: [132, 194, 255], o2: [124, 148, 255], o3: [152, 228, 255], dx: -16, dy: 14  }, // 2: Publications (airy)
    { base: [236, 244, 255], o1: [96,  188, 255], o2: [80,  114, 255], o3: [102, 224, 255], dx: 28,  dy: 22  }, // 3: Projects
    { base: [234, 241, 255], o1: [112, 178, 255], o2: [88,  112, 255], o3: [138, 218, 255], dx: -22, dy: -16 }  // 4: Contact
  ];

  var EMAIL = 'cxfb1t@163.com';

  var BIBTEX = {
    autodesign: '@article{luo2026autodesign,\n  title={AutoDesign: Meta-Harness Optimization for Long-Horizon Agentic Design},\n  author={Luo, Yaxin and Jiang, Haobin and Zou, Jialv and Huang, Xu and Yan, Wenhao and Li, Haodong and Yue, Zhengrong and Li, Jing and Chen, Xiaofu and Zhao, Xiaohan and others},\n  journal={arXiv preprint arXiv:2608.13560},\n  year={2026}\n}',
    color: '@inproceedings{chen2026canonical,\n  title={Canonical Color as a Lens into Concept Decodability in Vision Encoders and VLMs},\n  author={Chen, Xiaofu and Frank, Stella and Kementchedjhieva, Yova},\n  booktitle={Proceedings of the Conference on Empirical Methods in Natural Language Processing (EMNLP)},\n  year={2026}\n}',
    vlmwords: '@inproceedings{shahgir2026vlms,\n  title={VLMs Need Words: Vision Language Models Ignore Visual Detail in Favor of Semantic Anchors},\n  author={Shahgir, Haz Sameen and Chen, Xiaofu and Fu, Yu and Shayegani, Erfan and Abu-Ghazaleh, Nael and Kementchedjhieva, Yova and Dong, Yue},\n  booktitle={Conference on Language Modeling (COLM)},\n  year={2026}\n}',
    specs: '@inproceedings{chen2025specs,\n  title={SPECS: Specificity-Enhanced CLIPScore for Long Image Caption Evaluation},\n  author={Chen, Xiaofu and Salazar, Israfel and Kementchedjhieva, Yova},\n  booktitle={Proceedings of the Conference on Empirical Methods in Natural Language Processing (EMNLP)},\n  year={2025}\n}',
    dvin: '@inproceedings{chen2025dvin,\n  title={DViN: Dynamic Visual Routing Network for Weakly Supervised Referring Expression Comprehension},\n  author={Chen, Xiaofu and Luo, Yaxin and Luo, Gen and Ji, Jiayi and Ding, Henghui and Zhou, Yiyi},\n  booktitle={Proceedings of the IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR)},\n  year={2025}\n}',
    iotj: '@article{chen2025blockchain,\n  title={Blockchain-Driven Distributed Edge Intelligence for Enhanced Internet of Vehicles},\n  author={Chen, Xiaofu and Meng, Weizhi and Huang, Heyang},\n  journal={IEEE Internet of Things Journal},\n  volume={12},\n  number={5},\n  pages={4773--4782},\n  year={2025},\n  doi={10.1109/JIOT.2024.3492074}\n}',
    apl: '@inproceedings{luo2024apl,\n  title={APL: Anchor-based Prompt Learning for One-stage Weakly Supervised Referring Expression Comprehension},\n  author={Luo, Yaxin and Ji, Jiayi and Chen, Xiaofu and Zhang, Yuxin and Ren, Tianhe and Luo, Gen},\n  booktitle={European Conference on Computer Vision (ECCV)},\n  year={2024}\n}'
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerpRgb(a, b, f) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * f),
      Math.round(a[1] + (b[1] - a[1]) * f),
      Math.round(a[2] + (b[2] - a[2]) * f)
    ];
  }

  var toastTimer = 0;
  function showToast(msg) {
    var el = byId('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.classList.remove('is-show');
    }, 2200);
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg);
      }).catch(function () {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg);
    } catch (e) {
      showToast('Copy unavailable');
    }
    document.body.removeChild(ta);
  }

  function init() {
    var root = document.documentElement;
    var topbar = byId('topbar');
    var topNav = byId('top-nav');
    var navUnderline = byId('nav-underline');
    var navLinks = Array.prototype.slice.call(document.querySelectorAll('.nav-link'));
    var navProgress = byId('nav-progress');
    var navStage = byId('nav-stage');
    var metaTheme = byId('meta-theme');
    var chapters = CHAPTER_IDS.map(function (id) { return byId(id); }).filter(Boolean);
    var parallaxEls = Array.prototype.slice.call(document.querySelectorAll('[data-parallax]'));
    var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var activeIdx = 0;
    var smoothProgress = 0;
    var scrollAnimId = 0;

    function syncUnderline(instant) {
      if (!topNav || !navUnderline) return;
      var activeLink = navLinks[activeIdx];
      if (!activeLink) return;
      var x = activeLink.offsetLeft;
      var w = activeLink.offsetWidth;
      if (instant) navUnderline.style.transition = 'none';
      navUnderline.style.width = w + 'px';
      navUnderline.style.transform = 'translate3d(' + x + 'px, 0, 0)';
      if (instant) {
        void navUnderline.offsetWidth;
        navUnderline.style.transition = '';
      }
      if (topNav.scrollWidth > topNav.clientWidth + 2) {
        topNav.scrollTo({
          left: Math.max(0, x - topNav.clientWidth / 2 + w / 2),
          behavior: instant ? 'auto' : 'smooth'
        });
      }
    }

    function applyBackground(p01) {
      var s = clamp(p01, 0, 1) * 4;
      var i0 = Math.floor(s);
      var i1 = Math.min(i0 + 1, 4);
      var f = s - i0;
      var A = GRAD_STOPS[i0];
      var B = GRAD_STOPS[i1];

      var base = lerpRgb(A.base, B.base, f);
      var o1 = lerpRgb(A.o1, B.o1, f);
      var o2 = lerpRgb(A.o2, B.o2, f);
      var o3 = lerpRgb(A.o3, B.o3, f);
      var dx = A.dx + (B.dx - A.dx) * f;
      var dy = A.dy + (B.dy - A.dy) * f;

      var baseRgbStr = base[0] + ',' + base[1] + ',' + base[2];
      root.style.setProperty('--bg-base', 'rgb(' + baseRgbStr + ')');
      root.style.setProperty('--bg-rgb', baseRgbStr);
      root.style.setProperty('--orb1', o1[0] + ',' + o1[1] + ',' + o1[2]);
      root.style.setProperty('--orb2', o2[0] + ',' + o2[1] + ',' + o2[2]);
      root.style.setProperty('--orb3', o3[0] + ',' + o3[1] + ',' + o3[2]);
      root.style.setProperty('--orb-dx', dx.toFixed(1) + 'px');
      root.style.setProperty('--orb-dy', dy.toFixed(1) + 'px');
      if (metaTheme) metaTheme.setAttribute('content', 'rgb(' + baseRgbStr + ')');
    }

    function detectActiveChapter() {
      var viewMid = window.scrollY + window.innerHeight * 0.42;
      var best = 0;
      var bestDist = Infinity;
      for (var i = 0; i < chapters.length; i++) {
        var top = chapters[i].offsetTop;
        var h = chapters[i].offsetHeight;
        var mid = top + Math.min(h * 0.45, window.innerHeight * 0.5);
        var dist = Math.abs(viewMid - mid);
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      }
      if (best !== activeIdx) {
        activeIdx = best;
        navLinks.forEach(function (link, i) {
          link.classList.toggle('is-active', i === activeIdx);
        });
        if (navProgress) {
          navProgress.textContent = '0' + (activeIdx + 1) + ' / 0' + chapters.length;
        }
        if (navStage) {
          navStage.textContent = STAGE_LABELS[activeIdx] || '';
        }
        syncUnderline(false);
      }
    }

    function updateParallax() {
      if (reducedMotion) return;
      var vh = window.innerHeight || 800;
      for (var i = 0; i < parallaxEls.length; i++) {
        var el = parallaxEls[i];
        var amt = parseFloat(el.getAttribute('data-parallax') || '12');
        var rect = el.getBoundingClientRect();
        var centerRatio = (rect.top + rect.height * 0.5 - vh * 0.5) / vh;
        var dy = clamp(centerRatio * amt, -amt, amt);
        el.style.transform = 'translate3d(0,' + dy.toFixed(1) + 'px,0)';
      }
    }

    var prevFrameMs = performance.now();
    function frame(nowMs) {
      var dt = clamp(((nowMs || performance.now()) - prevFrameMs) * 0.001, 0.001, 0.08);
      prevFrameMs = nowMs || performance.now();
      var damp = reducedMotion ? 1.0 : (1.0 - Math.exp(-10.0 * dt));

      var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      var raw = clamp(window.scrollY / maxScroll, 0, 1);
      var prev = smoothProgress;
      smoothProgress += (raw - smoothProgress) * damp;
      if (Math.abs(raw - smoothProgress) < 0.0004) smoothProgress = raw;

      var vel = smoothProgress - prev;
      if (window.EvalField && window.EvalField.setScroll) {
        window.EvalField.setScroll(smoothProgress, vel, false);
      }

      applyBackground(smoothProgress);
      if (topbar) topbar.classList.toggle('is-scrolled', window.scrollY > 24);
      detectActiveChapter();
      updateParallax();

      window.requestAnimationFrame(frame);
    }

    /* ---------- Smooth EaseInOutQuart Scroll-To-Chapter ---------- */
    function cancelScrollAnim() {
      if (scrollAnimId) {
        window.cancelAnimationFrame(scrollAnimId);
        scrollAnimId = 0;
      }
    }

    function scrollToChapter(id) {
      var target = byId(id);
      if (!target) return;
      cancelScrollAnim();

      var startY = window.scrollY;
      var targetY = id === 'overview' ? 0 : Math.max(0, target.offsetTop);
      var diff = targetY - startY;

      if (reducedMotion || Math.abs(diff) < 2) {
        window.scrollTo(0, targetY);
        return;
      }

      var duration = clamp(520 + Math.abs(diff) * 0.14, 580, 920);
      var t0 = 0;

      function easeInOutQuart(x) {
        return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
      }

      function step(now) {
        if (!t0) t0 = now;
        var p = clamp((now - t0) / duration, 0, 1);
        window.scrollTo(0, startY + diff * easeInOutQuart(p));
        if (p < 1) {
          scrollAnimId = window.requestAnimationFrame(step);
        } else {
          scrollAnimId = 0;
          if (window.history && window.history.replaceState) {
            window.history.replaceState(null, '', '#' + id);
          }
        }
      }
      scrollAnimId = window.requestAnimationFrame(step);
    }

    window.addEventListener('wheel', cancelScrollAnim, { passive: true });
    window.addEventListener('touchstart', cancelScrollAnim, { passive: true });

    document.addEventListener('click', function (e) {
      var scrollBtn = e.target.closest('[data-scroll-to]');
      if (scrollBtn) {
        scrollToChapter(scrollBtn.getAttribute('data-scroll-to'));
        return;
      }

      var bibBtn = e.target.closest('[data-copy-bib]');
      if (bibBtn) {
        var key = bibBtn.getAttribute('data-copy-bib');
        if (BIBTEX[key]) copyText(BIBTEX[key], 'BibTeX copied to clipboard');
        return;
      }

      if (e.target.closest('#copy-email-btn')) {
        copyText(EMAIL, 'Copied ' + EMAIL);
      }
    });

    /* ---------- Experience Accordions ---------- */
    var expList = byId('exp-accordion');
    if (expList) {
      expList.addEventListener('click', function (e) {
        var trigger = e.target.closest('.acc-trigger');
        if (!trigger) return;
        var item = trigger.closest('.acc-item');
        if (!item) return;
        var open = item.classList.toggle('is-open');
        trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }

    /* ---------- Publications Accordions & Filters ---------- */
    var pubTable = byId('pub-table');
    if (pubTable) {
      function togglePub(mainEl) {
        var item = mainEl.closest('.pub-item');
        if (!item) return;
        var open = item.classList.toggle('is-open');
        mainEl.setAttribute('aria-expanded', open ? 'true' : 'false');
      }
      pubTable.addEventListener('click', function (e) {
        if (e.target.closest('a')) return;
        var mainEl = e.target.closest('.pub-main');
        if (mainEl) togglePub(mainEl);
      });
      pubTable.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var mainEl = e.target.closest('.pub-main');
        if (mainEl) {
          e.preventDefault();
          togglePub(mainEl);
        }
      });
    }

    var filterBtns = Array.prototype.slice.call(document.querySelectorAll('[data-pub-filter]'));
    filterBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-pub-filter');
        filterBtns.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        if (!pubTable) return;
        pubTable.querySelectorAll('.pub-item').forEach(function (item) {
          var isFirst = item.getAttribute('data-first') === 'true';
          item.hidden = mode === 'first' && !isFirst;
        });
      });
    });

    /* ---------- Keyboard Shortcuts (1–5) ---------- */
    document.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;
      if (e.key >= '1' && e.key <= '5') {
        scrollToChapter(CHAPTER_IDS[Number(e.key) - 1]);
      }
    });

    /* ---------- Desktop Pointer Ring & 3D Card Tilt ---------- */
    var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    var ring = byId('cursor-ring');
    if (finePointer && !reducedMotion) {
      if (ring) {
        var hx = -100, hy = -100, tx = -100, ty = -100, active = false;
        window.addEventListener('pointermove', function (e) {
          tx = e.clientX;
          ty = e.clientY;
          if (!active) {
            hx = tx;
            hy = ty;
            active = true;
            ring.classList.add('is-visible');
          }
          var over = e.target && e.target.closest && e.target.closest('a, button, [role="button"]');
          ring.classList.toggle('is-hover', Boolean(over));
        }, { passive: true });
        window.addEventListener('pointerleave', function () {
          active = false;
          ring.classList.remove('is-visible');
        }, { passive: true });
        (function loopRing() {
          if (active) {
            hx += (tx - hx) * 0.22;
            hy += (ty - hy) * 0.22;
            ring.style.transform = 'translate3d(' + hx.toFixed(1) + 'px,' + hy.toFixed(1) + 'px,0)';
          }
          window.requestAnimationFrame(loopRing);
        })();
      }
    }

    /* ---------- Initial Chapter / Hash Position ---------- */
    function resolveInitialChapter() {
      var q = window.location.search.match(/[?&]chapter=([0-4])/);
      if (q) return Number(q[1]);
      var h = (window.location.hash || '').replace('#', '').toLowerCase();
      var hi = CHAPTER_IDS.indexOf(h);
      return hi !== -1 ? hi : 0;
    }

    var initIdx = resolveInitialChapter();
    if (initIdx > 0 && chapters[initIdx]) {
      window.scrollTo(0, chapters[initIdx].offsetTop);
    }
    var initMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    smoothProgress = clamp(window.scrollY / initMax, 0, 1);
    if (window.EvalField && window.EvalField.setScroll) {
      window.EvalField.setScroll(smoothProgress, 0, true);
    }
    applyBackground(smoothProgress);
    activeIdx = initIdx;
    navLinks.forEach(function (link, i) { link.classList.toggle('is-active', i === activeIdx); });
    if (navProgress) navProgress.textContent = '0' + (activeIdx + 1) + ' / 0' + chapters.length;
    if (navStage) navStage.textContent = STAGE_LABELS[activeIdx] || '';
    syncUnderline(true);

    window.addEventListener('resize', function () { syncUnderline(true); }, { passive: true });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { syncUnderline(true); });
    }
    window.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
