// Everything here is computed from measured repetitions. When there is not
// enough reliable data a value is null and the UI says so.
import { mean, median, std, clamp } from './config.js';

export const MIN_REPS = 3;
export const MIN_TRACKING = 0.6;

const steadiness = (values, scale) => {
  const m = mean(values);
  return m ? clamp(Math.round(100 - (std(values) / Math.abs(m)) * scale), 0, 100) : null;
};

export function analyzeSession({ reps, incomplete, goodMs, totalMs, interruptions, score, warnings, warningKinds = [], mode, durationMs }) {
  const tracking = totalMs > 0 ? goodMs / totalMs : null;
  const reliable = reps.length >= MIN_REPS && tracking !== null && tracking >= MIN_TRACKING;
  const r = (fn) => (reliable ? fn() : null);
  const syms = reps.map((x) => x.symmetry).filter((v) => v !== null);
  const hips = reps.map((x) => x.hipVariation).filter((v) => v !== null);

  const depthConsistency = r(() => steadiness(reps.map((x) => x.depth), 250));
  const elbowConsistency = r(() => steadiness(reps.map((x) => x.elbowRange), 250));
  const paceConsistency = r(() => steadiness(reps.map((x) => x.duration), 180));
  const attempts = reps.length + incomplete;

  return {
    mode,
    score,
    pipes: mode === 'classic' ? score : null,
    warnings,
    warningKinds,
    reps: reps.length,
    incomplete,
    completionRate: attempts ? reps.length / attempts : null,
    tracking,
    interruptions,
    reliable,
    durationMs,
    avgRepMs: reps.length ? mean(reps.map((x) => x.duration)) : null,
    consistency: reliable ? Math.round(mean([depthConsistency, elbowConsistency, paceConsistency])) : null,
    headConsistency: depthConsistency,
    elbowConsistency,
    paceConsistency,
    stability: r(() => clamp(Math.round(100 - mean(reps.map((x) => x.sway)) * 300), 0, 100)),
    symmetry: reliable && syms.length >= MIN_REPS ? clamp(Math.round(100 - mean(syms) * 2.5), 0, 100) : null,
    shoulderTilt: r(() => Math.round(mean(reps.map((x) => x.tilt)) * 10) / 10),
    alignment: reliable && hips.length >= MIN_REPS ? clamp(Math.round(100 - mean(hips) * 300), 0, 100) : null,
  };
}

const qualifies = (s) => s.reps >= 5 && s.tracking >= 0.7 && s.consistency !== null;

export function progression(history) {
  const good = history.filter(qualifies).slice(-6);
  if (good.length < 3) {
    return {
      level: null,
      explanation: [
        `${good.length} of 3 sessions recorded that are long and clear enough (5+ repetitions, tracking 70%+). A level is shown after that.`,
      ],
    };
  }
  const consistency = median(good.map((s) => s.consistency));
  const completion = median(good.map((s) => s.completionRate));
  const stability = median(good.map((s) => s.stability));
  const points = consistency * 0.5 + completion * 100 * 0.3 + stability * 0.2;
  const level = points >= 85 && good.length >= 5 ? 'Advanced' : points >= 72 ? 'Intermediate' : points >= 55 ? 'Developing' : 'Beginner';
  return {
    level,
    points: Math.round(points),
    explanation: [
      `Based on your last ${good.length} qualifying sessions.`,
      `Movement consistency: ${Math.round(consistency)}/100 (half of the assessment).`,
      `Attempts that completed a full cycle: ${Math.round(completion * 100)}%.`,
      `Side-to-side steadiness: ${Math.round(stability)}/100.`,
      'This describes control as seen by the camera in this game. It is not a strength, fitness or medical assessment.',
    ],
  };
}

export function feedback(s, history) {
  const out = [];
  if (s.tracking === null) return ['No gameplay was recorded.'];
  if (s.tracking < MIN_TRACKING) out.push('Tracking was too unreliable to measure your movement this time. Try brighter light and keep head, shoulders and hands in view.');
  else if (s.tracking >= 0.92) out.push('Your movement was tracked reliably.');
  if (s.interruptions >= 3) out.push(`Tracking was interrupted ${s.interruptions} times. Check the camera position and lighting.`);
  if (s.reps < MIN_REPS) out.push(`Fewer than ${MIN_REPS} complete repetitions were detected, so movement quality was not scored.`);
  const previous = history.filter((h) => h.consistency !== null).slice(-5);
  if (s.consistency !== null && previous.length >= 2) {
    const base = median(previous.map((h) => h.consistency));
    if (s.consistency >= base + 5) out.push('Your movement was more consistent than in your recent sessions.');
    else if (s.consistency <= base - 5) out.push('Your movement varied more than in recent sessions. A comfortable, steady pace is fine.');
    else out.push('Your consistency was in line with your recent sessions.');
  }
  if (s.reliable && s.symmetry === null) out.push('Left/right comparison needs both arms clearly visible.');
  else if (s.symmetry !== null && s.symmetry < 65) out.push('The camera saw a left/right elbow difference. Camera angle can cause this, so check you face it squarely.');
  if (s.completionRate !== null && s.completionRate < 0.7 && s.incomplete >= 2) out.push('Some movements turned back before your calibrated depth. Recalibrate if that depth no longer feels comfortable.');
  const kinds = s.warningKinds ?? [];
  if (kinds.includes('knee')) out.push('Possible knee contact was seen. Modified (knee) push-ups are a valid variation; this mode just checks for the standard one.');
  if (kinds.includes('hand')) out.push('A hand appeared to leave the floor.');
  if (kinds.includes('head') || kinds.includes('arms')) out.push('The bird moved without a matching push-up movement. Lower your whole body and bend your elbows.');
  return out;
}

export const ACHIEVEMENTS = [
  { id: 'first-rep', name: 'Lift Off', text: 'Complete your first tracked repetition', test: (s) => s.reps >= 1 },
  { id: 'pipes-5', name: 'Pipe Dream', text: 'Pass 5 pipes', test: (s) => s.pipes >= 5 },
  { id: 'pipes-20', name: 'Frequent Flyer', text: 'Pass 20 pipes', test: (s) => s.pipes >= 20 },
  { id: 'steady', name: 'Steady Wings', text: 'Consistency of 85 or more', test: (s) => s.consistency >= 85 },
  { id: 'clear', name: 'Crystal Clear', text: '95% tracking quality with 5+ repetitions', test: (s) => s.tracking >= 0.95 && s.reps >= 5 },
  { id: 'mirror', name: 'Balanced', text: 'Symmetry of 90 or more', test: (s) => s.symmetry >= 90 },
];
