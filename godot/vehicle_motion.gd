extends RefCounted

const NORMAL_BRAKE := 5.6
const EMERGENCY_BRAKE := 10.25

static func step(state: Dictionary) -> Dictionary:
	var initial_speed: float = state.speed
	var speed := initial_speed
	var grip: float = state.grip
	var dt: float = state.dt
	var emergency: bool = state.emergency
	var handbrake: bool = state.handbrake
	var brake: bool = state.brake or emergency or handbrake
	var reversing: bool = state.reverse and not state.gas and not brake
	var accelerating: bool = state.gas and not brake
	var reversing_direction := (accelerating and speed < 0.0) or (reversing and speed > 0.0)
	var brake_factor: float = state.get("brakeFactor", 1.0)
	var wheelbase: float = state.get("wheelbase", 2.72)
	var pace := absf(initial_speed)
	# Smaller front-wheel angles and slower steering at speed keep keyboard turns progressive.
	var steering_gain: float = state.get("steering", 1.0)
	var max_angle := lerpf(0.59, 0.14, smoothstep(4.0, 24.0, pace)) * steering_gain
	var target := (float(state.left) - float(state.right)) * max_angle
	var steer: float = state.steer
	var steering_rate := lerpf(11.0, 5.2, clampf(pace / 24.0, 0.0, 1.0))
	steer = lerpf(steer, target, 1.0 - exp(-steering_rate * dt))
	var curvature := tan(steer) / wheelbase
	var requested_corner := pace * pace * absf(curvature)
	var available := grip * 10.75
	var pressure: float = state.get("pressure", 0.0)
	pressure = move_toward(pressure, 1.0 if brake or reversing_direction else 0.0,
		dt * (16.0 if emergency else 5.5 if brake or reversing_direction else 14.0))
	# ABS-style modulation shares tyre grip between turning and stopping.
	var held_for_corner := minf(requested_corner, available * (0.38 if emergency else 0.67))
	var longitudinal_budget := sqrt(maxf(0.0, available * available - held_for_corner * held_for_corner))
	var requested_brake := (EMERGENCY_BRAKE if emergency else 3.8 if handbrake else NORMAL_BRAKE) * brake_factor * pressure * grip
	var brake_force := minf(requested_brake, longitudinal_budget)
	if brake or reversing_direction:
		speed = move_toward(speed, 0.0, brake_force * dt)
	elif accelerating:
		var limit: float = state.limit
		var engine_force: float = state.get("acceleration", 1.0)
		var force := -7.2 if speed > limit else minf((limit - speed) / dt, (3.9 - speed * 0.11) * engine_force)
		speed += force * dt
	elif reversing:
		speed = maxf(-4.0, speed - 2.7 * dt)
	else:
		var drag := 1.1 if state.on_road else 2.35
		speed = move_toward(speed, 0.0, (drag + absf(speed) * 0.05) * dt)

	var rolling_speed := (initial_speed + speed) * 0.5
	var lateral_budget := sqrt(maxf(0.0, available * available - brake_force * brake_force))
	var saturation := clampf((requested_corner - lateral_budget * 0.69) / maxf(lateral_budget, 0.7), 0.0, 1.0)
	var turn_rate := rolling_speed * curvature * lerpf(1.0, 0.66, saturation)
	var rear_slip := handbrake and pace > 3.0
	if rear_slip:
		turn_rate *= 1.45
		saturation = maxf(saturation, 0.73)
	var turn := turn_rate * dt
	var slip: float = state.slip
	if absf(rolling_speed) > 2.0:
		var recovery := lerpf(14.0, 2.85, saturation) * grip
		if signf(steer) == signf(slip):
			recovery *= 1.55
		slip = clampf((slip - turn * saturation) * exp(-dt * recovery), -0.52, 0.52)
	else:
		slip *= exp(-dt * 14.0)
	return {"speed": speed, "steer": steer, "wheelAngle": steer, "turn": turn, "travel": rolling_speed * dt,
		"slip": slip, "pressure": pressure, "deceleration": (pace - absf(speed)) / dt,
		"roll": clampf(rolling_speed * turn_rate * 0.009, -0.087, 0.087),
		"skidding": absf(rolling_speed) > 2.2 and absf(slip) > 0.071, "braking": brake or reversing_direction}
