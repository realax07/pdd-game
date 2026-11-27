extends RefCounted

const NORMAL_BRAKE := 5.6
const EMERGENCY_BRAKE := 10.25

static func step(state: Dictionary) -> Dictionary:
	var speed: float = state.speed
	var steer: float = state.steer
	var grip: float = state.grip
	var dt: float = state.dt
	var emergency: bool = state.emergency
	var handbrake: bool = state.handbrake
	var brake: bool = state.brake or emergency or handbrake
	var reversing: bool = state.reverse and not state.gas and not brake
	var accelerating: bool = state.gas and not brake
	var reversing_direction := (accelerating and speed < 0.0) or (reversing and speed > 0.0)
	var brake_force := EMERGENCY_BRAKE if emergency else NORMAL_BRAKE
	if handbrake and not emergency:
		brake_force = 3.8
	if brake or reversing_direction:
		speed = move_toward(speed, 0.0, brake_force * grip * dt)
	elif accelerating:
		var limit: float = state.limit
		var force := -7.2 if speed > limit else minf((limit - speed) / dt, 3.9 - speed * 0.11)
		speed += force * dt
	elif reversing:
		speed = maxf(-4.0, speed - 2.7 * dt)
	else:
		var drag := 1.1 if state.on_road else 2.35
		speed = move_toward(speed, 0.0, (drag + absf(speed) * 0.05) * dt)

	steer = lerpf(steer, float(state.left) - float(state.right), 1.0 - exp(-dt * 11.0))
	var pace := absf(speed)
	var steering_limit := minf(minf(pace * 0.23, 1.35), 14.0 / maxf(8.0, pace))
	var turn_rate := steer * steering_limit * signf(speed)
	var rear_slip := handbrake and pace > 3.0
	if rear_slip:
		turn_rate *= lerpf(1.35, 1.85, clampf(pace / 17.0, 0.0, 1.0))
	var lateral_demand := pace * absf(turn_rate)
	var cornering_grip := 9.81 * grip * (0.66 if emergency else 1.0)
	var sliding := clampf((lateral_demand - cornering_grip * 0.62) / maxf(cornering_grip, 1.0), 0.0, 1.0)
	if rear_slip:
		sliding = maxf(sliding, 0.68)
	var turn := turn_rate * dt
	var slip: float = state.slip
	if pace > 2.2:
		slip = clampf((slip - turn * sliding) * exp(-dt * lerpf(13.0, 2.4, sliding) * grip), -0.52, 0.52)
	else:
		slip *= exp(-dt * 14.0)
	return {"speed": speed, "steer": steer, "turn": turn, "slip": slip,
		"skidding": pace > 2.2 and absf(slip) > 0.075, "braking": brake or reversing_direction}
