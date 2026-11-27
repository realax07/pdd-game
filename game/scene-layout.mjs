export function vehicleTemplate(model, color) {
  return `${model}_${color.toString(16)}`;
}

export function sceneryTemplate(id, variant) {
  const suffix = id === 'speed' ? variant.speedLimit : id === 'stop' ? variant.stopSign : id === 'lane' ? variant.paint : '';
  return `${id}${suffix ? `_${suffix}` : ''}`.replace(/[^a-z0-9_]/gi, '_');
}
