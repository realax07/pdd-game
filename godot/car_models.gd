extends RefCounted

const CARS := {
	"sedan": preload("res://cars/sedan.glb"),
	"hatch": preload("res://cars/hatch.glb"),
	"crossover": preload("res://cars/crossover.glb"),
}

func create(model: String, color: Color) -> Node3D:
	var asset: PackedScene = CARS.get(model, CARS.hatch)
	var car := asset.instantiate() as Node3D
	var body := car.get_node("Paint") as MeshInstance3D
	var paint := body.get_active_material(0).duplicate() as StandardMaterial3D
	paint.albedo_color = color
	paint.clearcoat_enabled = true
	paint.clearcoat = 0.50
	body.set_surface_override_material(0, paint)
	car.set_meta("paint", paint)
	var front := car.get_node("FrontWheelLeft") as Node3D
	var rear := car.get_node("WheelLeft") as Node3D
	car.set_meta("wheelbase", front.position.z - rear.position.z)
	return car
