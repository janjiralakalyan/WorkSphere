import type { PlatformSettings } from '@/types/database';

export interface TargetThresholds {
  achieved: number;
  almostThere: number;
  inProgress: number;
}

export const DEFAULT_THRESHOLDS: TargetThresholds = {
  achieved: 100,
  almostThere: 75,
  inProgress: 40,
};

export function extractThresholds(settings?: PlatformSettings | null): TargetThresholds {
  if (!settings) return DEFAULT_THRESHOLDS;
  return {
    achieved: settings.achieved_threshold ?? 100,
    almostThere: settings.almost_there_threshold ?? 75,
    inProgress: settings.in_progress_threshold ?? 40,
  };
}

export function calculateTargetMetrics(
  completed: number,
  assignedTarget: number,
  thresholds: TargetThresholds = DEFAULT_THRESHOLDS
) {
  const safeTarget = Math.max(0, assignedTarget);
  const safeCompleted = Math.max(0, completed);
  const percentage = safeTarget > 0 ? Math.round((safeCompleted / safeTarget) * 1000) / 10 : 0;
  const remaining = Math.max(0, safeTarget - safeCompleted);

  let statusLabel: 'Target Achieved' | 'Almost There' | 'In Progress' | 'Needs Attention' = 'Needs Attention';
  let tone: 'success' | 'primary' | 'warning' | 'danger' = 'danger';

  if (percentage >= thresholds.achieved && safeTarget > 0) {
    statusLabel = 'Target Achieved';
    tone = 'success';
  } else if (percentage >= thresholds.almostThere) {
    statusLabel = 'Almost There';
    tone = 'primary';
  } else if (percentage >= thresholds.inProgress) {
    statusLabel = 'In Progress';
    tone = 'warning';
  }

  return {
    completed: safeCompleted,
    target: safeTarget,
    percentage,
    cappedPercentage: Math.min(100, percentage),
    remaining,
    statusLabel,
    tone,
  };
}
