export const vehicles = [
  { id: 'training-sedan', label: 'Седан', model: 'sedan', color: '#269487', length: 4.64, width: 1.89, wheelbase: 2.72, brake: 1, steering: 1, acceleration: 1 },
  { id: 'city-hatch', label: 'Хэтчбек', model: 'hatch', color: '#c85548', length: 4.14, width: 1.81, wheelbase: 2.5, brake: 1.04, steering: 1.06, acceleration: 1.11 },
  { id: 'touring-crossover', label: 'Кроссовер', model: 'crossover', color: '#647fa0', length: 4.76, width: 1.99, wheelbase: 2.84, brake: 0.94, steering: 0.93, acceleration: 0.92 },
];

export const defaultVehicle = vehicles[0];
export const vehicleById = (id) => vehicles.find((vehicle) => vehicle.id === id);
export const validPaint = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
