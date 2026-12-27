export const ESTIMATION_METHOD = "beta-binomial-wilson-v1";
export const WILSON_Z_95 = 1.959963984540054;
export const DEFAULT_PRIOR_STRENGTH = 10;
export const STRONG_INTERVAL_HALF_WIDTH = 0.12;
export const MODERATE_INTERVAL_HALF_WIDTH = 0.22;

export type EvidenceQuality = "strong" | "moderate" | "limited" | "insufficient";

export interface WilsonInterval {
  lower: number;
  upper: number;
  halfWidth: number;
}

export interface RateEstimate {
  count: number;
  opportunities: number;
  observedRate: number | null;
  posteriorMean: number | null;
  interval: WilsonInterval | null;
  quality: EvidenceQuality;
}

function validateCount(count: number, opportunities: number): void {
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError("count must be a non-negative safe integer");
  }
  if (!Number.isSafeInteger(opportunities) || opportunities < 0) {
    throw new RangeError("opportunities must be a non-negative safe integer");
  }
  if (count > opportunities) {
    throw new RangeError("count cannot exceed opportunities");
  }
}

export function wilsonInterval(
  count: number,
  opportunities: number,
  z = WILSON_Z_95,
): WilsonInterval | null {
  validateCount(count, opportunities);
  if (!Number.isFinite(z) || z <= 0) throw new RangeError("z must be positive and finite");
  if (opportunities === 0) return null;

  const n = opportunities;
  const p = count / n;
  const z2 = z * z;
  const denominator = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denominator;
  const halfWidth =
    (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denominator;
  const lower = Math.max(0, center - halfWidth);
  const upper = Math.min(1, center + halfWidth);
  return { lower, upper, halfWidth: (upper - lower) / 2 };
}

export function evidenceQuality(interval: WilsonInterval | null): EvidenceQuality {
  if (!interval) return "insufficient";
  if (interval.halfWidth <= STRONG_INTERVAL_HALF_WIDTH) return "strong";
  if (interval.halfWidth <= MODERATE_INTERVAL_HALF_WIDTH) return "moderate";
  return "limited";
}

/**
 * Empirical-Bayes beta-binomial estimate. The prior is a parent-scope rate
 * represented by `priorStrength` pseudo-opportunities; the interval remains
 * the transparent 95% Wilson interval for the observed scope, not a calibrated
 * posterior interval or a guarantee of future performance.
 */
export function estimateRate(
  count: number,
  opportunities: number,
  priorMean: number | null = null,
  priorStrength = 0,
): RateEstimate {
  validateCount(count, opportunities);
  if (!Number.isFinite(priorStrength) || priorStrength < 0) {
    throw new RangeError("priorStrength must be non-negative and finite");
  }
  if (priorMean !== null && (!Number.isFinite(priorMean) || priorMean < 0 || priorMean > 1)) {
    throw new RangeError("priorMean must be null or a finite rate between 0 and 1");
  }

  const interval = wilsonInterval(count, opportunities);
  const observedRate = opportunities > 0 ? count / opportunities : null;
  const alpha = priorMean === null ? 0 : priorMean * priorStrength;
  const beta = priorMean === null ? 0 : (1 - priorMean) * priorStrength;
  const denominator = opportunities + alpha + beta;
  const posteriorMean = denominator > 0 ? (count + alpha) / denominator : null;

  return {
    count,
    opportunities,
    observedRate,
    posteriorMean,
    interval,
    quality: evidenceQuality(interval),
  };
}