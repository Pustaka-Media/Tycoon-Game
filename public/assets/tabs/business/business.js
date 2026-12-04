/* ==========================================================================
   BUSINESS TYCOON TAP - TAB USAHA (Dasbor & Pemilih Kategori Bisnis)
   ========================================================================== */

import { CONFIG } from '../../core/config.js';
import { hasDOM, root, getEl } from '../../utils/dom.js';
import { state } from '../../core/state.js';
import { formatIntegerID, formatCurrencyValue } from '../../utils/format.js';

const businessScreen = getEl('business-screen');
const businessHeaderMeta = getEl('business-header-meta');
const businessRevenueValue = getEl('business-revenue-value');
const businessUnitCount = getEl('business-unit-count');
const businessTopSector = getEl('business-top-sector');
const businessStartBtn = getEl('business-start-btn');
const businessEmptyStartBtn = getEl('business-empty-start-btn');
const businessEmptyState = getEl('business-empty-state');
const businessCompaniesCount = getEl('business-companies-count');
const businessCompanyList = getEl('business-company-list');
const businessCompositionList = getEl('business-composition-list');
const businessCompositionEmpty = getEl('business-composition-empty');
const businessCategoryScreen = getEl('business-category-screen');
const businessCategoryGrid = getEl('business-category-grid');
const businessDonutWrap = getEl('business-donut-wrap');
const businessDonutSvg = getEl('business-donut-svg');
const businessDonutCenter = getEl('business-donut-center');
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
  targetLengths: DEFAULT_DONUT_TARGETS.map(function () {
    return 0;
  }),
  currentCenterPct: 0,
  targetCenterPct: 0
};

let selectedBusinessCategory = null;
let focusedCompositionIndex = null;
let isBusinessCategoryOpen = false;

function formatBusinessDonutPercent(pct) {
  const safe = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  return safe.toFixed(CONFIG.ALLOC_DECIMALS).replace('.', ',') + '%';
}

/**
 * Menghitung ringkasan pendapatan, jumlah unit, dan distribusi sektor dari state.ownedBusinesses.
 */
export function getBusinessDashboardSummary() {
  const rawOwned = Array.isArray(state.ownedBusinesses) ? state.ownedBusinesses : [];
  const owned = rawOwned.filter(function (item) {
    return item && typeof item === 'object' && typeof item.category === 'string' && item.category.trim();
  });

  const sectorMap = new Map();
  let totalHourlyIncome = 0;
  let totalUnits = 0;

  owned.forEach(function (business) {
    const category = business.category.trim();
    const count = Math.max(1, Math.floor(Number(business.count) || 1));
    const income = Math.max(0, Number(business.incomePerHour) || 0);
    totalHourlyIncome += income;
    totalUnits += count;

    const existing = sectorMap.get(category) || { category: category, count: 0, incomePerHour: 0 };
    existing.count += count;
    existing.incomePerHour += income;
    sectorMap.set(category, existing);
  });

  const sortedSectors = Array.from(sectorMap.values()).sort(function (a, b) {
    return b.incomePerHour - a.incomePerHour || b.count - a.count;
  });

  const maxSlots = businessDonutSegments.length || CONFIG.BUSINESS_DONUT_SLOTS;
  const sectorsWithPct = sortedSectors.map(function (sector) {
    let pct = 0;
    if (totalHourlyIncome > 0) {
      pct = (sector.incomePerHour / totalHourlyIncome) * 100;
    } else if (totalUnits > 0) {
      pct = (sector.count / totalUnits) * 100;
    }
    return {
      category: sector.category,
      count: sector.count,
      incomePerHour: sector.incomePerHour,
      pct: Math.max(0, Math.min(100, pct))
    };
  });

  const targets = new Array(maxSlots).fill(0);
  const displayRows = sectorsWithPct.slice(0, maxSlots);
  if (sectorsWithPct.length > maxSlots) {
    const rest = sectorsWithPct.slice(maxSlots - 1);
    const otherIncome = rest.reduce(function (sum, item) {
      return sum + item.incomePerHour;
    }, 0);
    const otherCount = rest.reduce(function (sum, item) {
      return sum + item.count;
    }, 0);
    const otherPct = rest.reduce(function (sum, item) {
      return sum + item.pct;
    }, 0);
    displayRows.splice(maxSlots - 1, 1, {
      category: 'Sektor lainnya',
      count: otherCount,
      incomePerHour: otherIncome,
      pct: Math.max(0, Math.min(100, otherPct)),
      isOther: true
    });
  }

  displayRows.forEach(function (row, idx) {
    if (idx < maxSlots) {
      targets[idx] = row.pct;
    }
  });

  const topSector = displayRows[0] || null;

  return {
    owned: owned,
    totalHourlyIncome: totalHourlyIncome,
    totalUnits: totalUnits,
    sectors: displayRows,
    targets: targets,
    topSectorName: topSector ? topSector.category : null,
    centerPct: topSector ? topSector.pct : 0,
    centerLabel: topSector ? topSector.category : 'Belum aktif'
  };
}

function applyBusinessDonutHighlight(summary) {
  const hasFocus =
    focusedCompositionIndex !== null &&
    focusedCompositionIndex >= 0 &&
    focusedCompositionIndex < summary.sectors.length;

  businessDonutSegments.forEach(function (seg, idx) {
    const isActive = hasFocus && idx === focusedCompositionIndex;
    const isDimmed = hasFocus && idx !== focusedCompositionIndex;
    seg.classList.toggle('is-active', isActive);
    seg.classList.toggle('is-dimmed', isDimmed);
  });

  if (businessCompositionList) {
    businessCompositionList.querySelectorAll('.business-composition-row').forEach(function (row, idx) {
      const isActive = hasFocus && idx === focusedCompositionIndex;
      row.classList.toggle('is-active', isActive);
      row.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  if (businessDonutCenterValue && businessDonutCenterLabel) {
    if (hasFocus) {
      const activeSector = summary.sectors[focusedCompositionIndex];
      businessDonutCenterValue.textContent = formatBusinessDonutPercent(activeSector.pct);
      businessDonutCenterLabel.textContent = activeSector.category;
    } else {
      businessDonutCenterValue.textContent = formatBusinessDonutPercent(summary.centerPct);
      businessDonutCenterLabel.textContent = summary.centerLabel;
    }
  }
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
  const summary = getBusinessDashboardSummary();
  const hasExplicitTargets =
    Array.isArray(opts.targets) && opts.targets.length === businessDonutSegments.length;

  const targets = hasExplicitTargets
    ? opts.targets.map(function (val) {
        const parsed = Number(val);
        return Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 0;
      })
    : summary.targets.slice();

  const centerPct = Number.isFinite(Number(opts.centerPct))
    ? Math.max(0, Math.min(100, Number(opts.centerPct)))
    : hasExplicitTargets
      ? targets[0] || 0
      : summary.centerPct;

  const centerLabel =
    typeof opts.centerLabel === 'string'
      ? opts.centerLabel
      : hasExplicitTargets
        ? null
        : summary.centerLabel;

  if (typeof centerLabel === 'string' && businessDonutCenterLabel) {
    businessDonutCenterLabel.textContent = centerLabel;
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

  const shouldAnimate = canAnimate && (fromZero || hasChanged) && targets.some(function (v) { return v > 0; });

  if (!shouldAnimate) {
    cancelBusinessDonutAnimation();
    businessDonutAnimState.initialized = true;
    businessDonutAnimState.currentLengths = targets.slice();
    businessDonutAnimState.currentCenterPct = centerPct;
    applyBusinessDonutFrame(targets, centerPct);
    applyBusinessDonutHighlight(summary);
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
      applyBusinessDonutHighlight(summary);
    }
  }

  businessDonutAnimState.rafId = root.requestAnimationFrame(stepBusinessDonut);
  return true;
}

function renderCompositionRows(summary) {
  if (!businessCompositionList || !businessCompositionEmpty) return;

  if (summary.sectors.length === 0) {
    focusedCompositionIndex = null;
    businessCompositionList.innerHTML = '';
    businessCompositionList.hidden = true;
    businessCompositionEmpty.hidden = false;
    return;
  }

  if (focusedCompositionIndex !== null && focusedCompositionIndex >= summary.sectors.length) {
    focusedCompositionIndex = null;
  }

  businessCompositionEmpty.hidden = true;
  businessCompositionList.hidden = false;
  businessCompositionList.innerHTML = '';

  summary.sectors.forEach(function (sector, idx) {
    const rowBtn = document.createElement('button');
    rowBtn.type = 'button';
    rowBtn.className = 'business-composition-row';
    rowBtn.setAttribute('data-sector-idx', String(idx));
    rowBtn.setAttribute('aria-pressed', focusedCompositionIndex === idx ? 'true' : 'false');

    const left = document.createElement('span');
    left.className = 'business-composition-row__left';

    const swatch = document.createElement('span');
    swatch.className =
      'business-composition-row__swatch business-composition-row__swatch--' +
      (sector.isOther ? 'other' : String(idx));
    swatch.setAttribute('aria-hidden', 'true');

    const name = document.createElement('span');
    name.className = 'business-composition-row__name';
    name.textContent = sector.category + ' · ' + formatIntegerID(sector.count) + ' unit';

    left.appendChild(swatch);
    left.appendChild(name);

    const right = document.createElement('span');
    right.className = 'business-composition-row__right';

    const income = document.createElement('span');
    income.className = 'business-composition-row__income';
    income.textContent = '$' + formatCurrencyValue(sector.incomePerHour) + '/jam';

    const pct = document.createElement('strong');
    pct.className = 'business-composition-row__pct';
    pct.textContent = formatBusinessDonutPercent(sector.pct);

    right.appendChild(income);
    right.appendChild(pct);

    rowBtn.appendChild(left);
    rowBtn.appendChild(right);
    businessCompositionList.appendChild(rowBtn);
  });
}

/**
 * Merender seluruh ringkasan dasbor Usaha, komposisi sektor, dan daftar perusahaan yang dimiliki.
 */
export function renderBusinessCompanies() {
  const summary = getBusinessDashboardSummary();

  if (businessHeaderMeta) {
    businessHeaderMeta.textContent = formatIntegerID(summary.totalUnits) + ' unit aktif';
  }
  if (businessRevenueValue) {
    businessRevenueValue.textContent = '$' + formatCurrencyValue(summary.totalHourlyIncome);
  }
  if (businessUnitCount) {
    businessUnitCount.textContent = formatIntegerID(summary.totalUnits) + ' unit';
  }
  if (businessTopSector) {
    businessTopSector.textContent = summary.topSectorName || 'Belum ada';
  }
  if (businessCompaniesCount) {
    businessCompaniesCount.textContent = formatIntegerID(summary.owned.length) + ' kategori';
  }

  if (businessDonutSvg) {
    if (summary.sectors.length === 0) {
      businessDonutSvg.setAttribute(
        'aria-label',
        'Diagram komposisi pendapatan usaha belum aktif karena belum ada unit usaha'
      );
    } else {
      const desc = summary.sectors
        .map(function (sector) {
          return sector.category + ' ' + formatBusinessDonutPercent(sector.pct);
        })
        .join(', ');
      businessDonutSvg.setAttribute('aria-label', 'Diagram komposisi: ' + desc);
    }
  }

  renderCompositionRows(summary);
  applyBusinessDonutHighlight(summary);

  if (businessCompanyList && businessEmptyState) {
    businessCompanyList.innerHTML = '';
    if (summary.owned.length === 0) {
      businessCompanyList.hidden = true;
      businessEmptyState.hidden = false;
    } else {
      businessEmptyState.hidden = true;
      businessCompanyList.hidden = false;
      summary.owned.forEach(function (business) {
        const card = document.createElement('article');
        card.className = 'business-company-card';

        const top = document.createElement('div');
        top.className = 'business-company-card__top';

        const icon = document.createElement('div');
        icon.className = 'business-company-card__icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = business.category.trim().slice(0, 1).toUpperCase();

        const identity = document.createElement('div');
        identity.className = 'business-company-card__identity';
        const name = document.createElement('h3');
        name.textContent = business.category;
        const count = document.createElement('span');
        count.textContent = formatIntegerID(business.count || 1) + ' unit beroperasi';
        identity.appendChild(name);
        identity.appendChild(count);

        const right = document.createElement('div');
        right.className = 'business-company-card__right';
        const amount = document.createElement('strong');
        amount.textContent = '$' + formatCurrencyValue(business.incomePerHour || 0);
        const unit = document.createElement('span');
        unit.textContent = 'per jam';
        right.appendChild(amount);
        right.appendChild(unit);

        top.appendChild(icon);
        top.appendChild(identity);
        top.appendChild(right);
        card.appendChild(top);
        businessCompanyList.appendChild(card);
      });
    }
  }

  if (businessScreen && !businessScreen.hidden && businessDonutAnimState.initialized) {
    animateBusinessDonut();
  }
}

function openBusinessCategoryScreen() {
  if (!businessCategoryScreen) return;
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
  focusedCompositionIndex = null;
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
 * Mendaftarkan event listener khusus tab Usaha (tombol mulai, interaksi donat & pemilih kategori).
 */
export function bindBusinessEvents() {
  if (!hasDOM) return;

  if (businessStartBtn && businessCategoryScreen) {
    businessStartBtn.addEventListener('click', openBusinessCategoryScreen);
  }
  if (businessEmptyStartBtn && businessCategoryScreen) {
    businessEmptyStartBtn.addEventListener('click', openBusinessCategoryScreen);
  }

  if (businessCompositionList) {
    businessCompositionList.addEventListener('click', function (event) {
      const row = event.target.closest('[data-sector-idx]');
      if (!row) return;
      const idx = Number(row.getAttribute('data-sector-idx'));
      if (!Number.isInteger(idx)) return;
      focusedCompositionIndex = focusedCompositionIndex === idx ? null : idx;
      applyBusinessDonutHighlight(getBusinessDashboardSummary());
    });
  }

  if (businessDonutSvg) {
    businessDonutSegments.forEach(function (seg, idx) {
      seg.addEventListener('click', function () {
        const summary = getBusinessDashboardSummary();
        if (idx >= summary.sectors.length) return;
        focusedCompositionIndex = focusedCompositionIndex === idx ? null : idx;
        applyBusinessDonutHighlight(summary);
      });
    });
  }

  if (businessDonutCenter) {
    businessDonutCenter.addEventListener('click', function () {
      if (focusedCompositionIndex === null) return;
      focusedCompositionIndex = null;
      applyBusinessDonutHighlight(getBusinessDashboardSummary());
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
