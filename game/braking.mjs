export const normalDeceleration = 7.25;
export const emergencyDeceleration = 10.75;
export const handbrakeDeceleration = 3.8;
export const servicePressureRate = 12;
export const emergencyPressureRate = 26;
export const handbrakePressureRate = 7;

export const roadGrip = (surface, wet) => surface === 'road' ? wet ? 0.64 : 1 : surface === 'sidewalk' ? 0.67 : 0.47;

export function normalStoppingDistance(speed, brakeFactor = 1, grip = 1) {
  const pace = Math.abs(speed);
  const deceleration = Math.min(normalDeceleration * brakeFactor * Math.sqrt(grip), emergencyDeceleration * grip);
  return pace * (0.5 / servicePressureRate) + pace ** 2 / (2 * deceleration);
}
