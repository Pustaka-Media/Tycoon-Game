/* ==========================================================================
   BUSINESS TYCOON TAP - TAB USAHA (Dasbor Pendapatan & Pemilih Kategori)
   ========================================================================== */

import { CONFIG } from '../../core/config.js';
import { hasDOM, root, getEl } from '../../utils/dom.js';
import { state, getBusinessConfigByIdOrName, saveState } from '../../core/state.js';
import {
  formatCurrencyValue,
  formatFullCurrencyValue,
  formatIntegerID
} from '../../utils/format.js';
import { triggerHaptic, playCoinBlip, showToast } from '../../components/feedback.js';
import { checkMilestones } from '../../components/milestones.js';
import { renderStats, renderUpgrades } from '../earnings/earnings.js';

const businessScreen = getEl('business-screen');
const businessHeaderMeta = getEl('business-header-meta');
const businessRevenueValue = getEl('business-revenue-value');
const businessUnitCount = getEl('business-unit-count');
const businessTopSector = getEl('business-top-sector');
const businessChartSubtitle = getEl('business-chart-subtitle');
const businessDonutWrap = getEl('business-donut-wrap');
const businessDonutCenter = getEl('business-donut-center');
const businessDonutCenterValue = getEl('business-donut-center-value');
const businessDonutCenterLabel = getEl('business-donut-center-label');
const businessCompositionList = getEl('business-composition-list');
const businessCompositionEmpty = getEl('business-composition-empty');
const businessStartBtn = getEl('business-start-btn');
const businessEmptyStartBtn = getEl('business-empty-start-btn');
const businessCategoryScreen = getEl('business-category-screen');
const businessCategoryBalance = getEl('business-category-balance');
const businessCategoryGrid = getEl('business-category-grid');
const businessCategoryFooter = getEl('business-category-footer');
const businessSelectedName = getEl('business-selected-name');
const businessSelectedIncome = getEl('business-selected-income');
const businessSelectedOwned = getEl('business-selected-owned');
const businessBuyBtn = getEl('business-buy-btn');
const businessCompanyList = getEl('business-company-list');
const businessEmptyState = getEl('business-empty-state');
const businessCompaniesCount = getEl('business-companies-count');
const roadmapModal = getEl('roadmap-modal');
const resetModal = getEl('reset-modal');
const offlineModal = getEl('offline-modal');

const businessDonutSegments = hasDOM
  ? Array.from(document.querySelectorAll('#business-donut-svg .business-donut__segment'))
  : [];

let businessDonutFrameId = null;
let businessDonutPulseTimer = null;
let selectedBusinessCategory = null;
let focusedCompositionIndex = null;
let currentRenderedPcts = [];
let currentRenderedCenterPct = 0;
let businessHistoryPushed = false;

function formatDonutPercent(value) {
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  return clamped.toFixed(CONFIG.ALLOC_DECIMALS).replace('.', ',') + '%';
}

function normalizeOwnedBusiness(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const cfg = getBusinessConfigByIdOrName(entry.id || entry.category);
  const rawCat = typeof entry.category === 'string' ? entry.category.trim() : '';
  const category = cfg ? cfg.name : rawCat;
  if (!category) return null;
  const count = Math.max(1, Math.floor(Number(entry.count) || 1));
  const rawIncome = Number(entry.incomePerHour);
  const fallbackIncome = cfg ? cfg.baseIncomePerHour * count : 0;
  const incomePerHour =
    Number.isFinite(rawIncome) && rawIncome >= 0 ? rawIncome : fallbackIncome;
  return {
    id: cfg ? cfg.id : null,
    iconId: cfg ? cfg.iconId : null,
    category: category,
    count: count,
    incomePerHour: Math.round(incomePerHour * 100) / 100
  };
}

/**
 * Mengambil konfigurasi kategori usaha dari CONFIG berdasarkan ID atau nama.
 */
export function getBusinessCategoryConfig(categoryOrId) {
  return getBusinessConfigByIdOrName(categoryOrId);
}

/**
 * Menghitung jumlah unit yang sudah dimiliki pada satu kategori usaha.
 */
export function getBusinessOwnedCount(categoryOrId) {
  const cfg = getBusinessConfigByIdOrName(categoryOrId);
  const targetName = cfg
    ? cfg.name.toLowerCase()
    : typeof categoryOrId === 'string'
      ? categoryOrId.trim().toLowerCase()
      : '';
  if (!targetName || !Array.isArray(state.ownedBusinesses)) return 0;

  let total = 0;
  state.ownedBusinesses.forEach(function (entry) {
    const normalized = normalizeOwnedBusiness(entry);
    if (normalized && normalized.category.toLowerCase() === targetName) {
      total += normalized.count;
    }
  });
  return total;
}

/**
 * Menghitung biaya pendirian unit berikutnya untuk satu kategori usaha.
 */
export function getBusinessNextUnitCost(categoryOrId) {
  const cfg = getBusinessConfigByIdOrName(categoryOrId);
  if (!cfg) return Infinity;
  const ownedCount = getBusinessOwnedCount(cfg.id);
  const rawCost = cfg.baseCost * Math.pow(CONFIG.BUSINESS_COST_GROWTH, ownedCount);
  return Math.round(rawCost * 100) / 100;
}

/**
 * Menghitung ringkasan metrik dasbor Usaha & komposisi sektor dari state.ownedBusinesses.
 */
export function getBusinessDashboardSummary() {
  const rawList = Array.isArray(state.ownedBusinesses) ? state.ownedBusinesses : [];
  const aggregatedMap = new Map();
  let totalUnits = 0;
  let totalHourlyIncome = 0;

  rawList.forEach(function (item) {
    const normalized = normalizeOwnedBusiness(item);
    if (!normalized) return;
    totalUnits += normalized.count;
    totalHourlyIncome += normalized.incomePerHour;

    const prev = aggregatedMap.get(normalized.category);
    if (prev) {
      prev.count += normalized.count;
      prev.incomePerHour = Math.round((prev.incomePerHour + normalized.incomePerHour) * 100) / 100;
    } else {
      aggregatedMap.set(normalized.category, {
        id: normalized.id,
        iconId: normalized.iconId,
        category: normalized.category,
        count: normalized.count,
        incomePerHour: normalized.incomePerHour
      });
    }
  });

  const owned = Array.from(aggregatedMap.values());
  const uniqueCategoryCount = aggregatedMap.size;
  totalHourlyIncome = Math.round(totalHourlyIncome * 100) / 100;

  const sortedSectors = owned
    .map(function (item) {
      return {
        category: item.category,
        incomePerHour: item.incomePerHour,
        units: item.count,
        isOther: false
      };
    })
    .sort(function (a, b) {
      if (b.incomePerHour !== a.incomePerHour) return b.incomePerHour - a.incomePerHour;
      return b.units - a.units;
    });

  const maxSlots = CONFIG.BUSINESS_DONUT_SLOTS;
  let displaySectors = sortedSectors;

  if (sortedSectors.length > maxSlots) {
    const headCount = maxSlots - 1;
    const head = sortedSectors.slice(0, headCount);
    const tail = sortedSectors.slice(headCount);
    let otherIncome = 0;
    let otherUnits = 0;
    tail.forEach(function (s) {
      otherIncome += s.incomePerHour;
      otherUnits += s.units;
    });
    displaySectors = head.concat([
      {
        category: 'Sektor lainnya',
        incomePerHour: Math.round(otherIncome * 100) / 100,
        units: otherUnits,
        isOther: true
      }
    ]);
  }

  const denominator = totalHourlyIncome > 0 ? totalHourlyIncome : totalUnits;
  const sectors = displaySectors.map(function (s) {
    const basis = totalHourlyIncome > 0 ? s.incomePerHour : s.units;
    const pct = denominator > 0 ? (basis / denominator) * 100 : 0;
    return {
      category: s.category,
      incomePerHour: s.incomePerHour,
      units: s.units,
      isOther: s.isOther,
      pct: Math.max(0, Math.min(100, pct))
    };
  });

  const targets = [];
  for (let i = 0; i < maxSlots; i += 1) {
    targets.push(sectors[i] ? Math.round(sectors[i].pct * 100) / 100 : 0);
  }
  const topSectorName = sectors.length > 0 ? sectors[0].category : null;
  const centerPct = sectors.length > 0 ? targets[0] : 0;

  return {
    owned: owned,
    uniqueCategoryCount: uniqueCategoryCount,
    totalUnits: totalUnits,
    totalHourlyIncome: totalHourlyIncome,
    topSectorName: topSectorName,
    targets: targets,
    centerPct: centerPct,
    sectors: sectors
  };
}

/**
 * Mengembalikan total pendapatan usaha per jam aktif untuk loop pasif & bonus offline.
 */
export function getTotalBusinessHourlyIncome() {
  return getBusinessDashboardSummary().totalHourlyIncome;
}

/**
 * Mendirikan unit baru atau menambah unit pada kategori usaha yang dipilih.
 */
export function buyBusiness(categoryOrId) {
  const cfg = getBusinessConfigByIdOrName(categoryOrId);
  if (!cfg) return false;

  const cost = getBusinessNextUnitCost(cfg.id);
  if (!Number.isFinite(cost) || state.balance < cost) {
    return false;
  }

  if (!Array.isArray(state.ownedBusinesses)) {
    state.ownedBusinesses = [];
  }

  const ownedBefore = getBusinessOwnedCount(cfg.id);
  state.balance = Math.round((state.balance - cost) * 100) / 100;

  let targetEntry = null;
  for (let i = 0; i < state.ownedBusinesses.length; i += 1) {
    const item = state.ownedBusinesses[i];
    const itemCfg = item ? getBusinessConfigByIdOrName(item.id || item.category) : null;
    if (itemCfg && itemCfg.id === cfg.id) {
      if (!targetEntry) {
        targetEntry = item;
      } else {
        targetEntry.count = Math.max(1, Math.floor(Number(targetEntry.count) || 1)) +
          Math.max(1, Math.floor(Number(item.count) || 1));
        targetEntry.incomePerHour = Math.round(
          ((Number(targetEntry.incomePerHour) || 0) + (Number(item.incomePerHour) || 0)) * 100
        ) / 100;
        state.ownedBusinesses.splice(i, 1);
        i -= 1;
      }
    }
  }

  if (targetEntry) {
    targetEntry.id = cfg.id;
    targetEntry.category = cfg.name;
    targetEntry.count = Math.max(1, Math.floor(Number(targetEntry.count) || 1)) + 1;
    targetEntry.incomePerHour = Math.round(
      ((Number(targetEntry.incomePerHour) || 0) + cfg.baseIncomePerHour) * 100
    ) / 100;
  } else {
    state.ownedBusinesses.push({
      id: cfg.id,
      category: cfg.name,
      count: 1,
      incomePerHour: cfg.baseIncomePerHour,
      purchasedAt: Date.now()
    });
  }

  playCoinBlip();
  triggerHaptic();
  renderStats();
  renderUpgrades();
  checkMilestones();
  renderBusinessCompanies({ animateDonut: true });
  renderBusinessCategoryScreen();
  saveState({ syncImmediately: true });

  const toastTitle = ownedBefore > 0 ? 'Ekspansi Usaha' : 'Usaha Baru Berdiri';
  const newCount = ownedBefore + 1;
  showToast(
    toastTitle,
    cfg.name +
      ' (' +
      formatIntegerID(newCount) +
      ' unit) \u00B7 +$' +
      formatCurrencyValue(cfg.baseIncomePerHour) +
      '/jam'
  );

  return true;
}

/**
 * Menghentikan frame animasi diagram donat Usaha yang sedang berjalan.
 */
export function cancelBusinessDonutAnimation() {
  if (businessDonutFrameId !== null && typeof root.cancelAnimationFrame === 'function') {
    root.cancelAnimationFrame(businessDonutFrameId);
  }
  businessDonutFrameId = null;
  if (businessDonutPulseTimer !== null && typeof root.clearTimeout === 'function') {
    root.clearTimeout(businessDonutPulseTimer);
    businessDonutPulseTimer = null;
  }
  if (businessDonutWrap) {
    businessDonutWrap.classList.remove('is-updating');
  }
}

function getActiveDonutCenterSector(summary) {
  if (!summary || summary.sectors.length === 0) return null;
  if (focusedCompositionIndex !== null && summary.sectors[focusedCompositionIndex]) {
    return summary.sectors[focusedCompositionIndex];
  }
  return summary.sectors[0];
}

function applyBusinessDonutFrame(pcts, centerPct, summary) {
  let cumulative = 0;
  const maxSlots = CONFIG.BUSINESS_DONUT_SLOTS;

  businessDonutSegments.forEach(function (seg, idx) {
    const pct = Math.max(0, Math.min(100, Number(pcts[idx]) || 0));
    const dashOffset = idx === 0 ? 0 : -cumulative;
    if (idx === maxSlots - 1) {
      const isOther = Boolean(summary && summary.sectors[idx] && summary.sectors[idx].isOther);
      seg.classList.toggle('business-donut__segment--other', isOther);
      seg.classList.toggle('business-donut__segment--factory', !isOther);
    }
    seg.setAttribute('stroke-dasharray', pct + ' ' + (100 - pct));
    seg.setAttribute('stroke-dashoffset', String(dashOffset));
    cumulative += pct;
  });

  currentRenderedPcts = pcts.slice();
  currentRenderedCenterPct = centerPct;

  const activeSector = getActiveDonutCenterSector(summary);
  if (businessDonutCenterValue) {
    businessDonutCenterValue.textContent = formatDonutPercent(centerPct);
  }
  if (businessDonutCenterLabel) {
    businessDonutCenterLabel.textContent = activeSector ? activeSector.category : 'Belum aktif';
  }
}

function syncBusinessCompositionFocus(summary) {
  const hasFocus =
    focusedCompositionIndex !== null &&
    summary.sectors.length > 0 &&
    focusedCompositionIndex < summary.sectors.length;

  if (!hasFocus) {
    focusedCompositionIndex = null;
  }

  businessDonutSegments.forEach(function (seg, idx) {
    const exists = idx < summary.sectors.length && summary.sectors[idx].pct > 0;
    seg.classList.toggle('is-active', hasFocus && idx === focusedCompositionIndex && exists);
    seg.classList.toggle('is-dimmed', hasFocus && idx !== focusedCompositionIndex && exists);
  });

  if (businessCompositionList) {
    const rows = businessCompositionList.querySelectorAll('.business-composition-row');
    rows.forEach(function (row, idx) {
      const active = hasFocus && idx === focusedCompositionIndex;
      row.classList.toggle('is-active', active);
      row.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  const activeSector = getActiveDonutCenterSector(summary);
  if (businessDonutCenterValue) {
    const pctVal = activeSector ? activeSector.pct : 0;
    businessDonutCenterValue.textContent = formatDonutPercent(pctVal);
    currentRenderedCenterPct = pctVal;
  }
  if (businessDonutCenterLabel) {
    businessDonutCenterLabel.textContent = activeSector ? activeSector.category : 'Belum aktif';
  }
}

/**
 * Menganimasikan segmen SVG & persentase tengah diagram donat secara halus.
 */
export function animateBusinessDonut(options) {
  cancelBusinessDonutAnimation();
  if (!hasDOM || businessDonutSegments.length === 0) return false;

  const summary = getBusinessDashboardSummary();
  const targetPcts = businessDonutSegments.map(function (_seg, idx) {
    return summary.sectors[idx] ? summary.sectors[idx].pct : 0;
  });
  const activeSector = getActiveDonutCenterSector(summary);
  const targetCenter = activeSector ? activeSector.pct : 0;

  const prefersReducedMotion =
    typeof root.matchMedia === 'function' &&
    root.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const forceInstant = Boolean(options && options.instant);

  if (
    prefersReducedMotion ||
    forceInstant ||
    typeof root.requestAnimationFrame !== 'function'
  ) {
    applyBusinessDonutFrame(targetPcts, targetCenter, summary);
    syncBusinessCompositionFocus(summary);
    return true;
  }

  const fromZero = Boolean(options && options.fromZero);
  const startPcts = businessDonutSegments.map(function (_seg, idx) {
    if (fromZero) return 0;
    return Number.isFinite(currentRenderedPcts[idx]) ? currentRenderedPcts[idx] : 0;
  });
  const startCenter = fromZero
    ? 0
    : Number.isFinite(currentRenderedCenterPct)
      ? currentRenderedCenterPct
      : 0;

  const hasDelta =
    Math.abs(targetCenter - startCenter) > CONFIG.DONUT_EPSILON ||
    targetPcts.some(function (t, idx) {
      return Math.abs(t - startPcts[idx]) > CONFIG.DONUT_EPSILON;
    });

  if (!hasDelta) {
    applyBusinessDonutFrame(targetPcts, targetCenter, summary);
    syncBusinessCompositionFocus(summary);
    return true;
  }

  if (businessDonutWrap && summary.sectors.length > 0 && !fromZero) {
    businessDonutWrap.classList.remove('is-updating');
    void businessDonutWrap.offsetWidth;
    businessDonutWrap.classList.add('is-updating');
    if (typeof root.setTimeout === 'function') {
      businessDonutPulseTimer = root.setTimeout(function () {
        businessDonutPulseTimer = null;
        if (businessDonutWrap) businessDonutWrap.classList.remove('is-updating');
      }, CONFIG.DONUT_PULSE_MS);
    }
  }

  applyBusinessDonutFrame(startPcts, startCenter, summary);

  const duration = CONFIG.DONUT_ANIM_DURATION_MS;
  const startTime =
    typeof root.performance !== 'undefined' && typeof root.performance.now === 'function'
      ? root.performance.now()
      : Date.now();

  function stepBusinessDonut(now) {
    const currentNow = typeof now === 'number' ? now : Date.now();
    const progress = Math.min(1, Math.max(0, (currentNow - startTime) / duration));
    const eased =
      1 - Math.pow(1 - progress, CONFIG.CHART_EASE_POWER);

    const framePcts = targetPcts.map(function (target, idx) {
      return startPcts[idx] + (target - startPcts[idx]) * eased;
    });
    const frameCenterPct = startCenter + (targetCenter - startCenter) * eased;

    applyBusinessDonutFrame(framePcts, frameCenterPct, summary);

    if (progress < 1) {
      businessDonutFrameId = root.requestAnimationFrame(stepBusinessDonut);
    } else {
      businessDonutFrameId = null;
      applyBusinessDonutFrame(targetPcts, targetCenter, summary);
      syncBusinessCompositionFocus(summary);
    }
  }

  businessDonutFrameId = root.requestAnimationFrame(stepBusinessDonut);
  return true;
}

function renderBusinessCompositionRows(summary) {
  if (!hasDOM || !businessCompositionList || !businessCompositionEmpty) return;

  if (summary.sectors.length === 0) {
    businessCompositionList.innerHTML = '';
    businessCompositionList.hidden = true;
    businessCompositionEmpty.hidden = false;
    return;
  }

  businessCompositionEmpty.hidden = true;
  businessCompositionList.hidden = false;
  businessCompositionList.innerHTML = '';

  const fragment = document.createDocumentFragment();
  summary.sectors.forEach(function (sector, idx) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'business-composition-row';
    row.setAttribute('data-sector-index', String(idx));
    row.setAttribute('aria-pressed', focusedCompositionIndex === idx ? 'true' : 'false');

    const left = document.createElement('span');
    left.className = 'business-composition-row__left';

    const swatch = document.createElement('span');
    swatch.className =
      'business-composition-row__swatch ' +
      (sector.isOther
        ? 'business-composition-row__swatch--other'
        : 'business-composition-row__swatch--' + idx);
    swatch.setAttribute('aria-hidden', 'true');

    const name = document.createElement('span');
    name.className = 'business-composition-row__name';
    name.textContent = sector.category;

    left.appendChild(swatch);
    left.appendChild(name);

    const right = document.createElement('span');
    right.className = 'business-composition-row__right';

    const income = document.createElement('span');
    income.className = 'business-composition-row__income';
    income.textContent = '$' + formatCurrencyValue(sector.incomePerHour) + '/jam';
    income.title = '$' + formatFullCurrencyValue(sector.incomePerHour) + '/jam';

    const pct = document.createElement('span');
    pct.className = 'business-composition-row__pct';
    pct.textContent = formatDonutPercent(sector.pct);

    right.appendChild(income);
    right.appendChild(pct);

    row.appendChild(left);
    row.appendChild(right);
    fragment.appendChild(row);
  });

  businessCompositionList.appendChild(fragment);
}

/**
 * Memperbarui indikator saldo & keterjangkauan tombol usaha secara langsung.
 */
export function renderBusinessBalance() {
  if (!hasDOM) return;

  if (businessCategoryBalance) {
    businessCategoryBalance.textContent = '$' + formatCurrencyValue(state.balance);
    businessCategoryBalance.title = '$' + formatFullCurrencyValue(state.balance);
  }

  if (businessCompanyList) {
    const expandBtns = businessCompanyList.querySelectorAll('[data-expand-business]');
    expandBtns.forEach(function (btn) {
      const bizId = btn.getAttribute('data-expand-business');
      const nextCost = getBusinessNextUnitCost(bizId);
      btn.disabled = !(Number.isFinite(nextCost) && state.balance >= nextCost);
    });
  }

  syncBusinessCategoryFooterUI();
}

function syncBusinessCategoryFooterUI() {
  if (!hasDOM || !businessCategoryFooter || !businessBuyBtn) return;

  const cfg = selectedBusinessCategory ? getBusinessConfigByIdOrName(selectedBusinessCategory) : null;
  if (!cfg) {
    businessCategoryFooter.hidden = true;
    businessBuyBtn.disabled = true;
    return;
  }

  const ownedCount = getBusinessOwnedCount(cfg.id);
  const nextCost = getBusinessNextUnitCost(cfg.id);
  const canAfford = Number.isFinite(nextCost) && state.balance >= nextCost;
  const costText = '$' + formatCurrencyValue(nextCost);

  businessCategoryFooter.hidden = false;
  if (businessSelectedName) {
    businessSelectedName.textContent = cfg.name;
  }
  if (businessSelectedIncome) {
    businessSelectedIncome.textContent = '+$' + formatCurrencyValue(cfg.baseIncomePerHour) + '/jam per unit';
    businessSelectedIncome.title = '+$' + formatFullCurrencyValue(cfg.baseIncomePerHour) + '/jam per unit';
  }
  if (businessSelectedOwned) {
    businessSelectedOwned.textContent = formatIntegerID(ownedCount) + ' unit dimiliki';
  }

  businessBuyBtn.disabled = !canAfford;
  businessBuyBtn.title = '$' + formatFullCurrencyValue(nextCost);
  if (canAfford) {
    businessBuyBtn.textContent =
      (ownedCount > 0 ? 'Tambah Unit \u00B7 ' : 'Dirikan Usaha \u00B7 ') + costText;
  } else {
    businessBuyBtn.textContent = 'Saldo belum cukup \u00B7 butuh ' + costText;
  }
}

/**
 * Merender kartu pemilih kategori usaha beserta harga unit berikutnya & lencana kepemilikan.
 */
export function renderBusinessCategoryScreen() {
  if (!hasDOM || !businessCategoryGrid) return;

  if (!selectedBusinessCategory && CONFIG.BUSINESS_CATEGORIES.length > 0) {
    selectedBusinessCategory = CONFIG.BUSINESS_CATEGORIES[0].name;
  }

  businessCategoryGrid.innerHTML = '';
  const fragment = document.createDocumentFragment();

  CONFIG.BUSINESS_CATEGORIES.forEach(function (cfg) {
    const ownedCount = getBusinessOwnedCount(cfg.id);
    const nextCost = getBusinessNextUnitCost(cfg.id);
    const isSelected = Boolean(
      selectedBusinessCategory &&
      selectedBusinessCategory.toLowerCase() === cfg.name.toLowerCase()
    );

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'business-category-card' + (isSelected ? ' is-selected' : '');
    card.setAttribute('data-business-category', cfg.name);
    card.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

    if (ownedCount > 0) {
      const badge = document.createElement('span');
      badge.className = 'business-category-card__badge';
      badge.textContent = formatIntegerID(ownedCount) + ' unit';
      card.appendChild(badge);
    }

    const art = document.createElement('span');
    art.className = 'business-category-card__art';
    art.setAttribute('aria-hidden', 'true');
    art.innerHTML = '<svg viewBox="0 0 48 48"><use href="#' + cfg.iconId + '"></use></svg>';

    const name = document.createElement('span');
    name.className = 'business-category-card__name';
    name.textContent = cfg.name;

    const priceLabel = document.createElement('span');
    priceLabel.className = 'business-category-card__price-label';
    priceLabel.textContent = ownedCount > 0 ? 'Biaya ekspansi' : 'Biaya pendirian';

    const price = document.createElement('span');
    price.className = 'business-category-card__price';
    price.textContent = '$' + formatCurrencyValue(nextCost);
    price.title = '$' + formatFullCurrencyValue(nextCost);

    const yieldEl = document.createElement('span');
    yieldEl.className = 'business-category-card__yield';
    yieldEl.textContent = '+$' + formatCurrencyValue(cfg.baseIncomePerHour) + '/jam';
    yieldEl.title = '+$' + formatFullCurrencyValue(cfg.baseIncomePerHour) + '/jam';

    card.appendChild(art);
    card.appendChild(name);
    card.appendChild(priceLabel);
    card.appendChild(price);
    card.appendChild(yieldEl);
    fragment.appendChild(card);
  });

  businessCategoryGrid.appendChild(fragment);
  renderBusinessBalance();
}

/**
 * Merender seluruh dasbor Usaha: kartu ringkasan pendapatan, komposisi sektor, dan daftar perusahaan.
 */
export function renderBusinessCompanies(options) {
  if (!hasDOM) return;

  const summary = getBusinessDashboardSummary();

  if (focusedCompositionIndex !== null && focusedCompositionIndex >= summary.sectors.length) {
    focusedCompositionIndex = null;
  }

  if (businessHeaderMeta) {
    businessHeaderMeta.textContent = formatIntegerID(summary.totalUnits) + ' unit aktif';
  }
  if (businessRevenueValue) {
    businessRevenueValue.textContent = '$' + formatCurrencyValue(summary.totalHourlyIncome);
    businessRevenueValue.title = '$' + formatFullCurrencyValue(summary.totalHourlyIncome);
  }
  if (businessUnitCount) {
    businessUnitCount.textContent = formatIntegerID(summary.totalUnits) + ' unit';
  }
  if (businessTopSector) {
    businessTopSector.textContent =
      summary.sectors.length > 0 ? summary.sectors[0].category : 'Belum ada';
  }
  if (businessChartSubtitle) {
    businessChartSubtitle.textContent =
      summary.sectors.length > 0 ? summary.sectors.length + ' sektor \u00B7 per jam' : 'Per jam';
  }

  renderBusinessCompositionRows(summary);

  const shouldAnimate = Boolean(options && options.animateDonut);
  animateBusinessDonut({
    fromZero: Boolean(options && options.fromZero),
    instant: !shouldAnimate && !(options && options.fromZero)
  });

  if (businessCompaniesCount) {
    businessCompaniesCount.textContent = formatIntegerID(summary.uniqueCategoryCount) + ' kategori';
  }

  if (businessCompanyList && businessEmptyState) {
    if (summary.owned.length === 0) {
      businessCompanyList.innerHTML = '';
      businessCompanyList.hidden = true;
      businessEmptyState.hidden = false;
    } else {
      businessEmptyState.hidden = true;
      businessCompanyList.hidden = false;
      businessCompanyList.innerHTML = '';

      const fragment = document.createDocumentFragment();
      summary.owned.forEach(function (entry) {
        const card = document.createElement('article');
        card.className = 'business-company-card';

        const top = document.createElement('div');
        top.className = 'business-company-card__top';

        const icon = document.createElement('span');
        icon.className = 'business-company-card__icon';
        icon.setAttribute('aria-hidden', 'true');
        if (entry.iconId) {
          icon.innerHTML = '<svg viewBox="0 0 48 48"><use href="#' + entry.iconId + '"></use></svg>';
        } else {
          icon.textContent = entry.category.charAt(0).toUpperCase();
        }

        const identity = document.createElement('div');
        identity.className = 'business-company-card__identity';

        const title = document.createElement('h3');
        title.textContent = entry.category;

        const meta = document.createElement('span');
        meta.textContent = formatIntegerID(entry.count) + ' unit beroperasi';

        identity.appendChild(title);
        identity.appendChild(meta);

        const right = document.createElement('div');
        right.className = 'business-company-card__right';

        const incomeVal = document.createElement('strong');
        incomeVal.textContent = '+$' + formatCurrencyValue(entry.incomePerHour);
        incomeVal.title = '$' + formatFullCurrencyValue(entry.incomePerHour) + '/jam';

        const incomeUnit = document.createElement('span');
        incomeUnit.textContent = 'per jam';

        right.appendChild(incomeVal);
        right.appendChild(incomeUnit);

        top.appendChild(icon);
        top.appendChild(identity);
        top.appendChild(right);
        card.appendChild(top);

        const cfg = entry.id ? getBusinessConfigByIdOrName(entry.id) : getBusinessConfigByIdOrName(entry.category);
        if (cfg) {
          const actions = document.createElement('div');
          actions.className = 'business-company-card__actions';

          const nextInfo = document.createElement('span');
          nextInfo.className = 'business-company-card__next-info';
          nextInfo.textContent = 'Ekspansi: +$' + formatCurrencyValue(cfg.baseIncomePerHour) + '/jam';

          const nextCost = getBusinessNextUnitCost(cfg.id);
          const expandBtn = document.createElement('button');
          expandBtn.type = 'button';
          expandBtn.className = 'business-company-card__expand-btn';
          expandBtn.setAttribute('data-expand-business', cfg.id);
          expandBtn.disabled = !(Number.isFinite(nextCost) && state.balance >= nextCost);
          expandBtn.title = 'Tambah unit ' + cfg.name + ' ($' + formatFullCurrencyValue(nextCost) + ')';
          expandBtn.textContent = '+ Unit \u00B7 $' + formatCurrencyValue(nextCost);

          actions.appendChild(nextInfo);
          actions.appendChild(expandBtn);
          card.appendChild(actions);
        }

        fragment.appendChild(card);
      });
      businessCompanyList.appendChild(fragment);
    }
  }
}

function openBusinessCategoryScreen() {
  if (!businessScreen || !businessCategoryScreen) return;
  cancelBusinessDonutAnimation();
  businessScreen.hidden = true;
  businessCategoryScreen.hidden = false;

  if (
    !businessHistoryPushed &&
    root.history &&
    typeof root.history.pushState === 'function'
  ) {
    try {
      root.history.pushState({ businessSubscreen: 'category' }, '');
      businessHistoryPushed = true;
    } catch (_e) {
      businessHistoryPushed = false;
    }
  }

  renderBusinessCategoryScreen();
  const scrollArea = businessCategoryScreen.querySelector('.business-category-scroll');
  if (scrollArea) scrollArea.scrollTop = 0;
}

/**
 * Menutup layar pemilih kategori bisnis baru dan kembali ke dasbor Usaha.
 */
export function closeBusinessCategoryScreen() {
  if (!businessScreen || !businessCategoryScreen) return;
  businessHistoryPushed = false;
  businessCategoryScreen.hidden = true;
  if (state.activeTab === 'Business') {
    businessScreen.hidden = false;
    renderBusinessCompanies({ animateDonut: true });
  }
}

/**
 * Menutup sub-layar Tab Usaha saat berpindah tab utama.
 */
export function resetBusinessNavigation() {
  cancelBusinessDonutAnimation();
  businessHistoryPushed = false;
  focusedCompositionIndex = null;
  if (businessCategoryScreen) businessCategoryScreen.hidden = true;
}

/**
 * Melangkah mundur satu tingkat di dalam Tab Usaha; mengembalikan true jika ada sub-layar tertutup.
 */
export function stepBackBusinessNavigation() {
  if (businessCategoryScreen && !businessCategoryScreen.hidden) {
    closeBusinessCategoryScreen();
    return true;
  }
  return false;
}

function toggleFocusedSector(index) {
  const summary = getBusinessDashboardSummary();
  if (index < 0 || index >= summary.sectors.length || summary.sectors[index].pct <= 0) {
    return;
  }
  focusedCompositionIndex = focusedCompositionIndex === index ? null : index;
  syncBusinessCompositionFocus(summary);
}

/**
 * Mengikat event klik & papan ketik untuk dasbor Usaha dan pemilih kategori bisnis.
 */
export function bindBusinessEvents() {
  if (!hasDOM) return;

  if (businessStartBtn) {
    businessStartBtn.addEventListener('click', function () {
      openBusinessCategoryScreen();
    });
  }

  if (businessEmptyStartBtn) {
    businessEmptyStartBtn.addEventListener('click', function () {
      openBusinessCategoryScreen();
    });
  }

  businessDonutSegments.forEach(function (seg, idx) {
    seg.addEventListener('click', function () {
      toggleFocusedSector(idx);
    });
  });

  if (businessDonutCenter) {
    businessDonutCenter.addEventListener('click', function () {
      if (focusedCompositionIndex !== null) {
        focusedCompositionIndex = null;
        syncBusinessCompositionFocus(getBusinessDashboardSummary());
      }
    });
  }

  if (businessCompositionList) {
    businessCompositionList.addEventListener('click', function (event) {
      const row = event.target.closest('.business-composition-row');
      if (!row) return;
      const idx = Number(row.getAttribute('data-sector-index'));
      if (Number.isInteger(idx)) {
        toggleFocusedSector(idx);
      }
    });
  }

  if (businessCompanyList) {
    businessCompanyList.addEventListener('click', function (event) {
      const expandBtn = event.target.closest('[data-expand-business]');
      if (!expandBtn || expandBtn.disabled) return;
      const bizId = expandBtn.getAttribute('data-expand-business');
      if (bizId) {
        buyBusiness(bizId);
      }
    });
  }

  if (businessCategoryGrid) {
    businessCategoryGrid.addEventListener('click', function (event) {
      const card = event.target.closest('[data-business-category]');
      if (!card) return;
      const category = card.getAttribute('data-business-category');
      if (!category) return;
      selectedBusinessCategory = category;
      const cards = businessCategoryGrid.querySelectorAll('[data-business-category]');
      cards.forEach(function (btn) {
        const isCurrent = btn === card;
        btn.classList.toggle('is-selected', isCurrent);
        btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
      });
      syncBusinessCategoryFooterUI();
    });
  }

  if (businessBuyBtn) {
    businessBuyBtn.addEventListener('click', function () {
      if (!businessBuyBtn.disabled && selectedBusinessCategory) {
        buyBusiness(selectedBusinessCategory);
      }
    });
  }

  if (typeof root.addEventListener === 'function') {
    root.addEventListener('popstate', function () {
      if (businessCategoryScreen && !businessCategoryScreen.hidden) {
        closeBusinessCategoryScreen();
      }
    });
  }

  document.addEventListener('keydown', function (event) {
    if (
      event.key === 'Escape' &&
      (!roadmapModal || roadmapModal.hidden) &&
      (!resetModal || resetModal.hidden) &&
      (!offlineModal || offlineModal.hidden)
    ) {
      if (businessCategoryScreen && !businessCategoryScreen.hidden) {
        closeBusinessCategoryScreen();
      }
    }
  });
}
