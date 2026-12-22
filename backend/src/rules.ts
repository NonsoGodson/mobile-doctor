// General guidance for healthy ADULTS. Not a diagnosis. Have a licensed clinician review these
// before any public release. Sources and notes: docs/RULES.md
export type Level = 'normal' | 'watch' | 'doctor' | 'emergency' | 'info';

export interface Assessment {
  level: Level;
  title: string;
  message: string;
  advice: string | null;
}

/** Normal-band settings a user can change (for example on a doctor's advice). */
export interface Ranges {
  hrNormalMin: number; // resting, bpm
  hrNormalMax: number;
  sysNormalMax: number; // mmHg
  diaNormalMax: number;
  fastingNormalMax: number; // mg/dL
  spo2NormalMin: number; // %
  tempNormalMax: number; // °C
}

export const DEFAULT_RANGES: Ranges = {
  hrNormalMin: 60,
  hrNormalMax: 100,
  sysNormalMax: 119,
  diaNormalMax: 79,
  fastingNormalMax: 99,
  spo2NormalMin: 95,
  tempNormalMax: 37.5,
};

export const RANGE_LIMITS: Record<keyof Ranges, { label: string; unit: string; min: number; max: number }> = {
  hrNormalMin: { label: 'Resting heart rate, lowest usual', unit: 'bpm', min: 40, max: 70 },
  hrNormalMax: { label: 'Resting heart rate, highest usual', unit: 'bpm', min: 90, max: 110 },
  sysNormalMax: { label: 'Blood pressure top number, highest usual', unit: 'mmHg', min: 100, max: 139 },
  diaNormalMax: { label: 'Blood pressure bottom number, highest usual', unit: 'mmHg', min: 60, max: 89 },
  fastingNormalMax: { label: 'Fasting blood sugar, highest usual', unit: 'mg/dL', min: 90, max: 130 },
  spo2NormalMin: { label: 'Oxygen level, lowest usual', unit: '%', min: 88, max: 98 },
  tempNormalMax: { label: 'Temperature, highest usual', unit: '°C', min: 37.2, max: 37.9 },
};

export const RANGE_KEYS = Object.keys(DEFAULT_RANGES) as (keyof Ranges)[];

export function normalizeRanges(partial?: Partial<Ranges>): Ranges {
  const out = { ...DEFAULT_RANGES };
  for (const k of RANGE_KEYS) {
    const v = partial?.[k];
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = Math.min(RANGE_LIMITS[k].max, Math.max(RANGE_LIMITS[k].min, v));
    }
  }
  return out;
}

const a = (level: Level, title: string, message: string, advice: string | null = null): Assessment => ({
  level, title, message, advice,
});

const MG_PER_MMOL = 18.016;

function bp(sys: number, dia: number, r: Ranges): Assessment {
  if (sys > 180 || dia > 120) {
    return a('emergency', 'Very high blood pressure',
      'The top number is above 180 or the bottom number is above 120.',
      'Sit quietly for 5 minutes and measure again. If it is still this high, contact a doctor right away. If you also have chest pain, trouble breathing, back pain, numbness or weakness, vision changes or trouble speaking, call the emergency number now.');
  }
  if (sys < 80 || dia < 50) {
    return a('doctor', 'Very low blood pressure', 'This is much lower than usual.',
      'Sit or lie down and measure again in a few minutes. Contact a doctor today. If you feel faint or confused, or have chest pain, call the emergency number.');
  }
  if (sys >= 140 || dia >= 90) {
    return a('doctor', 'High blood pressure', 'This is in the high range.',
      'Rest for 5 minutes and measure again. If it stays this high over several days, book a visit with a doctor. One reading cannot diagnose anything.');
  }
  if (sys < 90 || dia < 60) {
    return a('watch', 'Lower than usual', 'Some people run low without any problem.',
      'If you feel dizzy, faint or weak, sit down, drink some water and tell a doctor.');
  }
  if (sys <= r.sysNormalMax && dia <= r.diaNormalMax) {
    return a('normal', 'Usual blood pressure', 'This is within the usual range.');
  }
  return a('watch', 'A little above the usual range', 'This is above the usual range but below the high range.',
    'Measure again after resting for 5 minutes and watch the trend over a week. Less salt, more activity and good sleep help. A doctor can advise if it stays up.');
}

function glucose(mmol: number, context: string | null, r: Ranges): Assessment {
  const mg = Math.round(mmol * MG_PER_MMOL);
  if (mg < 54) {
    return a('emergency', 'Very low blood sugar', 'This can make you confused, shaky or faint.',
      'Eat or drink 15 grams of fast sugar now, such as juice or glucose tablets, and check again in 15 minutes. If you are confused, cannot swallow safely, or this keeps happening, call the emergency number.');
  }
  if (mg < 70) {
    return a('doctor', 'Low blood sugar', 'Below 70 mg/dL is treated as low.',
      'If you feel shaky, sweaty or dizzy, eat or drink 15 grams of fast sugar and check again in 15 minutes. Tell a doctor if lows happen often.');
  }
  if (context === 'fasting') {
    const n = r.fastingNormalMax;
    const d = Math.max(126, n + 26);
    if (mg <= n) return a('normal', 'Usual fasting blood sugar', 'This is within the usual range for fasting.');
    if (mg < d) {
      return a('watch', 'Above the usual fasting range', 'Fasting levels from 100 to 125 mg/dL can be an early warning sign called prediabetes.',
        'Repeat on another morning after at least 8 hours without food. A doctor can confirm with a lab test.');
    }
    return a('doctor', 'High fasting blood sugar', 'Fasting levels of 126 mg/dL or more can point to diabetes when confirmed on repeat testing.',
      'Repeat on another day and see a doctor for a proper lab test.');
  }
  if (mg < 140) return a('normal', 'Usual blood sugar', 'This is within the usual range.');
  if (mg < 200) {
    return a('watch', 'Above the usual range', 'Levels from 140 to 199 mg/dL about 2 hours after eating can be an early warning sign.',
      'Check again at other times and mention it to a doctor.');
  }
  if (mg >= 300) {
    return a('doctor', 'Very high blood sugar', 'This is far above the usual range.',
      'Contact a doctor today. If you also have vomiting, stomach pain, fast breathing or confusion, call the emergency number.');
  }
  return a('doctor', 'High blood sugar', 'Levels of 200 mg/dL or more can point to diabetes, especially with thirst, frequent urination or tiredness.',
    'See a doctor soon for a lab test.');
}

function heartRate(v: number, context: string | null, r: Ranges): Assessment {
  if (context === 'after_exercise') {
    return a('info', 'Heart rate after activity', 'Resting ranges do not apply right after exercise.',
      'Measure again after 5 minutes of rest.');
  }
  const lo = r.hrNormalMin;
  const hi = r.hrNormalMax;
  if (v < 35) {
    return a('emergency', 'Very slow heart rate', 'A resting rate under 35 is very low.',
      'Sit down and measure again. If it stays this low, or you feel faint, short of breath or have chest pain, call the emergency number.');
  }
  if (v > 150) {
    return a('emergency', 'Very fast heart rate', 'A resting rate above 150 is very high.',
      'Sit quietly and measure again. If it stays this high, or you feel faint, short of breath or have chest pain, call the emergency number.');
  }
  if (v < lo - 10) {
    return a('doctor', 'Slow heart rate', 'This is well below the usual resting range. Some very fit people run low without any problem.',
      'Rest and measure again. If you feel dizzy or faint, or it stays low, see a doctor.');
  }
  if (v > hi + 20) {
    return a('doctor', 'Fast heart rate', 'This is well above the usual resting range.',
      'Sit quietly for 5 minutes and measure again. Caffeine, fever, stress and dehydration can raise it. If it stays high, or you have chest pain or breathlessness, see a doctor.');
  }
  if (v < lo) return a('watch', 'A little slow', 'This is slightly below the usual resting range.', 'Measure again after resting. Many fit people sit here.');
  if (v > hi) return a('watch', 'A little fast', 'This is slightly above the usual resting range.', 'Rest for 5 minutes and measure again.');
  return a('normal', 'Usual heart rate', 'This is within the usual resting range.');
}

function spo2(v: number, r: Ranges): Assessment {
  const n = r.spo2NormalMin;
  if (v >= n) return a('normal', 'Usual oxygen level', 'This is within the usual range.');
  if (v >= n - 2) {
    return a('watch', 'A little low', 'This is slightly below the usual level.',
      'Take a few deep breaths and measure again after a minute. If it stays low, contact a doctor. Finger and phone sensors can read higher than the true level, especially on darker skin.');
  }
  return a('emergency', 'Low oxygen level', 'This is low enough to need checking now.',
    'Measure again straight away. If it is still this low, get urgent help: call the emergency number or go to the nearest emergency department. If a doctor gave you a lower target for a lung condition, follow that plan. Sensors can read higher than the true level, so do not rely on a normal reading if you feel very unwell.');
}

function temperature(v: number, r: Ranges): Assessment {
  if (v >= 40) {
    return a('emergency', 'Very high temperature', '40 °C or higher is a very high fever.',
      'Get medical care now. Drink fluids and cool down gently. Call the emergency number if you are confused, have a seizure, a stiff neck or trouble breathing.');
  }
  if (v >= 39.4) {
    return a('doctor', 'High fever', 'A fever of 39.4 °C or more in an adult needs prompt medical advice.',
      'Contact a doctor today. Drink fluids and rest. Get urgent care for trouble breathing, a stiff neck, a severe headache or confusion.');
  }
  if (v >= 38) {
    return a('watch', 'Fever', 'A temperature of 38 °C or higher is a fever. It is often caused by an infection, and many mild fevers pass on their own.',
      'Rest and drink fluids. See a doctor if it lasts more than 3 days, rises above 39.4 °C, or you have other worrying symptoms. If you are pregnant, see a doctor for any fever. For babies and children, use child guidance instead of this app.');
  }
  if (v > r.tempNormalMax) return a('watch', 'Slightly raised', 'This is a little above the usual range.', 'Measure again in an hour, away from hot drinks or exercise.');
  if (v < 32) {
    return a('emergency', 'Dangerously low temperature', 'A body temperature under 32 °C is a medical emergency.',
      'Check that the thermometer works. If it is correct, call the emergency number, move somewhere warm and replace wet clothes while you wait.');
  }
  if (v < 35) {
    return a('doctor', 'Low body temperature', 'Below 35 °C is called hypothermia.',
      'Warm up, dry off and measure again. If it stays low, or you shiver strongly or feel confused or very sleepy, get medical help.');
  }
  if (v < 36.1) return a('watch', 'A little low', 'Slightly lower than usual. This can be normal in the morning or in the cold.', 'Warm up and measure again.');
  return a('normal', 'Usual temperature', 'This is within the usual range.');
}

function breathing(v: number): Assessment {
  if (v >= 12 && v <= 20) return a('normal', 'Usual breathing rate', 'This is within the usual resting range for adults, 12 to 20 breaths a minute.');
  if (v < 10 || v >= 25) {
    return a('doctor', v < 10 ? 'Slow breathing' : 'Fast breathing',
      'This is well outside the usual resting range. A phone camera can only roughly estimate breathing, so check it first.',
      'Sit quietly for 5 minutes, then count your breaths for a full minute (one breath is one in and one out). If it is still this far out of range, or you are short of breath, have chest pain, feel faint or very drowsy, get medical help. Call the emergency number if it is severe.');
  }
  return a('watch', v < 12 ? 'A little slow' : 'A little fast',
    'This is slightly outside the usual resting range. Talking, activity, fever, anxiety and a blocked nose can all change it.',
    'Rest for 5 minutes and measure again.');
}

/** Weight and height have no health bands here; they are tracked as trends only. */
export function assess(type: string, value: number, value2: number | null, context: string | null, r: Ranges): Assessment | null {
  switch (type) {
    case 'bp': return value2 == null ? null : bp(value, value2, r);
    case 'glucose': return glucose(value, context, r);
    case 'heart_rate': return heartRate(value, context, r);
    case 'resp_rate': return breathing(value);
    case 'spo2': return spo2(value, r);
    case 'temperature': return temperature(value, r);
    default: return null;
  }
}

/** Dashed reference lines for charts, in canonical units. */
export function refLines(type: string, r: Ranges): number[] {
  switch (type) {
    case 'bp': return [r.sysNormalMax, r.diaNormalMax];
    case 'heart_rate': return [r.hrNormalMin, r.hrNormalMax];
    case 'resp_rate': return [12, 20];
    case 'spo2': return [r.spo2NormalMin];
    case 'temperature': return [36.1, r.tempNormalMax];
    default: return [];
  }
}

export const ABOUT: Record<string, string> = {
  bp: 'Blood pressure is the force of blood on your artery walls. The top number is when the heart squeezes and the bottom is when it rests. For a fair reading, sit quietly for 5 minutes with your back supported, feet flat and arm at heart level.',
  glucose: 'Blood sugar is the sugar in your blood, measured with a finger-prick meter. Fasting means at least 8 hours without food. These ranges are general guidance for adults. People with diabetes should follow the targets their doctor set.',
  temperature: 'Body temperature changes through the day. These ranges are for adults using an oral thermometer. Use child guidance for babies and children.',
  weight: 'Your weight naturally moves by a kilogram or two from day to day. Look at the trend over weeks and weigh yourself at the same time of day.',
  height: 'Height is used to work out BMI. Adults rarely need to update it.',
  heart_rate: 'Heart rate is how many times your heart beats each minute. The usual resting range for adults is 60 to 100. Fit people can be lower. Exercise, caffeine, stress, fever and dehydration raise it.',
  steps: 'Steps are counted by your phone or watch, as a total for each day. Today\'s total keeps growing until midnight. Look at the trend over weeks, not one day.',
  sleep: 'Sleep is the total time you were asleep, counted for the night that ends on that date. Phones and watches estimate it, so treat small differences as noise. Adults usually do best with 7 to 9 hours. Naps are not counted separately.',
  hrv: 'Heart rate variability (HRV) is how much the time between heartbeats changes from beat to beat. It is higher when you are rested and lower with stress, illness or poor sleep. It differs a lot between people, so compare yourself with your own past readings, not with other people. A phone camera can only give a rough estimate.',
  resp_rate: 'Breathing rate is how many breaths you take in a minute. Adults at rest usually take 12 to 20. Your phone works it out from tiny changes in the fingertip signal, so it is a rough estimate that needs a steady, clean recording. Talking, moving, fever, anxiety and a blocked nose change it.',
  spo2: 'Oxygen level (SpO2) shows how much oxygen your blood carries. Most healthy adults are at 95% or above. Sensors on fingers, wrists or phones can be less accurate, especially on darker skin, cold hands or nail polish. Some people with lung disease have a lower target set by their doctor.',
};
