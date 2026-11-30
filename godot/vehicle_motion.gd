extends RefCounted

const NORMAL_BRAKE := 7.25
const EMERGENCY_BRAKE := 10.75
const HANDBRAKE := 3.8
const FRONT_WEIGHT := 0.54
const MAX_TYRE_ACCEL := 10.75

static func step(state: Dictionary) -> Dictionary:
	var initial_speed: float = state.speed
	var speed := initial_speed
	var dt: float = state.dt
	var emergency: bool = state.emergency
	var handbrake: bool = state.handbrake
	var brake: bool = state.brake or emergency or handbrake
	var reversing: bool = state.reverse and not state.gas and not brake
	var accelerating: bool = state.gas and not brake
	var reversing_direction := (accelerating and speed < 0.0) or (reversing and speed > 0.0)
	var applying_brake := brake or reversing_direction
	var wheelbase: float = state.get("wheelbase", 2.72)
	var track: float = state.get("track", 1.54)
	var grips: Array = state.get("wheelGrips", [state.grip, state.grip, state.grip, state.grip])
	var pace := absf(initial_speed)
	var max_angle := lerpf(0.70, 0.14, smoothstep(5.0, 24.0, pace)) * float(state.get("steering", 1.0))
	var target := (float(state.left) - float(state.right)) * max_angle
	var steering_rate := lerpf(17.0, 6.4, clampf(pace / 24.0, 0.0, 1.0))
	var steer := lerpf(state.steer, target, 1.0 - exp(-steering_rate * dt))
	var slope := tan(steer)
	var corner := pace * pace * slope / wheelbase
	var pressure: float = state.get("pressure", 0.0)
	var pressure_rate := 26.0 if emergency else 7.0 if handbrake else 12.0
	var rise_time := minf(dt, (1.0 - pressure) / pressure_rate)
	var previous_pressure := pressure
	pressure = move_toward(pressure, 1.0 if applying_brake else 0.0, dt * pressure_rate)
	var brake_factor: float = state.get("brakeFactor", 1.0)
	var average_pressure := pressure - (pressure - previous_pressure) * rise_time / (2.0 * dt)
	var brake_request := (EMERGENCY_BRAKE if emergency else HANDBRAKE if handbrake else NORMAL_BRAKE) * brake_factor
	# Ease the pedal just before coming to rest in a routine stop.
	var low_speed_factor := 1.0 if emergency or handbrake else lerpf(0.68, 1.0, smoothstep(0.15, 2.0, pace))
	brake_request *= average_pressure * low_speed_factor if applying_brake else 0.0
	var drive_request := 0.0
	var limit: float = state.limit
	if accelerating and not reversing_direction:
		var engine_factor: float = state.get("acceleration", 1.0)
		drive_request = clampf((limit - speed) / dt, 0.0, (3.9 - speed * 0.11) * engine_factor)
	var handbrake_only := handbrake and not emergency
	var front_transfer := ((0.0 if handbrake_only else brake_request) - drive_request) * 0.52 / (wheelbase * 9.81)
	var front_load := clampf(FRONT_WEIGHT + front_transfer, 0.40, 0.74)
	var lateral_load := clampf(corner * 0.52 / (track * 9.81), -0.34, 0.34)
	var brake_force := 0.0
	var drive_force := 0.0
	var axle_grip := Vector2.ZERO

	# The four contact patches share load. Each tyre spends the same grip on braking and cornering.
	for axle in 2:
		var axle_load := front_load if axle == 0 else 1.0 - front_load
		for wheel in 2:
			var outward := lateral_load if wheel == 0 else -lateral_load
			var load := axle_load * (0.5 + outward)
			var grip: float = grips[axle * 2 + wheel]
			var budget := grip * load * MAX_TYRE_ACCEL
			var steering_share := 0.40 if emergency else 0.86 if drive_request > 0.0 else 0.65
			var reserved := minf(absf(corner) * load, budget * steering_share)
			var demand := brake_request * load * sqrt(grip)
			if handbrake_only:
				demand = 0.0 if axle == 0 else demand / axle_load
			var longitudinal_budget := sqrt(maxf(0.0, budget * budget - reserved * reserved))
			var wheel_brake := minf(demand, longitudinal_budget)
			var wheel_drive := minf(drive_request * load / axle_load, longitudinal_budget) if axle == 0 else 0.0
			brake_force += wheel_brake
			drive_force += wheel_drive
			var longitudinal := wheel_brake + wheel_drive
			var lateral := sqrt(maxf(0.0, budget * budget - longitudinal * longitudinal))
			if handbrake_only and axle == 1:
				lateral *= lerpf(1.0, 0.25, pressure)
			axle_grip[axle] += lateral

	if applying_brake:
		speed = move_toward(speed, 0.0, brake_force * dt)
	elif accelerating:
		speed += (-7.2 if speed > limit else drive_force) * dt
	elif reversing:
		speed = maxf(-4.0, speed - 2.7 * dt)
	else:
		var drag := 1.1 if state.on_road else 2.35
		speed = move_toward(speed, 0.0, (drag + absf(speed) * 0.05) * dt)

	var moving_time := dt
	if applying_brake and speed == 0.0 and brake_force > 0.0:
		moving_time = minf(dt, pace / brake_force)
	var rolling_speed := (initial_speed + speed) * 0.5 * moving_time / dt
	var front_capacity := axle_grip.x / FRONT_WEIGHT
	var rear_capacity := axle_grip.y / (1.0 - FRONT_WEIGHT)
	var front_response := clampf(front_capacity / maxf(absf(corner), 0.1), 0.0, 1.0)
	var front_lateral_speed := rolling_speed * slope * front_response
	var rear_lateral_speed: float = state.get("rearLateralSpeed", 0.0)
	var rear_overload := maxf(0.0, absf(corner) * front_response - rear_capacity)
	var slide_limit := absf(rolling_speed) * 0.34
	var rear_target := -signf(corner) * minf(slide_limit, rear_overload * 0.67)
	var recovery := 4.2 if rear_overload > 0.0 else 9.0
	rear_lateral_speed = clampf(lerpf(rear_lateral_speed, rear_target, 1.0 - exp(-recovery * dt)), -slide_limit, slide_limit)
	# Steering moves the front axle sideways. With rear grip, the rear axle rolls along the
	# body heading, so the centre must also move sideways as the front describes a wider arc.
	var turn_rate := (front_lateral_speed - rear_lateral_speed) / wheelbase
	var turn := turn_rate * dt
	var half_turn := turn * 0.5
	var arc := sin(half_turn) / half_turn if absf(half_turn) > 0.00001 else 1.0
	var side_travel := rear_lateral_speed * dt * arc + wheelbase * sin(half_turn)
	var slip := atan2(rear_lateral_speed, maxf(absf(rolling_speed), 0.2))
	var skid_front := pace > 2.2 and front_response < 0.68
	var skid_rear := pace > 2.2 and absf(slip) > 0.071
	return {"speed": speed, "steer": steer, "wheelAngle": steer, "turn": turn, "travel": rolling_speed * dt * arc,
		"sideTravel": side_travel, "rearLateralSpeed": rear_lateral_speed, "slip": slip, "pressure": pressure,
		"deceleration": (pace - absf(speed)) / dt, "roll": clampf(rolling_speed * turn_rate * 0.009, -0.087, 0.087),
		"skidFront": skid_front, "skidRear": skid_rear, "skidding": skid_front or skid_rear, "braking": applying_brake}
