/* ==========================================================================
   BUSINESS TYCOON TAP - TAB USAHA (Dashboard & Pemilih Kategori Bisnis)
   ========================================================================== */

import { CONFIG } from '../../core/config.js';
import { hasDOM, root, getEl } from '../../utils/dom.js';
import { state } from '../../core/state.js';
import { formatIntegerID, formatCurrencyValue } from '../../utils/format.js';

const businessScreen = getEl('business-screen');
const businessStartBtn = getEl('business-start-btn');
const businessCompanyList = getEl('business-company-list');
const businessCategoryScreen = getEl('business-category-screen');
const businessCategoryGrid = getEl('business-category-grid');
const businessDonutWrap = getEl('business-donut-wrap');
const businessDonutSvg = getEl('business-donut-svg');
const businessDonutCenterValue = getEl('business-donut-center-value');
const businessDonutCenterLabel = getEl('business-donut-center-label');
const businessDonutSegments =
  hasDOM && businessDonutSvg
    ? Array.from(businessDonutSvg.querySelectorAll('.business-donut__segment'))
    : [];
const roadmapModal = getEl('roadmap-modal');
const resetModal = getEl('reset-modal');
const offlineModal = getEl('offline-modal');

const DEFAULT_DONUT_TARGETS = businessDonutSegments.map(function (seg) {
  const target = Number(seg.getAttribute('data-target-pct'));
  return Number.isFinite(target) && target >= 0 ? target : 0;
});

const businessDonutAnimState = {
  rafId: null,
  pulseTimer: null,
  initialized: false,
  currentLengths: DEFAULT_DONUT_TARGETS.map(function () {
    return 0;
  }),
  targetLengths: DEFAULT_DONUT_TARGETS.slice(),
  currentCenterPct: DEFAULT_DONUT_TARGETS[0] || 0,
  targetCenterPct: DEFAULT_DONUT_TARGETS[0] || 0
};

let selectedBusinessCategory = null;
let isBusinessCategoryOpen = false;

function formatBusinessDonutPercent(pct) {
  const safe = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  return safe.toFixed(CONFIG.ALLOC_DECIMALS).replace('.', ',') + '%';
}

function applyBusinessDonutFrame(lengths, centerPct) {
  let offset = 0;
  businessDonutSegments.forEach(function (seg, idx) {
    const raw = Number(lengths[idx]);
    const len = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
    const remainder = Math.max(0, 100 - len);
    seg.setAttribute('stroke-dasharray', String(len) + ' ' + String(remainder));
    seg.setAttribute('stroke-dashoffset', String(-offset));
    offset += len;
  });

  if (businessDonutCenterValue) {
    businessDonutCenterValue.textContent = formatBusinessDonutPercent(centerPct);
  }
}

export function cancelBusinessDonutAnimation() {
  if (businessDonutAnimState.rafId !== null && typeof root.cancelAnimationFrame === 'function') {
    root.cancelAnimationFrame(businessDonutAnimState.rafId);
  }
  businessDonutAnimState.rafId = null;
}

function clearBusinessDonutPulse() {
  if (businessDonutAnimState.pulseTimer !== null) {
    clearTimeout(businessDonutAnimState.pulseTimer);
    businessDonutAnimState.pulseTimer = null;
  }
  if (businessDonutWrap) {
    businessDonutWrap.classList.remove('is-updating');
  }
}

function triggerBusinessDonutPulse() {
  if (!businessDonutWrap) return;
  businessDonutWrap.classList.remove('is-updating');
  void businessDonutWrap.offsetWidth;
  businessDonutWrap.classList.add('is-updating');
  if (businessDonutAnimState.pulseTimer !== null) {
    clearTimeout(businessDonutAnimState.pulseTimer);
  }
  businessDonutAnimState.pulseTimer = setTimeout(function () {
    businessDonutAnimState.pulseTimer = null;
    if (businessDonutWrap) {
      businessDonutWrap.classList.remove('is-updating');
    }
  }, CONFIG.DONUT_PULSE_MS);
}

/**
 * Menganimasikan segmen donat komposisi pendapatan Tab Usaha saat dibuka atau diperbarui.
 */
export function animateBusinessDonut(options) {
  if (!hasDOM || businessDonutSegments.length === 0) return false;
  const opts = options && typeof options === 'object' ? options : {};
  const fromZero = opts.fromZero === true;
  const targets =
    Array.isArray(opts.targets) && opts.targets.length === businessDonutSegments.length
      ? opts.targets.map(function (val) {
          const parsed = Number(val);
          return Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 0;
        })
      : DEFAULT_DONUT_TARGETS.slice();
  const centerPct = Number.isFinite(Number(opts.centerPct))
    ? Math.max(0, Math.min(100, Number(opts.centerPct)))
    : targets[0] || 0;

  if (typeof opts.centerLabel === 'string' && businessDonutCenterLabel) {
    businessDonutCenterLabel.textContent = opts.centerLabel;
  }

  const prevTargets = businessDonutAnimState.targetLengths;
  const hasChanged =
    !businessDonutAnimState.initialized ||
    Math.abs(centerPct - businessDonutAnimState.targetCenterPct) > CONFIG.DONUT_EPSILON ||
    targets.some(function (val, idx) {
      return Math.abs(val - (prevTargets[idx] || 0)) > CONFIG.DONUT_EPSILON;
    });

  const prefersReduced =
    typeof root.matchMedia === 'function' &&
    root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canAnimate = typeof root.requestAnimationFrame === 'function' && !prefersReduced;

  const fromLengths =
    fromZero || !businessDonutAnimState.initialized
      ? targets.map(function () {
          return 0;
        })
      : businessDonutAnimState.currentLengths.slice();
  const fromCenterPct =
    fromZero || !businessDonutAnimState.initialized ? 0 : businessDonutAnimState.currentCenterPct;

  businessDonutAnimState.targetLengths = targets.slice();
  businessDonutAnimState.targetCenterPct = centerPct;

  const shouldAnimate = canAnimate && (fromZero || hasChanged);

  if (!shouldAnimate) {
    cancelBusinessDonutAnimation();
    businessDonutAnimState.initialized = true;
    businessDonutAnimState.currentLengths = targets.slice();
    businessDonutAnimState.currentCenterPct = centerPct;
    applyBusinessDonutFrame(targets, centerPct);
    return false;
  }

  if (!fromZero && businessDonutAnimState.initialized && hasChanged) {
    triggerBusinessDonutPulse();
  }

  businessDonutAnimState.initialized = true;
  cancelBusinessDonutAnimation();

  if (fromZero) {
    businessDonutAnimState.currentLengths = fromLengths.slice();
    businessDonutAnimState.currentCenterPct = fromCenterPct;
    applyBusinessDonutFrame(fromLengths, fromCenterPct);
  }

  const startTs =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();

  function stepBusinessDonut(nowTs) {
    const rawProgress = (nowTs - startTs) / CONFIG.DONUT_ANIM_DURATION_MS;
    const clamped = Math.max(0, Math.min(1, rawProgress));
    const eased = 1 - Math.pow(1 - clamped, CONFIG.CHART_EASE_POWER);

    const frameLengths = targets.map(function (targetLen, idx) {
      return fromLengths[idx] + (targetLen - fromLengths[idx]) * eased;
    });
    const frameCenterPct = fromCenterPct + (centerPct - fromCenterPct) * eased;

    businessDonutAnimState.currentLengths = frameLengths;
    businessDonutAnimState.currentCenterPct = frameCenterPct;
    applyBusinessDonutFrame(frameLengths, frameCenterPct);

    if (clamped < 1) {
      businessDonutAnimState.rafId = root.requestAnimationFrame(stepBusinessDonut);
    } else {
      businessDonutAnimState.rafId = null;
      businessDonutAnimState.currentLengths = targets.slice();
      businessDonutAnimState.currentCenterPct = centerPct;
      applyBusinessDonutFrame(targets, centerPct);
    }
  }

  businessDonutAnimState.rafId = root.requestAnimationFrame(stepBusinessDonut);
  return true;
}

/**
 * Menampilkan hanya kategori usaha yang benar-benar dimiliki pemain.
 * Kategori yang sekadar dibuka atau dipilih tidak dianggap sebagai pembelian.
 */
export function renderBusinessCompanies() {
  if (!businessCompanyList) return;
  businessCompanyList.innerHTML = '';
  const owned = Array.isArray(state.ownedBusinesses) ? state.ownedBusinesses : [];
  owned.forEach(function (business) {
    const card = document.createElement('article');
    card.className = 'business-company-card';
    const top = document.createElement('div');
    top.className = 'business-company-card__top';
    const identity = document.createElement('div');
    identity.className = 'business-company-card__identity';
    const name = document.createElement('h3');
    name.textContent = business.category;
    const count = document.createElement('span');
    count.textContent = formatIntegerID(business.count || 1) + ' perusahaan';
    identity.appendChild(name);
    identity.appendChild(count);
    const icon = document.createElement('div');
    icon.className = 'business-company-card__icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = business.category.slice(0, 1).toUpperCase();
    const chevron = document.createElement('span');
    chevron.className = 'business-company-card__chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '›';
    top.appendChild(icon);
    top.appendChild(identity);
    top.appendChild(chevron);
    const income = document.createElement('div');
    income.className = 'business-company-card__income';
    const amount = document.createElement('strong');
    amount.textContent = '$' + formatCurrencyValue(business.incomePerHour || 0);
    const unit = document.createElement('span');
    unit.textContent = 'per jam';
    income.appendChild(amount);
    income.appendChild(unit);
    card.appendChild(top);
    card.appendChild(income);
    businessCompanyList.appendChild(card);
  });

  if (businessScreen && !businessScreen.hidden && businessDonutAnimState.initialized) {
    animateBusinessDonut();
  }
}

export function closeBusinessCategoryScreen() {
  isBusinessCategoryOpen = false;
  if (businessCategoryScreen) {
    businessCategoryScreen.hidden = true;
    businessCategoryScreen.classList.remove('screen--active');
  }
  if (businessScreen && state.activeTab === 'Business') {
    businessScreen.hidden = false;
    businessScreen.classList.add('screen--active');
    renderBusinessCompanies();
    animateBusinessDonut({ fromZero: true });
  }
}

export function resetBusinessNavigation() {
  isBusinessCategoryOpen = false;
  cancelBusinessDonutAnimation();
  clearBusinessDonutPulse();
  businessDonutAnimState.initialized = false;
  if (businessCategoryScreen) {
    businessCategoryScreen.hidden = true;
    businessCategoryScreen.classList.remove('screen--active');
  }
}

/**
 * Mengembalikan navigasi Tab Usaha satu langkah ke dasbor Usaha
 * ketika pengguna menekan tombol Tab Usaha lagi.
 */
export function stepBackBusinessNavigation() {
  if (state.activeTab !== 'Business') return false;
  if (isBusinessCategoryOpen || (businessCategoryScreen && !businessCategoryScreen.hidden)) {
    closeBusinessCategoryScreen();
    return true;
  }
  return false;
}

/**
 * Mendaftarkan event listener khusus tab Usaha (tombol mulai & pemilih kategori).
 */
export function bindBusinessEvents() {
  if (!hasDOM) return;

  if (businessStartBtn && businessCategoryScreen) {
    businessStartBtn.addEventListener('click', function () {
      isBusinessCategoryOpen = true;
      cancelBusinessDonutAnimation();
      clearBusinessDonutPulse();
      if (businessScreen) {
        businessScreen.hidden = true;
        businessScreen.classList.remove('screen--active');
      }
      businessCategoryScreen.hidden = false;
      businessCategoryScreen.classList.add('screen--active');
      const scrollEl = businessCategoryScreen.querySelector('.business-category-scroll');
      if (scrollEl) {
        scrollEl.scrollTop = 0;
      }
      if (businessCategoryGrid) {
        businessCategoryGrid.querySelectorAll('.business-category-card').forEach(function (card) {
          card.classList.remove('is-selected');
          card.setAttribute('aria-pressed', 'false');
        });
      }
    });
  }

  if (businessCategoryGrid) {
    businessCategoryGrid.addEventListener('click', function (event) {
      const card = event.target.closest('[data-business-category]');
      if (!card) return;
      selectedBusinessCategory = card.getAttribute('data-business-category');
      businessCategoryGrid.querySelectorAll('.business-category-card').forEach(function (item) {
        const selected = item === card;
        item.classList.toggle('is-selected', selected);
        item.setAttribute('aria-pressed', selected ? 'true' : 'false');
      });
    });
  }

  document.addEventListener('keydown', function (event) {
    if (
      event.key === 'Escape' &&
      (!roadmapModal || roadmapModal.hidden) &&
      (!resetModal || resetModal.hidden) &&
      (!offlineModal || offlineModal.hidden)
    ) {
      stepBackBusinessNavigation();
    }
  });
}
